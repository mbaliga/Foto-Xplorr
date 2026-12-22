import Foundation

/// A run of consecutive assets sharing a month, newest first -- the grid's section model.
public struct AssetSection: Equatable, Identifiable, Sendable {
    public let id: String            // "2025-08"
    public let title: String         // "August 2025"
    public let assets: [LibraryAsset]
}

/// Somewhere to be in the library.
public enum Place: Hashable, Sendable {
    case photos, videos, favourites, screenshots, archived, trash
    case album(String)

    /// Archived things show only in Archived, and trashed things only in the Trash, whatever else they are.
    func holds(_ a: LibraryAsset, _ marks: LibraryMarks) -> Bool {
        if marks.isTrashed(a.id) { return self == .trash }
        if marks.isArchived(a.id) { return self == .archived }
        switch self {
        case .photos: return true
        case .videos: return a.isVideo
        case .favourites: return a.isFavourite
        case .screenshots: return a.isScreenshot
        case .archived, .trash: return false
        case .album(let id): return a.albumIds.contains(id)
        }
    }
}

public struct Album: Equatable, Hashable, Identifiable, Sendable {
    public let id: String, title: String
    public init(id: String, title: String) { self.id = id; self.title = title }
}

/// Pure presentation state for the library screen: which assets are visible in the current place for
/// the current query, and how they group. The Kotlin core decides *what matches*; this decides *how it is shown*.
public struct LibraryModel: Sendable {
    public private(set) var all: [LibraryAsset]
    public private(set) var albums: [Album] = []
    public private(set) var place: Place = .photos
    public private(set) var marks = LibraryMarks()
    public private(set) var visibleIds: Set<String>?   // nil = everything (no active query)
    public private(set) var visible: [LibraryAsset] = []
    public private(set) var sections: [AssetSection] = []
    private let calendar: Calendar

    public init(assets: [LibraryAsset] = [], timeZone: TimeZone = .current) {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = timeZone
        self.calendar = cal
        self.all = Self.sortNewestFirst(assets)
        rebuild()
    }

    public mutating func replaceAssets(_ assets: [LibraryAsset], albums: [Album]? = nil) {
        all = Self.sortNewestFirst(assets)
        if let albums { self.albums = albums }
        if case .album(let id) = place, !self.albums.contains(where: { $0.id == id }) { place = .photos }
        rebuild()
    }

    public mutating func apply(_ result: SearchResult) {
        visibleIds = result.showsEverything ? nil : Set(result.ids)
        rebuild()
    }

    public mutating func go(to place: Place) { self.place = place; rebuild() }
    public mutating func setMarks(_ marks: LibraryMarks) { self.marks = marks; rebuild() }

    public mutating func setFavourite(_ ids: Set<String>, _ on: Bool) {
        for i in all.indices where ids.contains(all[i].id) { all[i].isFavourite = on }
        rebuild()
    }

    public func asset(_ id: String) -> LibraryAsset? { all.first { $0.id == id } }

    /// Albums that still show something, with how much.
    public var albumCounts: [(album: Album, count: Int)] {
        var n: [String: Int] = [:]
        for a in all where !marks.isTrashed(a.id) && !marks.isArchived(a.id) { for id in a.albumIds { n[id, default: 0] += 1 } }
        return albums.compactMap { a in n[a.id].map { (a, $0) } }
    }

    private mutating func rebuild() {
        visible = all.filter { place.holds($0, marks) && (visibleIds?.contains($0.id) ?? true) }
        var out: [AssetSection] = []
        var current: (key: String, title: String, items: [LibraryAsset])?
        for asset in visible {
            let c = calendar.dateComponents([.year, .month], from: asset.takenAt)
            let key = String(format: "%04d-%02d", c.year ?? 1970, c.month ?? 1)
            if current?.key != key {
                if let cur = current { out.append(AssetSection(id: cur.key, title: cur.title, assets: cur.items)) }
                current = (key, Self.title(year: c.year ?? 1970, month: c.month ?? 1), [])
            }
            current?.items.append(asset)
        }
        if let cur = current { out.append(AssetSection(id: cur.key, title: cur.title, assets: cur.items)) }
        sections = out
    }

    /// English month names on purpose: the Kotlin parser's date phrases are English ("August 2025"),
    /// and section titles double as the phrase a user can type back to jump there.
    static func title(year: Int, month: Int) -> String {
        let names = ["January","February","March","April","May","June","July","August","September","October","November","December"]
        return "\(names[max(0, min(11, month - 1))]) \(year)"
    }

    private static func sortNewestFirst(_ a: [LibraryAsset]) -> [LibraryAsset] {
        a.sorted { $0.takenAt != $1.takenAt ? $0.takenAt > $1.takenAt : $0.id < $1.id }
    }
}
