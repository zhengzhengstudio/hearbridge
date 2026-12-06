import Foundation

public struct LedgerEntry: Codable, Identifiable, Equatable, Sendable {
    public let id: UUID
    public let type: String
    public let category: String
    public let amount: Double
    public let note: String
    public let occurredAt: Date
    public let updatedAt: Date
    public let revision: Int

    private enum CodingKeys: String, CodingKey {
        case id, type, category, amount, note, occurredAt, updatedAt, revision
    }

    public init(type: String, category: String, amount: Double, note: String, date: Date = .now) {
        self.id = UUID()
        self.type = type
        self.category = category
        self.amount = amount
        self.note = note
        self.occurredAt = date
        self.updatedAt = date
        self.revision = 1
    }

    public init(from decoder: Decoder) throws {
        let fields = try decoder.container(keyedBy: CodingKeys.self)
        id = try fields.decode(UUID.self, forKey: .id)
        type = try fields.decodeIfPresent(String.self, forKey: .type) ?? "expense"
        category = try fields.decode(String.self, forKey: .category)
        amount = try fields.decode(Double.self, forKey: .amount)
        note = try fields.decodeIfPresent(String.self, forKey: .note) ?? ""
        occurredAt = try Self.readDate(fields, key: .occurredAt)
        updatedAt = fields.contains(.updatedAt) ? try Self.readDate(fields, key: .updatedAt) : occurredAt
        revision = try fields.decodeIfPresent(Int.self, forKey: .revision) ?? 1
    }

    public func encode(to encoder: Encoder) throws {
        var fields = encoder.container(keyedBy: CodingKeys.self)
        let formatter = Self.fractionalDateFormatter()
        try fields.encode(id.uuidString.lowercased(), forKey: .id)
        try fields.encode(type, forKey: .type)
        try fields.encode(category, forKey: .category)
        try fields.encode(amount, forKey: .amount)
        try fields.encode(note, forKey: .note)
        try fields.encode(formatter.string(from: occurredAt), forKey: .occurredAt)
        try fields.encode(formatter.string(from: updatedAt), forKey: .updatedAt)
        try fields.encode(revision, forKey: .revision)
    }

    private static func readDate(_ fields: KeyedDecodingContainer<CodingKeys>, key: CodingKeys) throws -> Date {
        if let date = try? fields.decode(Date.self, forKey: key) { return date }
        let value = try fields.decode(String.self, forKey: key)
        if let date = fractionalDateFormatter().date(from: value) { return date }
        return try Date(value, strategy: .iso8601)
    }

    private static func fractionalDateFormatter() -> ISO8601DateFormatter {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }
}
