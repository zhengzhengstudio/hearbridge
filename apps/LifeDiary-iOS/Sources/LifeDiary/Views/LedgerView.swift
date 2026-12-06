import SwiftUI
import LifeDiaryCore

@MainActor
struct LedgerView: View {
    let repository: LifeAppState
    @AppStorage("lifediary-ledger-v1") private var stored = Data()
    @State private var entries: [LedgerEntry] = []
    @State private var amount = ""
    @State private var note = ""
    @State private var kind = "expense"
    @State private var category = "food"
    @State private var status = ""
    @State private var isSyncing = false
    @State private var isReadable = true

    private let categories = [("food", "餐饮"), ("transport", "交通"), ("shopping", "购物"),
                              ("health", "健康"), ("study", "学习"), ("other", "其他")]

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 16) {
                Text("记账").font(LifeTheme.pageTitle)
                Text("账目会先保存到本机。手动同步可将账目传到已绑定的通行证。")
                    .foregroundStyle(.secondary)
                Group {
                Picker("收支类型", selection: $kind) {
                    Text("支出").tag("expense")
                    Text("收入").tag("income")
                }
                Picker("分类", selection: $category) {
                    ForEach(categories, id: \.0) { item in Text(item.1).tag(item.0) }
                }
                TextField("金额（元）", text: $amount).keyboardType(.decimalPad).textFieldStyle(.roundedBorder)
                TextField("备注（可选）", text: $note).textFieldStyle(.roundedBorder)
                Button("保存账目") { addEntry() }
                    .buttonStyle(.borderedProminent)
                    .disabled(parsedAmount == nil || isSyncing || !isReadable)
                Button("与通行证同步") { Task { await sync() } }
                    .buttonStyle(.bordered)
                    .disabled(isSyncing || !isReadable)
                }
                if !status.isEmpty { Text(status).font(.footnote).foregroundStyle(.secondary) }
                Divider()
                if entries.isEmpty { Text("还没有账目。").foregroundStyle(.secondary) }
                ForEach(entries) { entry in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(entry.note.isEmpty ? categoryName(entry.category) : entry.note)
                            Text(entry.occurredAt.formatted(date: .abbreviated, time: .shortened))
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Text((entry.type == "income" ? entry.amount : -entry.amount), format: .currency(code: "CNY"))
                    }
                }
            }
            .padding(LifeTheme.pageInset)
        }
        .lifePaperBackground()
        .navigationTitle("记账")
        .task {
            guard !stored.isEmpty else { return }
            do { entries = try JSONDecoder().decode([LedgerEntry].self, from: stored) }
            catch { isReadable = false; status = "无法读取本机账本，请保留原有数据。" }
        }
    }

    private var parsedAmount: Double? {
        guard let value = Decimal(string: amount, locale: .current), value > 0 else { return nil }
        let number = NSDecimalNumber(decimal: value).doubleValue
        guard number.isFinite, number <= 999_999_999 else { return nil }
        let rounded = (number * 100).rounded() / 100
        return rounded > 0 ? rounded : nil
    }

    private func categoryName(_ id: String) -> String {
        categories.first(where: { $0.0 == id })?.1 ?? "其他"
    }

    private func addEntry() {
        guard let parsedAmount else { return }
        do {
            let entry = LedgerEntry(type: kind, category: category, amount: parsedAmount, note: String(note.prefix(120)))
            try save([entry] + entries)
            amount = ""
            note = ""
            status = "已保存到本机。"
        } catch { status = "暂时无法保存账目，请重试。" }
    }

    private func sync() async {
        isSyncing = true
        status = "正在同步…"
        defer { isSyncing = false }
        do {
            let remote = try await repository.onlineClient.syncLedger(entries)
            let merged = Dictionary((entries + remote).map { ($0.id, $0) }, uniquingKeysWith: { local, server in
                local.revision > server.revision ? local : server
            })
            try save(merged.values.sorted { $0.occurredAt > $1.occurredAt })
            status = "已与通行证同步。"
        } catch { status = "同步失败，请检查通行证和网络。本机账目仍保留。" }
    }

    private func save(_ entries: [LedgerEntry]) throws {
        stored = try JSONEncoder().encode(entries)
        self.entries = entries
    }
}
