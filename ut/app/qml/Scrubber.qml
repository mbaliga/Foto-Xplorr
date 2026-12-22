import QtQuick 2.15
import "." as App

// The right edge: drag it to run through the whole library by date. It measures by photos, not by pixels, so it lands
// where it says it will even in a library that has never been scrolled.
Item {
    id: scrubber
    property ListView list
    readonly property bool useful: list && list.contentHeight > list.height * 3
    property real at: 0
    function follow() {
        if (!drag.pressed && list) at = list.atYEnd ? 1 : Library.timeline.fractionOf(list.indexAt(4, list.contentY + 4))
    }
    Connections { target: scrubber.list; function onContentYChanged() { scrubber.follow() } }

    Rectangle {
        id: thumb
        visible: scrubber.useful
        anchors.right: parent.right
        anchors.rightMargin: 4
        width: drag.pressed || drag.containsMouse ? 6 : 4
        height: 52
        radius: width / 2
        y: scrubber.at * (scrubber.height - height)
        color: App.Theme.ink
        opacity: drag.pressed ? 1 : drag.containsMouse ? 0.7 : (scrubber.list && scrubber.list.moving) || Library.desktop ? 0.35 : 0
        Behavior on opacity { NumberAnimation { duration: 200 } }
    }
    Rectangle {
        visible: drag.pressed
        anchors.right: thumb.left
        anchors.rightMargin: 14
        anchors.verticalCenter: thumb.verticalCenter
        width: month.implicitWidth + 32
        height: 40
        radius: 20
        color: App.Theme.raised
        App.Words { id: month; anchors.centerIn: parent; font.weight: Font.Medium }
    }
    MouseArea {
        id: drag
        objectName: "scrubber"
        enabled: scrubber.useful
        visible: enabled
        anchors.right: parent.right
        width: 22
        height: parent.height
        hoverEnabled: Library.desktop
        preventStealing: true
        function go(y) {
            scrubber.at = Math.max(0, Math.min(1, (y - thumb.height / 2) / (scrubber.height - thumb.height)))
            var line = Library.timeline.lineAt(scrubber.at)
            month.text = Library.timeline.monthAt(line)
            scrubber.list.positionViewAtIndex(line, ListView.Beginning)
        }
        onPressed: function (m) { go(m.y) }
        onPositionChanged: function (m) { if (pressed) go(m.y) }
    }
}
