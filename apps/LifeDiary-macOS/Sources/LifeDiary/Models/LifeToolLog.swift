import Foundation

/// 生活日记统一记录内核（iOS / macOS 共享）
///
/// 把「今日工具」从按天覆盖的一次性存储，升级为可沉淀、可回看、可导出、可合并的记录。
/// 纯逻辑，无 UI / 无存储依赖，便于单元测试。
public enum LifeToolKind: String, Codable, CaseIterable, Sendable {
    case plan
    case course
    case meal
    case state
}

public struct LifeToolRecord: Codable, Equatable, Sendable, Identifiable {
    public let id: String
    public let kind: LifeToolKind
    public let text: String
    public let date: String          // YYYY-MM-DD（本地日历）
    public let createdAt: String     // ISO8601
    public var done: Bool
    public var amount: Double        // 饮食花费
    public var note: String          // 课程时间 / 饱腹感
    public var mood: Int?            // 状态评分 0...10

    public init(
        id: String = UUID().uuidString,
        kind: LifeToolKind,
        text: String,
        date: String,
        createdAt: String = ISO8601DateFormatter().string(from: Date()),
        done: Bool = false,
        amount: Double = 0,
        note: String = "",
        mood: Int? = nil
    ) {
        self.id = id
        self.kind = kind
        self.text = String(text.prefix(2000))
        self.date = date
        self.createdAt = createdAt
        self.done = kind == .plan ? done : false
        self.amount = kind == .meal ? max(0, amount) : 0
        self.note = String(note.prefix(160))
        self.mood = kind == .state ? min(10, max(0, mood ?? 3)) : nil
    }
}

public enum LifeToolLog {
    public static func dayKey(_ date: Date = Date(), calendar: Calendar = .current) -> String {
        let year = calendar.component(.year, from: date)
        let month = calendar.component(.month, from: date)
        let day = calendar.component(.day, from: date)
        return String(format: "%04d-%02d-%02d", year, month, day)
    }

    public static func ofDay(_ records: [LifeToolRecord], date: String) -> [LifeToolRecord] {
        records.filter { $0.date == date }.sorted { $0.createdAt < $1.createdAt }
    }

    public static func ofKind(_ records: [LifeToolRecord], kind: LifeToolKind) -> [LifeToolRecord] {
        records.filter { $0.kind == kind }.sorted { $0.createdAt > $1.createdAt }
    }

    public struct DaySlot: Equatable, Sendable {
        public let date: String
        public var plan: Int = 0
        public var course: Int = 0
        public var meal: Int = 0
        public var state: Int? = nil
        public var total: Int = 0
        public init(date: String) { self.date = date }
    }

    /// 最近 N 天回看，空槽也保留。
    public static func recentDays(
        _ records: [LifeToolRecord],
        days: Int = 7,
        now: Date = Date(),
        calendar: Calendar = .current
    ) -> [DaySlot] {
        let count = min(90, max(1, days))
        let today = dayKey(now, calendar: calendar)
        guard let todayDate = dateFromKey(today, calendar: calendar) else { return [] }
        var slots: [DaySlot] = []
        var indexByDate: [String: Int] = [:]
        for offset in stride(from: count - 1, through: 0, by: -1) {
            let date = calendar.date(byAdding: .day, value: -offset, to: todayDate) ?? todayDate
            let key = dayKey(date, calendar: calendar)
            indexByDate[key] = slots.count
            slots.append(DaySlot(date: key))
        }
        for record in records {
            guard let index = indexByDate[record.date] else { continue }
            switch record.kind {
            case .state: slots[index].state = record.mood
            default:
                switch record.kind {
                case .plan: slots[index].plan += 1
                case .course: slots[index].course += 1
                case .meal: slots[index].meal += 1
                case .state: break
                }
            }
            slots[index].total += 1
        }
        return slots
    }

    public static func planProgress(_ records: [LifeToolRecord], date: String) -> (done: Int, total: Int) {
        let plans = ofDay(records, date: date).filter { $0.kind == .plan }
        return (plans.filter { $0.done }.count, plans.count)
    }

    public static func mealSpend(_ records: [LifeToolRecord], date: String) -> Double {
        ofDay(records, date: date).filter { $0.kind == .meal }.reduce(0) { $0 + $1.amount }
    }

    /// 合并：按 id 去重，冲突时保留 createdAt 更新的一条。不覆盖本地独有记录。
    public static func merge(_ local: [LifeToolRecord], _ incoming: [LifeToolRecord]) -> [LifeToolRecord] {
        var map: [String: LifeToolRecord] = [:]
        for record in local + incoming {
            if let existing = map[record.id] {
                if record.createdAt > existing.createdAt { map[record.id] = record }
            } else {
                map[record.id] = record
            }
        }
        return map.values.sorted { $0.createdAt < $1.createdAt }
    }

    public static func dateFromKey(_ key: String, calendar: Calendar = .current) -> Date? {
        let parts = key.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        var components = DateComponents()
        components.year = parts[0]
        components.month = parts[1]
        components.day = parts[2]
        return calendar.date(from: components)
    }
}
