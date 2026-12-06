import AppKit
import SwiftUI

struct LifeDetailRouter: View {
    let section: LifeSection
    let entryID: UUID?
    @ObservedObject var repository: LifeRepository
    let api: LifeAPIClient
    @ObservedObject var passport: PassportSession
    @ObservedObject var health: HealthSettingsStore
    let communityOutbox: CommunityOutbox?

    private var entry: DiaryEntry? { repository.entries.first { $0.id == entryID } }

    @ViewBuilder
    var body: some View {
        switch section {
        case .today:
            TodayView(entries: repository.entries)
        case .diary:
            if let entry { EntryDetailView(entry: entry, repository: repository) }
            else { EmptyDetail(title: "选择一页日记", icon: "book.pages") }
        case .health:
            HealthView(store: health)
        case .ledger:
            LedgerView(api: api)
        case .community, .friends, .messages:
            ConnectionsView(section: section, selectedEntry: entry, api: api, passport: passport, outbox: communityOutbox)
        case .companion:
            CompanionView(entries: repository.entries, api: api, passport: passport)
        case .passport:
            PassportView(passport: passport)
        }
    }
}

private struct TodayView: View {
    let entries: [DiaryEntry]
    var body: some View {
        PaperPage {
            VStack(alignment: .leading, spacing: 20) {
                Text(Date.now.formatted(.dateTime.weekday(.wide).month().day())).font(.title3).foregroundStyle(.secondary)
                Text("给今天留一点位置").font(.system(size: 34, weight: .semibold))
                Text("这里首先是一间安静的本地书房。日记写入磁盘后才会尝试同步；公开到社区永远需要另行确认。")
                    .font(.title3).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                Divider()
                Label("本机已有 \(entries.count) 篇记录", systemImage: "internaldrive")
                MacDailyToolsView()
                if let latest = entries.sorted(by: { $0.updatedAt > $1.updatedAt }).first {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("最近书写").font(.caption).foregroundStyle(.secondary)
                        Text(latest.title).font(.headline)
                        Text(latest.body).lineLimit(4).foregroundStyle(.secondary)
                    }
                }
            }
        }
    }
}

private struct MacDailyToolsView: View {
    @AppStorage("lifediary_tools_v2") private var stored = Data()
    @AppStorage("lifediary-ledger-v1") private var ledgerData = Data()
    @State private var tool = 0
    @State private var input = ""
    @State private var cost = ""
    @State private var records: [LifeToolRecord] = []

    private var kinds: [LifeToolKind] { [.plan, .course, .meal, .state] }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("今天的工具").font(.headline)
            Picker("工具", selection: $tool) {
                Text("计划").tag(0); Text("课程表").tag(1); Text("饮食").tag(2); Text("状态").tag(3)
            }.pickerStyle(.segmented)
            HStack {
                TextField(placeholder, text: $input)
                if tool == 2 { TextField("花费", text: $cost).frame(width: 90) }
                Button("添加", action: add).disabled(input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            if items.isEmpty { Text("今天还没有这类记录。").foregroundStyle(.secondary) }
            ForEach(items) { item in
                HStack {
                    if item.kind == .plan {
                        Image(systemName: item.done ? "checkmark.circle.fill" : "circle").onTapGesture { toggle(item) }
                    }
                    Text(item.text)
                    Spacer()
                    Button("删除") { remove(item) }.buttonStyle(.borderless)
                }
            }
            if tool == 2 { Text("填写花费会同步记一笔餐饮支出；饮食记录不替代医疗或营养建议。").font(.caption).foregroundStyle(.secondary) }
            Divider()
            Text("最近的日子").font(.subheadline.weight(.semibold))
            let recent = LifeToolLog.recentDays(records, days: 7).filter { $0.total > 0 }.reversed()
            if recent.isEmpty {
                Text("记下第一件事，这里就会长出你的时间线。").font(.caption).foregroundStyle(.secondary)
            } else {
                ForEach(Array(recent), id: \.date) { slot in
                    Text("\(slot.date) · 计划 \(slot.plan) · 课程 \(slot.course) · 饮食 \(slot.meal)\(slot.state.map { " · 状态 \($0)/10" } ?? "")")
                        .font(.caption).foregroundStyle(.secondary)
                }
            }
        }
        .padding(14).background(.secondary.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))
        .onAppear { load() }
    }

    private var placeholder: String {
        switch tool { case 0: return "添加要做的事"; case 1: return "例如：08:00 数学"; case 2: return "这一餐吃了什么"; default: return "今天的状态（0-10）" }
    }
    private var items: [LifeToolRecord] {
        LifeToolLog.ofDay(records, date: LifeToolLog.dayKey()).filter { $0.kind == kinds[tool] }
    }
    private func load() {
        if let decoded = try? JSONDecoder().decode([LifeToolRecord].self, from: stored) { records = decoded }
        else { migrateLegacy() }
    }
    private func migrateLegacy() {
        var added: [LifeToolRecord] = []
        for (key, kind, prefix) in [("lifediary.today.plans", LifeToolKind.plan, "plans"),
                                    ("lifediary.today.schedule", LifeToolKind.course, "schedule"),
                                    ("lifediary.today.meals", LifeToolKind.meal, "meals")] {
            let values = UserDefaults.standard.string(forKey: key)?.split(separator: "\n").map(String.init).filter { !$0.isEmpty } ?? []
            let today = LifeToolLog.dayKey()
            for (index, value) in values.enumerated() {
                added.append(LifeToolRecord(id: "legacy-\(prefix)-\(today)-\(index)", kind: kind, text: value, date: today, createdAt: "\(today)T00:00:00.000Z"))
            }
        }
        records = LifeToolLog.merge(records, added)
        persist()
    }
    private func persist() { if let data = try? JSONEncoder().encode(records) { stored = data } }
    private func add() {
        let value = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !value.isEmpty else { return }
        let expense = tool == 2 ? validMealExpense() : nil
        let kind = kinds[tool]
        let record: LifeToolRecord
        if kind == .state {
            record = LifeToolRecord(kind: .state, text: "今日状态", date: LifeToolLog.dayKey(), mood: Int(value) ?? 3)
        } else {
            record = LifeToolRecord(kind: kind, text: value, date: LifeToolLog.dayKey(),
                                    amount: expense ?? 0, note: kind == .meal ? value : "")
        }
        records.append(record)
        persist()
        if let expense = expense {
            var entries = (try? JSONDecoder().decode([MacLedgerEntry].self, from: ledgerData)) ?? []
            entries.append(MacLedgerEntry(revision: 1, category: "food", amount: expense,
                                          note: String(value.prefix(120)), occurredAt: Date()))
            if let encoded = try? JSONEncoder().encode(entries) { ledgerData = encoded }
        }
        input = ""
        cost = ""
    }
    private func validMealExpense() -> Double? {
        guard let raw = Decimal(string: cost, locale: .current), raw > 0 else { return nil }
        let number = NSDecimalNumber(decimal: raw).doubleValue
        guard number.isFinite, number <= 999_999_999 else { return nil }
        let rounded = (number * 100).rounded() / 100
        return rounded > 0 ? rounded : nil
    }
    private func remove(_ item: LifeToolRecord) { records.removeAll { $0.id == item.id }; persist() }
    private func toggle(_ item: LifeToolRecord) {
        guard let i = records.firstIndex(where: { $0.id == item.id }) else { return }
        let old = records[i]
        records[i] = LifeToolRecord(id: old.id, kind: old.kind, text: old.text, date: old.date,
                                    createdAt: old.createdAt, done: !old.done, amount: old.amount, note: old.note, mood: old.mood)
        persist()
    }
}

struct EmptyDetail: View {
    let title: String
    let icon: String
    var body: some View {
        NativeEmptyState(title: title, icon: icon, detail: "从中间一栏选择内容，或用 ⌘N 新建记录。")
    }
}

private struct HealthView: View {
    @ObservedObject var store: HealthSettingsStore
    var body: some View {
        PaperPage {
            VStack(alignment: .leading, spacing: 20) {
                Text("健康记录").font(.system(size: 30, weight: .semibold))
                Text("这些设置只保存在本机，不会随日记正文公开。").foregroundStyle(.secondary)
                Toggle("启用生理周期工具", isOn: binding(\.periodEnabled))
                if store.settings.periodEnabled {
                    DatePicker("最近开始日期", selection: optionalDate(\.latestPeriodStart), displayedComponents: .date)
                    Stepper("周期长度：\(store.settings.cycleLength) 天", value: binding(\.cycleLength), in: 1...90)
                    if let date = PeriodPrediction.nextStart(latest: store.settings.latestPeriodStart, cycleLength: store.settings.cycleLength) {
                        Label("预计下次：\(date.formatted(date: .abbreviated, time: .omitted))", systemImage: "calendar")
                    }
                }
                Divider()
                Toggle("启用戒烟记录", isOn: binding(\.smokingEnabled))
                if store.settings.smokingEnabled {
                    DatePicker("开始日期", selection: optionalDate(\.smokeFreeStartedAt), displayedComponents: .date)
                    Stepper("此前每天：\(store.settings.cigarettesPerDay) 支", value: binding(\.cigarettesPerDay), in: 0...100)
                    Stepper("每包价格：¥\(store.settings.pricePerPack)", value: binding(\.pricePerPack), in: 0...500)
                    if let start = store.settings.smokeFreeStartedAt {
                        let stats = SmokingStatistics.make(startedAt: start, asOf: .now, cigarettesPerDay: store.settings.cigarettesPerDay, pricePerPack: store.settings.pricePerPack)
                        Text("已坚持 \(stats.daysSmokeFree) 天 · 少吸 \(stats.cigarettesAvoided) 支 · 节省 ¥\(stats.moneySaved)")
                    }
                }
            }
        }
    }

    private func binding<Value>(_ path: WritableKeyPath<HealthToolSettings, Value>) -> Binding<Value> {
        Binding(get: { store.settings[keyPath: path] }, set: { store.settings[keyPath: path] = $0 })
    }

    private func optionalDate(_ path: WritableKeyPath<HealthToolSettings, Date?>) -> Binding<Date> {
        Binding(get: { store.settings[keyPath: path] ?? .now }, set: { store.settings[keyPath: path] = $0 })
    }
}

private struct PassportView: View {
    @ObservedObject var passport: PassportSession
    @State private var signOutError: String?
    var body: some View {
        PaperPage {
            VStack(alignment: .leading, spacing: 18) {
                Text("铮铮通行证").font(.system(size: 30, weight: .semibold))
                Text("社区、好友、消息和陪伴功能需要登录。授权会在系统浏览器会话中完成，应用不会嵌入网页。")
                    .foregroundStyle(.secondary)
                if let account = passport.accountID {
                    Label("已登录：\(account)", systemImage: "checkmark.seal.fill").foregroundStyle(LifeDiaryDesignTokens.moss)
                    Button("退出登录", role: .destructive) {
                        do { try passport.signOut(); signOutError = nil }
                        catch { signOutError = "无法清除本机凭据：\(error.localizedDescription)" }
                    }
                } else {
                    Button("登录铮铮通行证") { passport.beginAuthorization(anchor: NSApp.keyWindow) }
                        .disabled(passport.authorizationStatus == .authorizing)
                        .buttonStyle(.borderedProminent)
                }
                if case .authorizing = passport.authorizationStatus {
                    ProgressView("等待浏览器授权…")
                    Button("取消登录", role: .cancel) { passport.cancelAuthorization() }
                }
                if passport.authorizationError != nil { Text("登录未完成，请检查网络或重试。").foregroundStyle(.red) }
                if let signOutError { Text(signOutError).foregroundStyle(.red) }
                Button("在浏览器打开生活日记网站") {
                    NSWorkspace.shared.open(URL(string: "https://life.zhengzhengstudio.cn")!)
                }
            }
        }
    }
}
