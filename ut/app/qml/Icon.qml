import QtQuick 2.15
import "." as App

// Line icons drawn on a 24 x 24 grid. A Canvas rather than SVG files: it needs no extra Qt module on any of the
// platforms, stays sharp at every scale and takes its colour from where it is used.
Canvas {
    id: icon
    property string name
    property color color: App.Theme.ink
    property bool filled: false
    property real weight: 1.6
    implicitWidth: 24
    implicitHeight: 24

    readonly property var shapes: ({
        back: "M15 5 L8 12 L15 19",
        next: "M9 5 L16 12 L9 19",
        close: "M6 6 L18 18 M18 6 L6 18",
        menu: "M4 8 L20 8 M4 16 L14 16",
        search: "M10.5 5 A5.5 5.5 0 1 1 10.49 5 M14.6 14.6 L20 20",
        heart: "M12 20 C5 15 3.5 11.5 3.5 8.8 C3.5 6.2 5.5 4.5 7.8 4.5 C9.6 4.5 11.1 5.5 12 7.1 C12.9 5.5 14.4 4.5 16.2 4.5 C18.5 4.5 20.5 6.2 20.5 8.8 C20.5 11.5 19 15 12 20 Z",
        trash: "M5 7 L19 7 M9.5 7 L9.5 4.5 L14.5 4.5 L14.5 7 M7 7 L8 20 L16 20 L17 7 M10.5 10.5 L10.7 16.5 M13.5 10.5 L13.3 16.5",
        restore: "M8 5 L4.5 8.5 L8 12 M4.5 8.5 L14 8.5 A5 5 0 0 1 14 18.5 L9 18.5",
        share: "M12 15 L12 4 M8 8 L12 4 L16 8 M6 12 L6 19.5 L18 19.5 L18 12",
        info: "M12 3.5 A8.5 8.5 0 1 1 11.99 3.5 M12 11 L12 16.5 M12 7.6 L12 7.9",
        archive: "M4.5 5 L19.5 5 L19.5 9 L4.5 9 Z M6 9 L6 19 L18 19 L18 9 M10 13 L14 13",
        play: "M8 5 L19 12 L8 19 Z",
        pause: "M8.5 5.5 L8.5 18.5 M15.5 5.5 L15.5 18.5",
        check: "M6 12.5 L10.5 17 L18.5 7.5",
        plus: "M12 5 L12 19 M5 12 L19 12",
        open: "M13 5 L19 5 L19 11 M19 5 L11 13 M17 14 L17 19 L5 19 L5 7 L10 7",
        copy: "M9 9 L19 9 L19 19 L9 19 Z M5 15 L5 5 L15 5",
        settings: "M4 8 L12.5 8 M17.5 8 L20 8 M15 5.5 A2.5 2.5 0 1 1 14.99 5.5 M4 16 L6.5 16 M11.5 16 L20 16 M9 13.5 A2.5 2.5 0 1 1 8.99 13.5"
    })

    onNameChanged: requestPaint()
    onColorChanged: requestPaint()
    onFilledChanged: requestPaint()
    onWidthChanged: requestPaint()
    onPaint: {
        var c = getContext("2d")
        c.reset()
        if (!shapes[name]) return
        c.scale(width / 24, height / 24)
        c.lineWidth = weight * 24 / Math.max(20, width)
        c.lineCap = "round"
        c.lineJoin = "round"
        c.strokeStyle = icon.color
        c.fillStyle = icon.color
        c.path = shapes[name]
        if (filled) c.fill()
        c.stroke()
    }
}
