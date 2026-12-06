import SwiftUI

struct LedgerView: View {
    let api: LifeAPIClient

    @AppStorage("lifediary-ledger-v1") private var stored = Data()
    @State private var entries: [MacLedgerEntry] = []
    @State private var isSyncing = false
    @State private var errorMessage: String?
    @State private var amount = ""
    @State private var note = ""
    @State private var category = "food"

    private let categories = [("food", "餐饮"), ("transport", "交通"), ("shopping", "购物"),
                              ("health", "健康"), ("study", "学习"), ("other", "其他")]

    var body: some View {
        PaperPage {
            VStack(alignment: .leading, spacing: 20) {
                Text("账本").font(.system(size: 30, weight: .semibold))
                Text("账目先保存在本机；饮食记录填写花费时会自动记一笔餐饮支出。手动同步不会覆盖本机独有记录。")
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)

                Picker("分类", selection: $category) {
                    ForEach(categories, id: \.0) { item in Text(item.1).tag(item.0) }
                }
                .pickerStyle(.segmented)
                HStack {
                    TextField("金额（元）", text: $amount).textFieldStyle(.roundedBorder)
                    TextField("备注（可选）", text: $note).textFieldStyle(.roundedBorder)
                    Button("添加") { add() }.buttonStyle(.borderedProminent)
                        .disabled(parsedAmount == nil)
                }
                if let errorMessage { Text(errorMessage).foregroundStyle(.red).font(.caption) }

                Button(action: sync) {
                    Label(isSyncing ? "正在同步…" : "与通行证同步", systemImage: "arrow.triangle.2.circlepath")
                }
                .buttonStyle(.bordered)
                .disabled(isSyncing)

                if entries.isEmpty {
                    NativeEmptyState(
                        title: "还没有账本记录",
                        icon: "book.pages",
                        detail: "账本用于记录与日记相关的收支，所有内容仅在本机与你的账户之间同步。"
                    )
                } else {
                    List {
                        ForEach(entries) { entry in
                            HStack(alignment: .top, spacing: 12) {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(categoryName(entry.category)).fontWeight(.medium)
                                    if !entry.note.isEmpty {
                                        Text(entry.note).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                                    }
                                }
                                Spacer()
                                Text(entry.amount, format: .currency(code: "CNY"))
                                    .foregroundStyle(LifeDiaryDesignTokens.moss)
                            }
                            .padding(.vertical, 4)
                        }
                    }
                    .frame(maxHeight: .infinity)
                }
            }
        }
        .navigationTitle("账本")
        .onAppear { loadLocal() }
    }

    private var parsedAmount: Double? {
        guard let value = Decimal(string: amount, locale: .current), value > 0 else { return nil }
        let number = NSDecimalNumber(decimal: value).doubleValue
        guard number.isFinite, number <= 999_999_999 else { return nil }
        let rounded = (number * 100).rounded() / 100
        return rounded > 0 ? rounded : nil
    }

    private func categoryName(_ id: String) -> String {
        categories.first(where: { $0.0 == id })?.1 ?? (id.isEmpty ? "未分类" : id)
    }

    private func loadLocal() {
        guard !stored.isEmpty else { return }
        do { entries = try JSONDecoder().decode([MacLedgerEntry].self, from: stored) }
        catch { errorMessage = "本机账本读取失败，请保留原有数据。" }
    }

    private func persist(_ next: [MacLedgerEntry]) {
        entries = next.sorted { $0.occurredAt > $1.occurredAt }
        if let data = try? JSONEncoder().encode(entries) { stored = data }
    }

    private func add() {
        guard let value = parsedAmount else { return }
        let entry = MacLedgerEntry(revision: 1, category: category, amount: value,
                                   note: String(note.prefix(120)), occurredAt: Date())
        persist([entry] + entries)
        amount = ""
        note = ""
        errorMessage = nil
    }

    private func sync() {
        isSyncing = true
        errorMessage = nil
        Task {
            defer { isSyncing = false }
            do {
                let local = entries
                let remote = try await api.syncLedger(local)
                var merged = Dictionary(uniqueKeysWithValues: local.map { ($0.id, $0) })
                for entry in remote {
                    if let existing = merged[entry.id] {
                        merged[entry.id] = existing.revision >= entry.revision ? existing : entry
                    } else {
                        merged[entry.id] = entry
                    }
                }
                persist(Array(merged.values))
            } catch {
                errorMessage = "同步失败，本机账目仍然保留：\(error.localizedDescription)"
            }
        }
    }
}
