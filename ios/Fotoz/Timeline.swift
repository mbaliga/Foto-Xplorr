import SwiftUI
import Photos
import FotozKit

/// The photos by month, newest first. Tap opens; touch and hold picks, and then a tap picks more.
struct Timeline: View {
    @EnvironmentObject private var store: LibraryStore
    let tile: CGFloat
    let open: (String) -> Void

    var body: some View {
        ScrollView {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: tile), spacing: Look.gap)], alignment: .leading, spacing: Look.gap) {
                ForEach(store.model.sections) { section in
                    Section {
                        ForEach(section.assets) { asset in
                            Tile(asset: asset, picked: store.selection.contains(asset.id), picking: !store.selection.isEmpty)
                                .onTapGesture { if store.selection.isEmpty { open(asset.id) } else { store.toggle(asset.id) } }
                                .onLongPressGesture(minimumDuration: 0.35) {
                                    UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                                    store.toggle(asset.id)
                                }
                                .accessibilityAction(named: "Pick") { store.toggle(asset.id) }
                        }
                    } header: {
                        Text(section.title).words(17, medium: true)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.leading, Look.margin - Look.gap).padding(.top, 22).padding(.bottom, 8)
                            .accessibilityAddTraits(.isHeader)
                    }
                }
            }
            .padding(.horizontal, Look.gap)
            .padding(.bottom, 80)
        }
        .id(store.model.place)      // a new place starts at its top
        .refreshable { store.reload() }
    }
}

struct Tile: View {
    @EnvironmentObject private var store: LibraryStore
    let asset: LibraryAsset
    let picked: Bool, picking: Bool
    @State private var image: UIImage?
    @State private var inCloud = false
    @State private var request: PHImageRequestID?
    @State private var loaded: CGFloat = 0

    var body: some View {
        Look.tile
            .aspectRatio(1, contentMode: .fit)
            .overlay {
                GeometryReader { geo in
                    ZStack {
                        if let image { Image(uiImage: image).resizable().scaledToFill() }
                        else if inCloud { Image(systemName: "icloud").foregroundStyle(Look.dim) }   // only in iCloud; Fotoz won't fetch it
                    }
                    .frame(width: geo.size.width, height: geo.size.height)
                    .onAppear { load(side: geo.size.width) }
                    .onChange(of: geo.size.width) { _, side in      // a wider window can make them bigger
                        guard side > loaded * 1.3, let old = request else { return }
                        store.images.cancelImageRequest(old)
                        request = nil
                        load(side: side)
                    }
                }
            }
            .overlay(alignment: .bottomLeading) {
                HStack(spacing: 6) {
                    if asset.isVideo { Text(Wording.clock(asset.duration)).words(12, medium: true) }
                    if asset.isFavourite { Image(systemName: "heart.fill").font(.system(size: 11)).foregroundStyle(Look.ink) }
                }
                .shadow(color: .black.opacity(0.7), radius: 3).padding(6)
            }
            .overlay {
                if picked {
                    ZStack(alignment: .topTrailing) {
                        Rectangle().strokeBorder(Look.accent, lineWidth: 3)
                        Image(systemName: "checkmark.circle.fill").font(.system(size: 20)).foregroundStyle(Look.ground, Look.accent).padding(8)
                    }
                }
            }
            .clipped()
            .contentShape(Rectangle())
            .contentShape(.hoverEffect, Rectangle())
            .hoverEffect(.highlight)
            .onDisappear { if let request { store.images.cancelImageRequest(request) }; request = nil }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(spoken)
            .accessibilityAddTraits(picked ? [.isButton, .isSelected] : .isButton)
            .accessibilityIdentifier(asset.isVideo ? "video" : "photo")
    }

    private var spoken: String {
        (asset.isVideo ? "Video, " : "Photo, ") + asset.takenAt.formatted(date: .long, time: .shortened) + (asset.isFavourite ? ", favourite" : "")
    }

    /// PhotoKit calls back on the main queue, first with a rough picture and then with the final one. Not awaited: for
    /// something that is only in iCloud the final one may never come.
    private func load(side: CGFloat) {
        guard side > 0, request == nil, let ph = store.phAssets[asset.id] else { return }
        let opts = PHImageRequestOptions()
        opts.deliveryMode = .opportunistic
        opts.isNetworkAccessAllowed = false     // offline identity: never reach iCloud
        opts.resizeMode = .fast
        loaded = side
        let px = side * UITraitCollection.current.displayScale
        request = store.images.requestImage(for: ph, targetSize: CGSize(width: px, height: px), contentMode: .aspectFill, options: opts) { img, info in
            if let img { image = img }
            else if (info?[PHImageResultIsInCloudKey] as? Bool) == true { inCloud = true }
        }
    }
}
