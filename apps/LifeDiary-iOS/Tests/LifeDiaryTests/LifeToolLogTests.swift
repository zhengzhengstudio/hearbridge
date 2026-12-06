import XCTest
@testable import LifeDiaryCore

final class LifeToolLogTests: XCTestCase {
    private var calendar: Calendar {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(secondsFromGMT: 8 * 3600)!
        return cal
    }

    private func date(_ y: Int, _ m: Int, _ d: Int) -> Date {
        var c = calendar
        c.timeZone = TimeZone(secondsFromGMT: 0)!
        return c.date(from: DateComponents(year: y, month: m, day: d, hour: 2))!
    }

    func testDayKeyUsesLocalCalendar() {
        XCTAssertEqual(LifeToolLog.dayKey(date(2026, 12, 6), calendar: calendar), "2026-12-06")
    }

    func testRecordsPersistAndNormalize() {
        let r = LifeToolRecord(kind: .meal, text: "米饭青菜", date: "2026-12-06", amount: 12.5)
        XCTAssertEqual(r.amount, 12.5)
        XCTAssertFalse(r.done)
        let bad = LifeToolRecord(kind: .state, text: "x", date: "2026-12-06", mood: 99)
        XCTAssertEqual(bad.mood, 10)
    }

    func testPlanProgressAndMealSpend() {
        var records: [LifeToolRecord] = []
        records.append(LifeToolRecord(kind: .plan, text: "A", date: "2026-12-06", done: true))
        records.append(LifeToolRecord(kind: .plan, text: "B", date: "2026-12-06"))
        records.append(LifeToolRecord(kind: .meal, text: "午饭", date: "2026-12-06", amount: 18))
        records.append(LifeToolRecord(kind: .meal, text: "晚饭", date: "2026-12-06", amount: 25.5))
        let progress = LifeToolLog.planProgress(records, date: "2026-12-06")
        XCTAssertEqual(progress.done, 1)
        XCTAssertEqual(progress.total, 2)
        XCTAssertEqual(LifeToolLog.mealSpend(records, date: "2026-12-06"), 43.5)
    }

    func testRecentDaysKeepsEmptySlots() {
        let slots = LifeToolLog.recentDays([], days: 7, now: date(2026, 12, 6), calendar: calendar)
        XCTAssertEqual(slots.count, 7)
        XCTAssertEqual(slots.last?.date, "2026-12-06")
        XCTAssertTrue(slots.allSatisfy { $0.total == 0 })
    }

    func testMergeDoesNotOverwriteLocal() {
        let a = LifeToolRecord(id: "a", kind: .plan, text: "本地", date: "2026-12-01", createdAt: "2026-12-01T00:00:00.000Z")
        let b1 = LifeToolRecord(id: "b", kind: .plan, text: "旧", date: "2026-12-02", createdAt: "2026-12-02T00:00:00.000Z")
        let b2 = LifeToolRecord(id: "b", kind: .plan, text: "新", date: "2026-12-03", createdAt: "2026-12-03T00:00:00.000Z")
        let c = LifeToolRecord(id: "c", kind: .plan, text: "导入", date: "2026-12-04", createdAt: "2026-12-04T00:00:00.000Z")
        let merged = LifeToolLog.merge([a, b1], [b2, c])
        XCTAssertEqual(merged.count, 3)
        XCTAssertEqual(merged.first { $0.id == "b" }?.text, "新")
        XCTAssertNotNil(merged.first { $0.id == "a" })
    }
}
