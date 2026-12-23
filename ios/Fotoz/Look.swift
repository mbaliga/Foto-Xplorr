import SwiftUI

/// Fotoz's own colours and type, the ones its Android, Linux and Ubuntu Touch versions use: near-black, one soft ink,
/// the violet accent, Hyle Grotesk. Colour never carries meaning alone.
enum Look {
    static let ground = Color(red: 0x0D / 255, green: 0x0D / 255, blue: 0x10 / 255)
    static let tile = Color(red: 0x17 / 255, green: 0x16 / 255, blue: 0x1B / 255)
    static let ink = Color(red: 0xF4 / 255, green: 0xF1 / 255, blue: 0xF7 / 255)
    static let dim = Color(red: 0x9F / 255, green: 0x9B / 255, blue: 0xA8 / 255)
    static let accent = Color(red: 0xCB / 255, green: 0xB4 / 255, blue: 1)
    static let danger = Color(red: 1, green: 0xB4 / 255, blue: 0xAB / 255)
    static let gap: CGFloat = 3
    static let margin: CGFloat = 20
    static let touch: CGFloat = 44
}

extension View {
    /// Hyle Grotesk, growing and shrinking with the person's text size.
    func words(_ size: CGFloat = 15, medium: Bool = false, _ color: Color = Look.ink) -> some View {
        font(.custom(medium ? "HyleGroteskClassicMedium" : "HyleGroteskClassicRegular", size: size, relativeTo: .body))
            .foregroundStyle(color)
    }
}

extension View {
    /// Moves aside for the buttons iPadOS puts in the corner of a window that doesn't fill the screen.
    @ViewBuilder func clearOfWindowButtons(_ edge: Edge.Set) -> some View {
        if #available(iOS 26, *), UIDevice.current.userInterfaceIdiom == .pad { containerCornerOffset(edge, sizeToFit: true) } else { self }
    }
}

/// A bare glyph with a full-size touch target and a spoken name.
struct GlyphButton: View {
    let glyph: String, label: String
    var tint = Look.ink
    let action: () -> Void
    init(_ glyph: String, _ label: String, tint: Color = Look.ink, action: @escaping () -> Void) {
        self.glyph = glyph; self.label = label; self.tint = tint; self.action = action
    }
    var body: some View {
        Button(action: action) {
            Label(label, systemImage: glyph).labelStyle(.iconOnly).font(.system(size: 19, weight: .regular)).foregroundStyle(tint)
                .frame(width: Look.touch, height: Look.touch).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .hoverEffect()
        .accessibilityLabel(label)
    }
}
