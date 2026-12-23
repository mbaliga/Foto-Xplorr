import Photos
import SwiftUI
import UIKit
import FotozKit

/// Hands copies of the originals (or of the edited version, where there is one) to the system share sheet, which is also
/// how iOS opens something in another app. The copies are temporary and are removed when the sheet closes.
@MainActor
enum Share {
    nonisolated private static var folder: URL { FileManager.default.temporaryDirectory.appendingPathComponent("Share") }

    /// [spot]: what was pressed. On an iPad the sheet comes out of it.
    static func send(_ ids: [String], from store: LibraryStore, at spot: UIView?) {
        let picked = ids.compactMap { store.phAssets[$0] }
        Task {
            try? FileManager.default.removeItem(at: folder)
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            let resources = picked.compactMap { best($0) }
            let names = Wording.shareNames(resources.map(\.originalFilename))
            var files: [URL] = []
            for (resource, name) in zip(resources, names) {
                let url = folder.appendingPathComponent(name)
                if await write(resource, to: url) { files.append(url) }
            }
            if files.count < picked.count {
                let n = picked.count - files.count
                store.notice = LibraryStore.Notice(text: n == 1 ? "One is only in iCloud and can't be shared from here" : "\(n) are only in iCloud and can't be shared from here")
            }
            guard !files.isEmpty, let top = LibraryStore.topController() else { return }
            let sheet = UIActivityViewController(activityItems: files, applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, _, _, _ in
                try? FileManager.default.removeItem(at: folder)
                store.selection = []        // not sooner: the button the sheet hangs from goes with it
            }
            if let from = spot?.window == nil ? top.view : spot {
                sheet.popoverPresentationController?.sourceView = from
                sheet.popoverPresentationController?.sourceRect = from == spot ? from.bounds : CGRect(x: from.bounds.midX, y: 60, width: 1, height: 1)
            }
            top.present(sheet, animated: true)
        }
    }

    nonisolated private static func best(_ asset: PHAsset) -> PHAssetResource? {
        let all = PHAssetResource.assetResources(for: asset)
        let wanted: [PHAssetResourceType] = asset.mediaType == .video ? [.fullSizeVideo, .video] : [.fullSizePhoto, .photo]
        for type in wanted { if let r = all.first(where: { $0.type == type }) { return r } }
        return all.first
    }

    private static func write(_ resource: PHAssetResource, to url: URL) async -> Bool {
        let options = PHAssetResourceRequestOptions()
        options.isNetworkAccessAllowed = false     // offline identity: never reach iCloud
        return await withCheckedContinuation { done in
            PHAssetResourceManager.default().writeData(for: resource, toFile: url, options: options) { error in done.resume(returning: error == nil) }
        }
    }
}

/// The Share button, which knows where it is on the screen.
struct ShareButton: View {
    @EnvironmentObject private var store: LibraryStore
    let ids: () -> [String]
    @State private var spot = Spot()

    var body: some View {
        GlyphButton("square.and.arrow.up", "Share") { Share.send(ids(), from: store, at: spot.view) }
            .background(SpotView(spot: spot))
    }

    private final class Spot { weak var view: UIView? }
    private struct SpotView: UIViewRepresentable {
        let spot: Spot
        func makeUIView(context: Context) -> UIView {
            let v = UIView()
            v.isUserInteractionEnabled = false
            spot.view = v
            return v
        }
        func updateUIView(_ v: UIView, context: Context) { spot.view = v }
    }
}
