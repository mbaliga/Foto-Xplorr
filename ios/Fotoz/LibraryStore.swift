import Foundation
import Photos
import PhotosUI
import UIKit
import FotozKit

/// The library as Fotoz shows it: what PhotoKit has, plus Fotoz's own Trash and Archived marks. Favourites are Photos'
/// own, so they are the same in both apps. Nothing here reaches iCloud (isNetworkAccessAllowed is false everywhere).
@MainActor
final class LibraryStore: NSObject, ObservableObject, PHPhotoLibraryChangeObserver {
    enum Access: Equatable { case unknown, denied, restricted, limited, full }

    /// One line at the bottom of the screen, with an Undo when there is something to undo.
    struct Notice: Equatable { let id = UUID(); let text: String; var undoTrash: [String] = [] }

    @Published private(set) var access: Access = .unknown
    @Published private(set) var model = LibraryModel()
    @Published private(set) var chips: [QueryChip] = []
    @Published private(set) var loading = false
    @Published private(set) var coreError: String?
    @Published var selection: Set<String> = []
    @Published var notice: Notice?
    @Published var settingsOpen = false     // here, so that ⌘, can open them from anywhere
    @Published var query: String = "" { didSet { if query != oldValue { scheduleSearch() } } }

    /// PHAsset objects by identifier, so cells and the viewer never re-fetch by id.
    private(set) var phAssets: [String: PHAsset] = [:]
    let images = PHCachingImageManager()

    private var core: CoreClient?
    private let marksStore: MarksStore
    private let factsCache: FactsCache
    private var facts: [String: AssetFacts]?
    private var searchTask: Task<Void, Never>?
    private var loadTask: Task<Void, Never>?
    private var changeTask: Task<Void, Never>?
    private var observing = false

    override init() {
        let fm = FileManager.default
        let support = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Fotoz")
        let caches = fm.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("Fotoz")
        marksStore = MarksStore(directory: support)
        factsCache = FactsCache(directory: caches)
        super.init()
        model.setMarks(marksStore.load())
        do { core = try CoreClient(transport: KotlinTransport()) }
        catch { coreError = "\(error)" }   // contract/version drift: shown, never silently ignored
        refreshAccess()
    }

    deinit { if observing { PHPhotoLibrary.shared().unregisterChangeObserver(self) } }

    // MARK: authorization

    func refreshAccess() {
        access = Self.map(PHPhotoLibrary.authorizationStatus(for: .readWrite))
        if access == .full || access == .limited { startObservingAndLoad() }
    }

    func requestAccess() {
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { [weak self] status in
            Task { @MainActor in
                self?.access = Self.map(status)
                if self?.access == .full || self?.access == .limited { self?.startObservingAndLoad() }
            }
        }
    }

    /// iOS "limited library": lets the person widen what Fotoz may see. Fotoz never asks for more
    /// than the person grants; it simply shows what it was given and says so.
    func manageLimitedSelection() {
        guard let root = Self.topController() else { return }
        // The completion-handler overload (iOS 15+): the build SDK on CI has no one-argument form. The picker reports
        // selection changes through PHPhotoLibraryChangeObserver, so the handler has nothing left to do.
        PHPhotoLibrary.shared().presentLimitedLibraryPicker(from: root) { _ in }
    }

    static func topController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        var top = (scenes.first { $0.activationState == .foregroundActive } ?? scenes.first)?.keyWindow?.rootViewController
        while let next = top?.presentedViewController { top = next }
        return top
    }

    private static func map(_ s: PHAuthorizationStatus) -> Access {
        switch s {
        case .authorized: return .full
        case .limited: return .limited
        case .denied: return .denied
        case .restricted: return .restricted
        case .notDetermined: return .unknown
        @unknown default: return .unknown
        }
    }

    // MARK: loading

    private func startObservingAndLoad() {
        if !observing { PHPhotoLibrary.shared().register(self); observing = true }
        reload()
    }

    nonisolated func photoLibraryDidChange(_ changeInstance: PHChange) {
        Task { @MainActor in self.reloadSoon() }
    }

    /// Photos reports one change many times over; read the library once they have settled.
    private func reloadSoon() {
        changeTask?.cancel()
        changeTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 350_000_000)
            guard !Task.isCancelled else { return }
            self?.reload()
        }
    }

    /// Dates, kinds, favourites and albums first, which is quick; then the file names Photos hasn't told Fotoz before.
    func reload() {
        loadTask?.cancel()
        loading = true
        let known = facts, cache = factsCache
        loadTask = Task { [weak self] in
            let read = await Task.detached(priority: .userInitiated) { LibraryReader.read(known: known ?? cache.load()) }.value
            guard !Task.isCancelled, let self else { return }
            self.show(read)
            self.loading = false
            guard !read.unnamed.isEmpty else { return }
            let named = await Task.detached(priority: .utility) { () -> LibraryReader.Snapshot in
                let done = LibraryReader.name(read)
                cache.save(done.facts)
                return done
            }.value
            guard !Task.isCancelled else { return }
            self.show(named)
        }
    }

    private func show(_ read: LibraryReader.Snapshot) {
        facts = read.facts
        phAssets = read.assets
        model.replaceAssets(read.items, albums: read.albums)
        selection.formIntersection(phAssets.keys)
        runSearch()
    }

    // MARK: places, picking

    func go(to place: Place) {
        selection = []
        if !query.isEmpty { query = "" }
        model.go(to: place)
    }

    func toggle(_ id: String) { if selection.contains(id) { selection.remove(id) } else { selection.insert(id) } }

    // MARK: Fotoz's own Trash and Archived

    /// Saved first, shown after: what the screen says is what will be there next time.
    @discardableResult
    private func change(_ edit: (inout LibraryMarks) -> Void) -> Bool {
        var marks = model.marks
        edit(&marks)
        do { try marksStore.save(marks) }
        catch { notice = Notice(text: "Couldn't be saved. Is the storage full?"); return false }
        model.setMarks(marks)
        selection = []
        return true
    }

    func trash(_ ids: [String]) {
        let fresh = ids.filter { !model.marks.isTrashed($0) }
        guard !fresh.isEmpty, change({ $0.trash(fresh, at: Date()) }) else { return }
        notice = Notice(text: fresh.count == 1 ? "Moved to Trash" : "\(fresh.count) moved to Trash", undoTrash: fresh)
    }

    func restore(_ ids: [String]) {
        guard change({ $0.restore(ids) }) else { return }
        notice = Notice(text: ids.count == 1 ? "Put back" : "\(ids.count) put back")
    }

    func setArchived(_ ids: [String], _ on: Bool) {
        guard change({ $0.setArchived(ids, on) }) else { return }
        notice = Notice(text: on ? "Archived" : "Moved out of Archived")
    }

    /// Asks Photos to delete. iOS shows its own question first and then keeps the item in Photos' Recently Deleted.
    /// If the person says no, the item stays in the Trash.
    func deleteForGood(_ ids: [String]) {
        let found = ids.compactMap { phAssets[$0] }
        let assets = found.filter { $0.canPerform(.delete) }
        guard !assets.isEmpty else { notice = Notice(text: "Photos doesn't let Fotoz delete this"); return }
        let gone = assets.map(\.localIdentifier)
        PHPhotoLibrary.shared().performChanges({ PHAssetChangeRequest.deleteAssets(assets as NSArray) }) { [weak self] ok, _ in
            Task { @MainActor in
                guard let self, ok else { return }
                self.change { $0.forget(gone) }
                self.reload()
                if assets.count < found.count { self.notice = Notice(text: "\(found.count - assets.count) couldn't be deleted") }
            }
        }
    }

    // MARK: favourites, in Photos itself

    func setFavourite(_ ids: [String], _ on: Bool) {
        let assets = ids.compactMap { phAssets[$0] }.filter { $0.canPerform(.properties) }
        guard !assets.isEmpty else { notice = Notice(text: "Photos doesn't let Fotoz change this"); return }
        let changed = Set(assets.map(\.localIdentifier))
        model.setFavourite(changed, on)
        selection = []
        PHPhotoLibrary.shared().performChanges({
            for a in assets { PHAssetChangeRequest(for: a).isFavorite = on }
        }) { [weak self] ok, _ in
            guard !ok else { return }
            Task { @MainActor in
                self?.model.setFavourite(changed, !on)
                self?.notice = Notice(text: "Photos couldn't change that")
            }
        }
    }

    // MARK: search

    private struct CoreBox: @unchecked Sendable { let client: CoreClient }   // stateless; the Kotlin side has no shared state

    private func scheduleSearch() {
        searchTask?.cancel()
        searchTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 180_000_000)   // debounce keystrokes
            guard !Task.isCancelled else { return }
            self?.runSearch()
        }
    }

    private func runSearch() {
        let asked = query
        guard !asked.trimmingCharacters(in: .whitespaces).isEmpty else {
            chips = []
            model.apply(SearchResult(showsEverything: true, ids: []))
            return
        }
        guard let core else { return }
        let box = CoreBox(client: core), items = model.all
        searchTask?.cancel()
        searchTask = Task { [weak self] in
            let answer = await Task.detached(priority: .userInitiated) {
                Result { (try box.client.parse(asked).chips, try box.client.search(asked, in: items)) }
            }.value
            guard !Task.isCancelled, let self, self.query == asked else { return }
            switch answer {
            case .success(let (chips, found)):
                self.chips = chips
                self.model.apply(found)
                self.coreError = nil
            case .failure(let error): self.coreError = "\(error)"
            }
        }
    }

    /// For the viewer's info sheet: what the Kotlin core says the format can do.
    func formatInfo(for asset: LibraryAsset) -> FormatInfo? {
        try? core?.classify(mimeType: asset.mimeType, fileName: asset.name)
    }
}
