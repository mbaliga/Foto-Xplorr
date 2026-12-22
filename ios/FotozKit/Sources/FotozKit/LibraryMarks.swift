import Foundation

/// What Fotoz itself knows about a library it does not own: which items are in its Trash and which are archived.
/// A mark hides an item in Fotoz and changes nothing in Photos. Items leave the Trash only by being put back or by
/// being deleted for good; nothing expires.
public struct LibraryMarks: Codable, Equatable, Sendable {
    public private(set) var trashed: [String: Date] = [:]
    public private(set) var archived: Set<String> = []

    public init() {}

    public func isTrashed(_ id: String) -> Bool { trashed[id] != nil }
    public func isArchived(_ id: String) -> Bool { archived.contains(id) }

    /// An archived item that is trashed stays archived underneath, so putting it back puts it back where it was.
    public mutating func trash(_ ids: some Sequence<String>, at now: Date) {
        for id in ids where trashed[id] == nil { trashed[id] = now }
    }
    public mutating func restore(_ ids: some Sequence<String>) { for id in ids { trashed[id] = nil } }
    public mutating func setArchived(_ ids: some Sequence<String>, _ on: Bool) {
        for id in ids { if on { archived.insert(id) } else { archived.remove(id) } }
    }
    /// After an item is deleted for good. If the person then recovers it in Photos, it comes back as an ordinary photo.
    public mutating func forget(_ ids: some Sequence<String>) { for id in ids { trashed[id] = nil; archived.remove(id) } }
}

/// Keeps the marks between runs, in one small file with the version before it beside it. A file that can't be read is
/// moved aside, never written over.
public struct MarksStore {
    private let file: URL, previous: URL
    private let directory: URL

    public init(directory: URL) {
        self.directory = directory
        file = directory.appendingPathComponent("marks.json")
        previous = directory.appendingPathComponent("marks.previous.json")
    }

    public func load() -> LibraryMarks {
        if let marks = read(file) { return marks }
        if FileManager.default.fileExists(atPath: file.path) {
            var n = 1
            func aside(_ n: Int) -> URL { directory.appendingPathComponent("marks.unreadable-\(n).json") }
            while FileManager.default.fileExists(atPath: aside(n).path) { n += 1 }
            try? FileManager.default.moveItem(at: file, to: aside(n))
        }
        return read(previous) ?? LibraryMarks()
    }

    public func save(_ marks: LibraryMarks) throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        if let now = try? Data(contentsOf: file) { try? now.write(to: previous, options: .atomic) }
        try JSONEncoder().encode(marks).write(to: file, options: .atomic)
    }

    private func read(_ url: URL) -> LibraryMarks? {
        (try? Data(contentsOf: url)).flatMap { try? JSONDecoder().decode(LibraryMarks.self, from: $0) }
    }
}

/// An item's file name and type, which PhotoKit gives up slowly, remembered so that a big library opens quickly.
/// Only a cache: losing it costs time and nothing else.
public struct AssetFacts: Codable, Equatable, Sendable {
    public let name: String, mimeType: String
    public let modified: Date?
    public init(name: String, mimeType: String, modified: Date?) { self.name = name; self.mimeType = mimeType; self.modified = modified }
}

public struct FactsCache {
    private let file: URL
    public init(directory: URL) { file = directory.appendingPathComponent("names.json") }
    public func load() -> [String: AssetFacts] {
        (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode([String: AssetFacts].self, from: $0) } ?? [:]
    }
    public func save(_ facts: [String: AssetFacts]) {
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? JSONEncoder().encode(facts).write(to: file, options: .atomic)
    }
}
