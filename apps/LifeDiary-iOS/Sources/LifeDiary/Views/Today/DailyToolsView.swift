import SwiftUI
import LifeDiaryCore

/// 今日工具的持久化存储：单一 key 存全部记录，不再按天覆盖。
/// 与 Web / Android / Harmony 语义一致：记录沉淀、可回看、可导出、可合并。
public struct LifeToolStore {
    private let key = "lifediary_tools_v2"
    private let defaults: UserDefaults

    public init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    public func load() -> [LifeToolRecord] {
        guard let data = defaults.data(forKey: key),
              let records = try? JSONDecoder().decode([LifeToolRecord].self, from: data) else { return [] }
        return records
    }

    public func save(_ records: [LifeToolRecord]) {
        if let data = try? JSONEncoder().encode(records) { defaults.set(data, forKey: key) }
    }

    public func merge(_ incoming: [LifeToolRecord]) {
        save(LifeToolLog.merge(load(), incoming))
    }

    /// 一次性迁移旧的按天 key（lifediary-daily-plans-YYYY-MM-DD 等），幂等。
    public func migrateLegacy() -> ([LifeToolRecord], Int) {
        let migratedKey = "lifediary_tools_legacy_migrated"
        var records = load()
        guard defaults.string(forKey: migratedKey) != "1" else { return (records, 0) }
        let map: [(String, LifeToolKind)] = [
            ("daily-plans", .plan), ("daily-schedule", .course), ("daily-meals", .meal)
        ]
        var added: [LifeToolRecord] = []
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        for (prefix, kind) in map {
            for key in defaults.dictionaryRepresentation().keys {
                guard key.hasPrefix("lifediary-\(prefix)-"),
                      let date = key.split(separator: "-").suffix(3).joined(separator: "-") as String?,
                      formatter.date(from: date) != nil,
                      let data = defaults.data(forKey: key),
                      let values = try? JSONDecoder().decode([String].self, from: data) else { continue }
                for (index, value) in values.enumerated() {
                    let stamp = "\(date)T00:00:00.000Z"
                    added.append(LifeToolRecord(
                        id: "legacy-\(prefix)-\(date)-\(index)", kind: kind,
                        text: value, date: date, createdAt: stamp
                    ))
                }
            }
        }
        records = LifeToolLog.merge(records, added)
        save(records)
        defaults.set("1", forKey: migratedKey)
        return (records, added.count)
    }
}

struct DailyToolsView: View {
    @State private var records: [LifeToolRecord] = []
    @State private var draft = ""
    @State private var cost = ""
    @State private var selectedKind: LifeToolKind = .plan
    @AppStorage("lifediary-ledger-v1") private var ledgerData = Data()
    private let store = LifeToolStore()

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("今日工具").font(LifeTheme.sectionTitle)

            Picker("工具", selection: $selectedKind) {
                ForEach(LifeToolKind.allCases, id: \.self) { kind in
                    Text(label(for: kind)).tag(kind)
                }
            }
            .pickerStyle(.segmented)
            .accessibilityLabel("选择工具类型")

            HStack {
                TextField(placeholder, text: $draft).textFieldStyle(.roundedBorder)
                if selectedKind == .meal {
                    TextField("花费", text: $cost).keyboardType(.decimalPad).textFieldStyle(.roundedBorder)
                        .frame(width: 90)
                }
                Button(action: add) { Text("添加") }
                    .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }

            let items = LifeToolLog.ofDay(records, date: LifeToolLog.dayKey()).filter { $0.kind == selectedKind }
            if items.isEmpty {
                Text("今天还没有记录。").font(.footnote).foregroundStyle(.secondary)
            } else {
                ForEach(items) { item in
                    HStack {
                        if item.kind == .plan {
                            Image(systemName: item.done ? "checkmark.circle.fill" : "circle")
                                .onTapGesture { toggle(item) }
                                .accessibilityLabel(item.done ? "标记未完成" : "标记完成")
                        }
                        Text(item.text).strikethrough(item.done)
                        Spacer()
                        Button(role: .destructive) { remove(item) } label: {
                            Image(systemName: "trash")
                        }
                        .accessibilityLabel("删除\(item.text)")
                    }
                }
            }

            Divider().overlay(LifeTheme.hairline)
            Text("最近的日子").font(LifeTheme.sectionTitle)
            let recent = LifeToolLog.recentDays(records, days: 7).filter { $0.total > 0 }.reversed()
            if recent.isEmpty {
                Text("记下第一件事，这里就会长出你的时间线。").font(.footnote).foregroundStyle(.secondary)
            } else {
                ForEach(Array(recent), id: \.date) { slot in
                    HStack {
                        Text(slot.date).font(.caption).foregroundStyle(.secondary)
                        Text("计划 \(slot.plan) · 课程 \(slot.course) · 饮食 \(slot.meal)\(slot.state.map { " · 状态 \($0)/10" } ?? "")")
                            .font(.caption)
                        Spacer()
                    }
                }
            }
        }
        .onAppear {
            let (migrated, _) = store.migrateLegacy()
            records = migrated.isEmpty ? store.load() : migrated
        }
    }

    private func label(for kind: LifeToolKind) -> String {
        switch kind {
        case .plan: return "计划"
        case .course: return "课程"
        case .meal: return "饮食"
        case .state: return "状态"
        }
    }

    private var placeholder: String {
        switch selectedKind {
        case .plan: return "添加一件要做的事"
        case .course: return "例如：08:00 数学"
        case .meal: return "这一餐吃了什么"
        case .state: return "今天的状态（0-10）"
        }
    }

    private func add() {
        let value = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !value.isEmpty else { return }
        let expense = selectedKind == .meal ? validMealExpense() : nil
        let record: LifeToolRecord
        if selectedKind == .state {
            let mood = Int(value) ?? 3
            record = LifeToolRecord(kind: .state, text: "今日状态", date: LifeToolLog.dayKey(), mood: mood)
        } else {
            record = LifeToolRecord(kind: selectedKind, text: value, date: LifeToolLog.dayKey(),
                                    amount: expense ?? 0, note: selectedKind == .meal ? value : "")
        }
        records.append(record)
        store.save(records)
        if let expense = expense {
            var entries = (try? JSONDecoder().decode([LedgerEntry].self, from: ledgerData)) ?? []
            entries.append(LedgerEntry(type: "expense", category: "food", amount: expense,
                                       note: String(value.prefix(120))))
            if let encoded = try? JSONEncoder().encode(entries) { ledgerData = encoded }
        }
        draft = ""
        cost = ""
    }

    private func validMealExpense() -> Double? {
        guard let raw = Decimal(string: cost, locale: .current), raw > 0 else { return nil }
        let number = NSDecimalNumber(decimal: raw).doubleValue
        guard number.isFinite, number <= 999_999_999 else { return nil }
        let rounded = (number * 100).rounded() / 100
        return rounded > 0 ? rounded : nil
    }

    private func toggle(_ item: LifeToolRecord) {
        guard let index = records.firstIndex(where: { $0.id == item.id }) else { return }
        var updated = records[index]
        updated = LifeToolRecord(
            id: updated.id, kind: updated.kind, text: updated.text, date: updated.date,
            createdAt: updated.createdAt, done: !updated.done, amount: updated.amount,
            note: updated.note, mood: updated.mood
        )
        records[index] = updated
        store.save(records)
    }

    private func remove(_ item: LifeToolRecord) {
        records.removeAll { $0.id == item.id }
        store.save(records)
    }
}
