import Photos
import SwiftUI
import UIKit
import FotozKit

/// Hands copies of the originals (or of the edited version, where there is one) to the system share sheet, which is also
/// how iOS opens something in another app. The copies are temporary and are removed when the sheet closes.
@MainActor
enum Share {
    nonisolated private static var folder: URL { FileManager.default.temporaryDirectory.appendingPathComponent("Share") }

    static func send(_ ids: [String], from store: LibraryStore) {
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
            sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: folder) }
            // iPad shows this as a popover, which has to come from somewhere.
            sheet.popoverPresentationController?.sourceView = top.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: top.view.bounds.midX, y: 60, width: 1, height: 1)
            top.present(sheet, animated: true)
            store.selection = []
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
