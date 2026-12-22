import Foundation
import Photos
import FotozKit

/// Reads the library's facts out of PhotoKit, off the main thread. Downloads nothing.
enum LibraryReader {
    /// PHAsset is an immutable record that PhotoKit lets any thread read.
    struct Snapshot: @unchecked Sendable {
        var items: [LibraryAsset] = []
        var assets: [String: PHAsset] = [:]
        var albums: [Album] = []
        var facts: [String: AssetFacts] = [:]
        var unnamed: [String] = []
    }

    static func read(known: [String: AssetFacts]) -> Snapshot {
        var out = Snapshot()
        var inAlbums: [String: [Album]] = [:]
        PHAssetCollection.fetchAssetCollections(with: .album, subtype: .any, options: nil).enumerateObjects { collection, _, _ in
            let album = Album(id: collection.localIdentifier, title: collection.localizedTitle ?? "Album")
            out.albums.append(album)
            PHAsset.fetchAssets(in: collection, options: nil).enumerateObjects { asset, _, _ in
                inAlbums[asset.localIdentifier, default: []].append(album)
            }
        }
        out.albums.sort { $0.title.localizedStandardCompare($1.title) == .orderedAscending }

        let newest = PHFetchOptions()
        newest.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        let all = PHAsset.fetchAssets(with: newest)
        out.items.reserveCapacity(all.count)
        all.enumerateObjects { asset, _, _ in
            let id = asset.localIdentifier, albums = inAlbums[id] ?? []
            var fact = known[id]
            if fact == nil || fact?.modified != asset.modificationDate { out.unnamed.append(id) }
            fact = fact ?? AssetFacts(name: "", mimeType: asset.mediaType == .video ? "video/mp4" : "image/jpeg", modified: nil)
            if known[id] != nil { out.facts[id] = known[id] }
            out.assets[id] = asset
            out.items.append(LibraryAsset(
                id: id, name: fact!.name, folder: albums.map(\.title).joined(separator: ", "), mimeType: fact!.mimeType,
                takenAt: asset.creationDate ?? Date(timeIntervalSince1970: 0),
                width: asset.pixelWidth, height: asset.pixelHeight,
                sizeBytes: 0,   // PhotoKit has no public file-size API; `size:` therefore cannot match on iOS.
                isVideo: asset.mediaType == .video,
                isFavourite: asset.isFavorite,
                isScreenshot: asset.mediaSubtypes.contains(.photoScreenshot),
                isLivePhoto: asset.mediaSubtypes.contains(.photoLive),
                duration: asset.duration, albumIds: albums.map(\.id)))
        }
        return out
    }

    /// Fills in the names and types [read] had to leave out: one lookup per item, which is what makes it slow.
    static func name(_ snapshot: Snapshot) -> Snapshot {
        var out = snapshot
        for id in snapshot.unnamed {
            autoreleasepool {
                guard let asset = snapshot.assets[id] else { return }
                let resources = PHAssetResource.assetResources(for: asset)
                let primary = resources.first { $0.type == .photo || $0.type == .video } ?? resources.first
                let name = primary?.originalFilename ?? ""
                out.facts[id] = AssetFacts(name: name, mimeType: MimeTypes.mime(uti: primary?.uniformTypeIdentifier, fileName: name),
                                           modified: asset.modificationDate)
            }
        }
        for i in out.items.indices {
            guard let fact = out.facts[out.items[i].id] else { continue }
            out.items[i].name = fact.name; out.items[i].mimeType = fact.mimeType
        }
        out.unnamed = []
        return out
    }
}
