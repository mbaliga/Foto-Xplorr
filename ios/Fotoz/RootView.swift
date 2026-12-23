import SwiftUI
import FotozKit

struct RootView: View {
    @EnvironmentObject private var store: LibraryStore
    @Environment(\.scenePhase) private var phase

    var body: some View {
        ZStack {
            Look.ground.ignoresSafeArea()
            switch store.access {
            case .unknown:
                Doorway(title: "Fotoz", line: "Your photos and videos, on this device only.", action: "Choose what Fotoz can see") { store.requestAccess() }
            case .denied, .restricted:
                Doorway(title: "Fotoz", line: "Fotoz can't see your photos yet.", action: "Open Settings") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                }
            case .limited, .full: LibraryScreen()
            }
        }
        .preferredColorScheme(.dark)
        .tint(Look.accent)
        .onChange(of: phase) { _, now in if now == .active, store.access == .denied || store.access == .unknown { store.refreshAccess() } }
    }
}

private struct Doorway: View {
    let title: String, line: String, action: String
    let go: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(title).words(40, medium: true)
            Text(line).words(17, Look.dim)
            Button(action: go) { Text(action).words(19, medium: true, Look.accent).padding(.vertical, 12).contentShape(Rectangle()) }
                .buttonStyle(.plain).hoverEffect()
                .padding(.top, 18)
        }
        .frame(maxWidth: 420, alignment: .leading)
        .padding(32)
    }
}

/// The photos, with where to go beside them on a wide screen and behind them on a narrow one.
private struct LibraryScreen: View {
    @EnvironmentObject private var store: LibraryStore
    @State private var viewing: String?
    @State private var roomOpen = false
    @State private var searching = false
    @FocusState private var typing: Bool

    var body: some View {
        GeometryReader { geo in
            let wide = geo.size.width >= 760
            HStack(spacing: 0) {
                if wide { Rail(settings: { store.settingsOpen = true }, chosen: {}).frame(width: 216) }
                VStack(spacing: 0) {
                    bar(wide: wide)
                    if store.model.place == .trash, !store.model.visible.isEmpty {
                        line("Hidden here, still in Photos until you delete it.")
                    }
                    if store.access == .limited, store.model.place == .photos, store.selection.isEmpty { limited }
                    if let problem = store.coreError { line("Search isn't working: \(problem)") }
                    if !store.chips.isEmpty { chips }
                    grid(roomy: geo.size.width >= 600)
                }
            }
            .overlay { if !wide { ZStack(alignment: .leading) { room(width: min(geo.size.width * 0.8, 300)) }.frame(maxWidth: .infinity, alignment: .leading) } }
        }
        .overlay(alignment: .bottom) { NoticeLine().padding(.bottom, 20) }
        .sheet(isPresented: $store.settingsOpen) { SettingsView() }
        .fullScreenCover(item: Binding(get: { viewing.map(Seed.init) }, set: { viewing = $0?.id })) { seed in
            Viewer(start: seed.id).environmentObject(store)
        }
        .background {
            Button("Pick all") { store.selection = Set(store.model.visible.map(\.id)) }
                .keyboardShortcut("a").disabled(typing || viewing != nil).opacity(0).accessibilityHidden(true)
        }
        .onChange(of: store.model.place) { _, _ in searching = false; typing = false }
    }
    private struct Seed: Identifiable { let id: String }

    // MARK: the one line above the photos

    @ViewBuilder private func bar(wide: Bool) -> some View {
        HStack(spacing: 0) {
            if !store.selection.isEmpty { picked }
            else {
                if !wide { GlyphButton("line.3.horizontal", "Where to go") { withAnimation(.easeOut(duration: 0.2)) { roomOpen = true } } }
                if searching || !store.query.isEmpty {
                    TextField("", text: $store.query, prompt: Text("Name, album or August 2024").foregroundStyle(Look.dim))
                        .words(17)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .submitLabel(.search)
                        .onKeyPress(.escape) { endSearch(); return .handled }
                        .focused($typing)
                        .onAppear { typing = store.query.isEmpty }     // the field can't take the keyboard before it is there
                        .padding(.leading, wide ? 12 : 6)
                        .accessibilityIdentifier("searchField")
                    GlyphButton("xmark", "Clear search", action: endSearch)
                        .keyboardShortcut(.cancelAction)
                } else {
                    Text(title).words(24, medium: true).lineLimit(1).padding(.leading, wide ? 12 : 4)       // over the months where nothing is before it
                        .accessibilityAddTraits(.isHeader).accessibilityIdentifier("title")
                    Spacer(minLength: 8)
                    GlyphButton("magnifyingglass", "Search") { searching = true }
                        .keyboardShortcut("f", modifiers: .command)
                }
            }
        }
        .padding(.horizontal, 8)
        .frame(height: 60)
        .clearOfWindowButtons(.leading)
    }

    private func endSearch() { store.query = ""; searching = false; typing = false }

    @ViewBuilder private var picked: some View {
        let ids = store.model.visible.map(\.id).filter(store.selection.contains)
        let place = store.model.place
        GlyphButton("xmark", "Clear selection") { store.selection = [] }.keyboardShortcut(.cancelAction)
        Text("\(ids.count)").words(24, medium: true).padding(.leading, 6).accessibilityLabel("\(ids.count) selected")
        Spacer(minLength: 0)
        if place == .trash {
            GlyphButton("arrow.uturn.backward", "Put back") { store.restore(ids) }
            GlyphButton("trash", "Delete for good", tint: Look.danger) { store.deleteForGood(ids) }
        } else {
            GlyphButton("heart", "Add to Favourites") { store.setFavourite(ids, true) }
            ShareButton { ids }
            GlyphButton("archivebox", place == .archived ? "Move out of Archived" : "Archive") { store.setArchived(ids, place != .archived) }
            GlyphButton("trash", "Move to Trash") { store.trash(ids) }.keyboardShortcut(.delete, modifiers: [])
        }
    }

    private var title: String {
        switch store.model.place {
        case .photos: return "Photos"
        case .videos: return "Videos"
        case .favourites: return "Favourites"
        case .screenshots: return "Screenshots"
        case .archived: return "Archived"
        case .trash: return "Trash"
        case .album(let id): return store.model.albums.first { $0.id == id }?.title ?? "Album"
        }
    }

    private func line(_ text: String) -> some View {
        Text(text).words(13, Look.dim).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, Look.margin).padding(.bottom, 8)
    }

    private var limited: some View {
        HStack(spacing: 14) {
            Text("Only the \(store.model.all.count) you picked").words(13, Look.dim)
            Button { store.manageLimitedSelection() } label: { Text("Change").words(13, medium: true, Look.accent).padding(.vertical, 6).contentShape(Rectangle()) }.buttonStyle(.plain)
            Spacer()
        }
        .padding(.horizontal, Look.margin)
    }

    /// What the search understood, in words. An excluded term says so.
    private var chips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 18) {
                ForEach(Array(store.chips.enumerated()), id: \.offset) { _, chip in
                    Text(chip.negated ? "not \(chip.label)" : chip.label).words(13, Look.accent)
                }
            }.padding(.horizontal, Look.margin)
        }
        .padding(.bottom, 8)
    }

    // MARK: photos

    @ViewBuilder private func grid(roomy: Bool) -> some View {
        if store.model.visible.isEmpty {
            VStack { Spacer(); if !store.loading { Text(nothing).words(17, Look.dim) } else { ProgressView() }; Spacer() }.frame(maxWidth: .infinity)
        } else {
            Timeline(tile: roomy ? 150 : 92, open: { viewing = $0 })
        }
    }
    private var nothing: String {
        if !store.query.isEmpty { return "Nothing matches" }
        switch store.model.place {
        case .favourites: return "No favourites yet"
        case .trash: return "The Trash is empty"
        case .archived: return "Nothing archived"
        case .videos: return "No videos"
        case .screenshots: return "No screenshots"
        case .photos, .album: return "No photos"
        }
    }

    // MARK: the room behind the left edge

    @ViewBuilder private func room(width: CGFloat) -> some View {
        let close = { withAnimation(.easeOut(duration: 0.2)) { roomOpen = false } }
        if roomOpen {
            Color.black.opacity(0.55).ignoresSafeArea().onTapGesture(perform: close).transition(.opacity)
                .accessibilityLabel("Close").accessibilityAddTraits(.isButton)
            Rail(settings: { close(); store.settingsOpen = true }, chosen: close)
                .frame(width: width)
                .background(Look.ground.ignoresSafeArea())
                .gesture(DragGesture(minimumDistance: 20).onEnded { if $0.translation.width < -40 { close() } })
                .transition(.move(edge: .leading))
        } else {
            // A thin strip at the edge, so the room can also be pulled out.
            Color.clear.frame(width: 14).contentShape(Rectangle())
                .gesture(DragGesture(minimumDistance: 12).onEnded { if $0.translation.width > 40 { withAnimation(.easeOut(duration: 0.2)) { roomOpen = true } } })
                .accessibilityHidden(true)
        }
    }
}

/// Where to go, as a run of words: the one you are in is large and bright, the rest are smaller and dimmer.
private struct Rail: View {
    @EnvironmentObject private var store: LibraryStore
    let settings: () -> Void
    let chosen: () -> Void
    private let places: [(Place, String)] = [(.photos, "Photos"), (.videos, "Videos"), (.favourites, "Favourites"),
                                             (.screenshots, "Screenshots"), (.archived, "Archived"), (.trash, "Trash")]
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(places, id: \.1) { place, words in word(place, words) }
                    Color.clear.frame(height: 26)
                    ForEach(store.model.albumCounts, id: \.album.id) { item in
                        word(.album(item.album.id), item.album.title, aside: item.count)
                    }
                }
                .padding(.top, 8)       // level with the title beside it
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .scrollIndicators(.hidden)
            GlyphButton("gearshape", "Settings", action: settings).padding(.leading, 10).padding(.bottom, 8)
        }
        .clearOfWindowButtons(.top)
    }

    private func word(_ place: Place, _ words: String, aside: Int? = nil) -> some View {
        let here = store.model.place == place
        return Button { if !here { store.go(to: place) }; chosen() } label: {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(words).words(here ? 24 : 17, medium: here, here ? Look.ink : Look.dim).lineLimit(1)
                if let aside { Text(aside.formatted()).words(13, Look.dim) }
            }
            .frame(maxWidth: .infinity, minHeight: Look.touch, alignment: .leading)
            .padding(.leading, Look.margin)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).hoverEffect()
        .accessibilityAddTraits(here ? .isSelected : [])
    }
}

/// One line at the bottom that says what just happened, and offers to take it back.
struct NoticeLine: View {
    @EnvironmentObject private var store: LibraryStore
    var body: some View {
        if let notice = store.notice {
            HStack(spacing: 22) {
                Text(notice.text).words(15)
                if !notice.undoTrash.isEmpty {
                    Button { store.restore(notice.undoTrash); store.notice = nil } label: { Text("Undo").words(15, medium: true, Look.accent).padding(.vertical, 12).contentShape(Rectangle()) }
                        .buttonStyle(.plain).hoverEffect().keyboardShortcut("z")
                }
            }
            .padding(.horizontal, 22).frame(minHeight: 46)
            .background(Color(red: 0x1B / 255, green: 0x1A / 255, blue: 0x20 / 255), in: Capsule())
            .padding(.horizontal, 20)
            .transition(.opacity)
            .task(id: notice.id) {
                UIAccessibility.post(notification: .announcement, argument: notice.text)
                try? await Task.sleep(nanoseconds: notice.undoTrash.isEmpty ? 2_600_000_000 : 6_000_000_000)
                if !Task.isCancelled, store.notice?.id == notice.id { store.notice = nil }
            }
        }
    }
}
