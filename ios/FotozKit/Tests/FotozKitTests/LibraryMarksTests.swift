import XCTest
@testable import FotozKit

final class LibraryMarksTests: XCTestCase {
    private var dir: URL!
    private let now = Date(timeIntervalSince1970: 1_790_000_000)

    override func setUpWithError() throws {
        dir = FileManager.default.temporaryDirectory.appendingPathComponent("marks-\(UUID().uuidString)")
    }
    override func tearDownWithError() throws { try? FileManager.default.removeItem(at: dir) }

    private func asset(_ id: String, favourite: Bool = false, video: Bool = false, albums: [String] = []) -> LibraryAsset {
        LibraryAsset(id: id, name: id, mimeType: "image/jpeg", takenAt: now, isVideo: video, isFavourite: favourite, albumIds: albums)
    }

    func testTrashAndArchiveAreStillThereNextTime() throws {
        var m = MarksStore(directory: dir).load()
        XCTAssertEqual(m, LibraryMarks())
        m.trash(["a", "b"], at: now); m.setArchived(["c"], true)
        try MarksStore(directory: dir).save(m)
        let again = MarksStore(directory: dir).load()
        XCTAssertEqual(again, m)
        XCTAssertEqual(again.trashed["a"], now)
    }

    func testTrashedShowsOnlyInTheTrashAndArchivedOnlyInArchived() {
        var model = LibraryModel(assets: [asset("a", favourite: true, albums: ["x"]), asset("b", favourite: true, video: true, albums: ["x"]), asset("c", favourite: true, albums: ["x"])])
        model.replaceAssets(model.all, albums: [Album(id: "x", title: "X")])
        var m = LibraryMarks(); m.trash(["a"], at: now); m.setArchived(["b"], true)
        model.setMarks(m)
        func ids(_ p: Place) -> [String] { model.go(to: p); return model.visible.map(\.id) }
        for p in [Place.photos, .favourites, .album("x")] { XCTAssertEqual(ids(p), ["c"], "\(p)") }
        XCTAssertEqual(ids(.videos), [])
        XCTAssertEqual(ids(.trash), ["a"])
        XCTAssertEqual(ids(.archived), ["b"])
        XCTAssertEqual(model.albumCounts.map(\.count), [1])
        XCTAssertEqual(model.all.count, 3, "nothing in the Trash is dropped from the index")
    }

    func testPuttingBackAnArchivedItemPutsItBackInArchived() {
        var m = LibraryMarks(); m.setArchived(["a"], true); m.trash(["a"], at: now)
        XCTAssertTrue(Place.trash.holds(asset("a"), m)); XCTAssertFalse(Place.archived.holds(asset("a"), m))
        m.restore(["a"])
        XCTAssertTrue(Place.archived.holds(asset("a"), m)); XCTAssertFalse(Place.photos.holds(asset("a"), m))
    }

    func testTrashingAgainKeepsTheFirstDate() {
        var m = LibraryMarks(); m.trash(["a"], at: now); m.trash(["a"], at: now + 60)
        XCTAssertEqual(m.trashed["a"], now)
    }

    func testAPhotoRecoveredAfterDeletionIsOrdinary() {
        var m = LibraryMarks(); m.setArchived(["a"], true); m.trash(["a"], at: now); m.forget(["a"])
        XCTAssertEqual(m, LibraryMarks())
    }

    func testAnUnreadableFileIsSetAsideAndTheOneBeforeItUsed() throws {
        let store = MarksStore(directory: dir)
        var first = LibraryMarks(); first.trash(["a"], at: now)
        var second = first; second.trash(["b"], at: now)
        try store.save(first); try store.save(second)
        let file = dir.appendingPathComponent("marks.json")
        try Data("{ torn".utf8).write(to: file)
        XCTAssertEqual(store.load(), first)
        XCTAssertEqual(try String(contentsOf: dir.appendingPathComponent("marks.unreadable-1.json"), encoding: .utf8), "{ torn")
        try store.save(second)
        XCTAssertEqual(store.load(), second)
    }

    func testAnAlbumThatGoesAwayLeadsBackToPhotos() {
        var model = LibraryModel(assets: [asset("a", albums: ["x"])])
        model.replaceAssets(model.all, albums: [Album(id: "x", title: "X")])
        model.go(to: .album("x"))
        model.replaceAssets([asset("a")], albums: [])
        XCTAssertEqual(model.place, .photos)
        XCTAssertEqual(model.visible.count, 1)
    }

    func testNamesAreRememberedAndLosingThemIsHarmless() {
        let cache = FactsCache(directory: dir)
        XCTAssertEqual(cache.load(), [:])
        let f = ["a": AssetFacts(name: "IMG_1.HEIC", mimeType: "image/heic", modified: now)]
        cache.save(f)
        XCTAssertEqual(FactsCache(directory: dir).load(), f)
    }

    func testWording() {
        XCTAssertEqual([7, 65.4, 3725, -1, .nan].map(Wording.clock), ["0:07", "1:05", "1:02:05", "0:00", "0:00"])
        XCTAssertEqual(Wording.exposure(aperture: 1.78, seconds: 1.0 / 120, iso: 64), "f/1.8   1/120 s   ISO 64")
        XCTAssertEqual(Wording.exposure(aperture: 8, seconds: 2, iso: nil), "f/8   2 s")
        XCTAssertEqual(Wording.camera(make: "Canon", model: "Canon EOS R6"), "Canon EOS R6")
        XCTAssertEqual(Wording.camera(make: "Apple", model: "iPhone 15"), "Apple iPhone 15")
        XCTAssertEqual(Wording.shareNames(["A.jpg", "a.JPG", "../x.png", "", "A.jpg"]), ["A.jpg", "a 2.JPG", "-x.png", "Photo", "A 3.jpg"])
    }
}
