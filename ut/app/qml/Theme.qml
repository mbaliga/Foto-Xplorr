pragma Singleton
import QtQuick 2.15

// Fotoz's own colours and type, the ones the Android app uses in its dark rooms: near-black, one soft ink, the violet
// accent, Hyle Grotesk. Colour never carries meaning alone.
QtObject {
    readonly property color ground: "#0D0D10"
    readonly property color raised: "#1B1A20"
    readonly property color tile: "#17161B"
    readonly property color ink: "#F4F1F7"
    readonly property color dim: "#9F9BA8"
    readonly property color accent: "#CBB4FF"
    readonly property color danger: "#FFB4AB"

    readonly property string face: "Hyle Grotesk Classic"
    readonly property int small: 13
    readonly property int body: 15
    readonly property int word: 17
    readonly property int title: 24

    readonly property int gap: 3          // between photos
    readonly property int margin: 20      // between everything else and the edge
    readonly property int touch: 44
    readonly property int quick: 140      // ms
}
