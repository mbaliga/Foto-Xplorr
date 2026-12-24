import SwiftUI
import Photos
import ImageIO
import FotozKit

/// One photo or video at a time, full screen. Swipe for the next, pinch or double-tap to zoom, pull down to leave, tap to
/// clear everything away but the picture.
struct Viewer: View {
    @EnvironmentObject private var store: LibraryStore
    @State private var video = VideoControl()     // held, not watched: only its bar redraws as it plays
    @State private var current: String
    @State private var bare = false
    @State private var showDetails = false

    private let leave: () -> Void

    init(start: String, leave: @escaping () -> Void) {
        _current = State(initialValue: start)
        self.leave = leave
    }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            Pager(ids: store.model.visible.map(\.id), current: $current, store: store, video: video,
                  tapped: { withAnimation(.easeOut(duration: 0.15)) { bare.toggle() } },
                  left: leave,
                  binned: { if let asset { bin(asset) } })
                .ignoresSafeArea()
            if let asset, !bare {
                VStack(spacing: 0) {
                    top(asset)
                    Spacer()
                    if asset.isVideo { VideoBar(video: video) }
                }
                .transition(.opacity)
            }
        }
        .overlay(alignment: .bottom) { NoticeLine().padding(.bottom, asset?.isVideo == true ? 96 : 28) }
        .statusBarHidden(bare)
        .persistentSystemOverlays(bare ? .hidden : .automatic)
        .preferredColorScheme(.dark)
        // When this one leaves the place it was in, stand on the one that took its position.
        .onChange(of: store.model.visible.map(\.id)) { before, now in
            guard !now.contains(current) else { return }
            if now.isEmpty { leave() } else { current = now[min(before.firstIndex(of: current) ?? 0, now.count - 1)] }
        }
    }

    private var asset: LibraryAsset? { store.model.visible.first { $0.id == current } }

    private func top(_ asset: LibraryAsset) -> some View {
        HStack(spacing: 0) {
            GlyphButton("chevron.left", "Back", action: leave).keyboardShortcut(.cancelAction)
            Spacer(minLength: 0)
            if store.model.place == .trash {
                GlyphButton("arrow.uturn.backward", "Put back") { store.restore([asset.id]) }
                details(asset)
                GlyphButton("trash", "Delete for good", tint: Look.danger) { store.deleteForGood([asset.id]) }
            } else {
                GlyphButton(asset.isFavourite ? "heart.fill" : "heart", asset.isFavourite ? "Remove from Favourites" : "Add to Favourites",
                            tint: asset.isFavourite ? Look.accent : Look.ink) { store.setFavourite([asset.id], store.model.asset(asset.id)?.isFavourite != true) }
                    .keyboardShortcut("f", modifiers: [])
                ShareButton { video.pause(); return [asset.id] }
                details(asset)
                GlyphButton("archivebox", store.model.place == .archived ? "Move out of Archived" : "Archive") { store.setArchived([asset.id], store.model.place != .archived) }
                GlyphButton("trash", "Move to Trash") { bin(asset) }
            }
        }
        .padding(.horizontal, 6)
        .clearOfWindowButtons(.leading)
        .background(LinearGradient(colors: [.black.opacity(0.55), .clear], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
    }

    /// Beside the button where there is room for that, and a sheet where there isn't.
    private func details(_ asset: LibraryAsset) -> some View {
        GlyphButton("info.circle", "Details") { showDetails.toggle() }
            .keyboardShortcut("i", modifiers: [])
            .popover(isPresented: $showDetails) { Details(asset: asset).environmentObject(store) }
    }

    /// The Trash only takes; what is in it is deleted with its own button.
    private func bin(_ asset: LibraryAsset) { if store.model.place != .trash { store.trash([asset.id]) } }
}

private struct VideoBar: View {
    @ObservedObject var video: VideoControl
    var body: some View {
        HStack(spacing: 10) {
            GlyphButton(video.playing ? "pause.fill" : "play.fill", video.playing ? "Pause" : "Play") { video.toggle() }
                .keyboardShortcut(.space, modifiers: [])
            Text(Wording.clock(video.at)).words(13).monospacedDigit()
            Slider(value: Binding(get: { min(video.at, max(video.length, 0.1)) }, set: { video.seek($0) }), in: 0...max(video.length, 0.1))
                .tint(Look.ink)
                .accessibilityLabel("Position")
            Text(Wording.clock(video.length)).words(13, Look.dim).monospacedDigit()
        }
        .padding(.leading, 6).padding(.trailing, 18).padding(.bottom, 10)
        .background(LinearGradient(colors: [.clear, .black.opacity(0.6)], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
    }
}

/// What the file says about itself. Read from the original when the sheet opens, and only if it is on this device.
private struct Details: View {
    @EnvironmentObject private var store: LibraryStore
    let asset: LibraryAsset
    @State private var camera = ""
    @State private var lens = ""
    @State private var exposure = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text(asset.takenAt.formatted(date: .complete, time: .shortened)).words(20, medium: true)
                VStack(alignment: .leading, spacing: 8) {
                    if !asset.name.isEmpty { Text(asset.name).words(15).textSelection(.enabled) }
                    Text(shape).words(15, Look.dim)
                    if !asset.folder.isEmpty { Text(asset.folder).words(15, Look.dim) }
                }
                if !camera.isEmpty || !exposure.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        if !camera.isEmpty { Text(camera).words(15) }
                        if !lens.isEmpty { Text(lens).words(15, Look.dim) }
                        if !exposure.isEmpty { Text(exposure).words(15, Look.dim) }
                    }
                }
            }
            .frame(minWidth: 264, maxWidth: .infinity, alignment: .leading)
            .padding(28)
        }
        .scrollBounceBehavior(.basedOnSize)
        .presentationDetents([.medium, .large])
        .presentationBackground(Look.ground)
        .preferredColorScheme(.dark)
        .task(id: asset.id) { await read() }
    }

    private var shape: String {
        var out = ["\(asset.width) × \(asset.height)"]
        if asset.isVideo { out.append(Wording.clock(asset.duration)) }
        if asset.isLivePhoto { out.append("Live") }
        if let f = store.formatInfo(for: asset) { out.append(f.format) }
        return out.joined(separator: "   ")
    }

    private func read() async {
        camera = ""; lens = ""; exposure = ""
        guard !asset.isVideo, let ph = store.phAssets[asset.id] else { return }
        let options = PHImageRequestOptions()
        options.isNetworkAccessAllowed = false     // offline identity: never reach iCloud
        options.version = .original
        let data: Data? = await withCheckedContinuation { done in
            PHImageManager.default().requestImageDataAndOrientation(for: ph, options: options) { data, _, _, _ in done.resume(returning: data) }
        }
        guard let data, let source = CGImageSourceCreateWithData(data as CFData, nil),
              let all = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any] else { return }
        let tiff = all[kCGImagePropertyTIFFDictionary] as? [CFString: Any] ?? [:]
        let exif = all[kCGImagePropertyExifDictionary] as? [CFString: Any] ?? [:]
        camera = Wording.camera(make: tiff[kCGImagePropertyTIFFMake] as? String, model: tiff[kCGImagePropertyTIFFModel] as? String)
        lens = exif[kCGImagePropertyExifLensModel] as? String ?? ""
        exposure = Wording.exposure(aperture: exif[kCGImagePropertyExifFNumber] as? Double, seconds: exif[kCGImagePropertyExifExposureTime] as? Double,
                                    iso: (exif[kCGImagePropertyExifISOSpeedRatings] as? [Int])?.first)
    }
}
