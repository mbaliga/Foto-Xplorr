import SwiftUI

/// Few words, and the longer ones behind a tap.
struct SettingsView: View {
    @EnvironmentObject private var store: LibraryStore
    @Environment(\.dismiss) private var dismiss
    @State private var open: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text("Fotoz").words(28, medium: true)
                    Spacer()
                    GlyphButton("xmark", "Close") { dismiss() }.keyboardShortcut(.cancelAction)
                }
                .padding(.bottom, 24)
                Text(version).words(15, Look.dim).padding(.bottom, 28)

                if store.access == .limited { action("Change which photos Fotoz can see") { dismiss(); store.manageLimitedSelection() } }
                action("Photos access in Settings") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                }
                Color.clear.frame(height: 24)
                more("Private", """
                    Fotoz has no network code. It makes no requests and has no account, no analytics and no telemetry. Photos \
                    whose originals are only in iCloud are listed with a cloud and are not downloaded.

                    If you got Fotoz through TestFlight or the App Store, Apple may collect crash reports and usage data for \
                    developers, as set in Settings, Privacy & Security, Analytics & Improvements. Fotoz neither reads nor adds to it.
                    """)
                more("Trash and Archived", """
                    These are Fotoz's own. They hide a photo in Fotoz and change nothing in Photos. Deleting something for good \
                    from the Trash deletes it from Photos, which asks you first and keeps it in Recently Deleted for a while. \
                    Favourites are shared with Photos.
                    """)
                more("Search", """
                    Names, albums, dates and kinds: beach, August 2024, album:holiday, type:video, category:screenshot. Put not \
                    in front of a word to leave it out. Finding things by what is in the picture, and by file size, isn't in \
                    this version.
                    """)
                more("Typeface", "Hyle Grotesk Classic, under the SIL Open Font License 1.1.")
            }
            .padding(28)
            .frame(maxWidth: 560, alignment: .leading)
        }
        .background(Look.ground.ignoresSafeArea())
        .preferredColorScheme(.dark)
    }

    private var version: String { "Version " + (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?") }

    private func action(_ words: String, _ go: @escaping () -> Void) -> some View {
        Button(action: go) { Text(words).words(17, Look.accent).frame(minHeight: Look.touch).contentShape(Rectangle()) }.buttonStyle(.plain)
    }

    @ViewBuilder private func more(_ title: String, _ text: String) -> some View {
        Button { withAnimation(.easeOut(duration: 0.15)) { open = open == title ? nil : title } } label: {
            Text(title).words(17, open == title ? Look.ink : Look.dim).frame(maxWidth: .infinity, minHeight: Look.touch, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        if open == title { Text(text).words(15, Look.dim).lineSpacing(4).padding(.bottom, 16).textSelection(.enabled) }
    }
}
