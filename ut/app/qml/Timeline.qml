import QtQuick 2.15
import QtQuick.Controls 2.15
import "." as App

// The grid: months, newest first, scrolled by lines (TimelineModel) so that it stays quick however long it gets.
Item {
    id: view
    property int current: -1               // the photo the keyboard is on
    property real wanted: Library.desktop ? 190 : 118   // tile size; pinch or Ctrl+wheel changes it
    signal opened(int row)
    signal frameWanted(var photo)

    readonly property int columns: Math.max(2, Math.round(list.width / wanted))
    readonly property real side: (list.width - App.Theme.gap * (columns - 1)) / columns
    onColumnsChanged: {
        // Stay on the same photo when the lines change length.
        var top = list.indexAt(10, list.contentY + 80)
        var row = top > 0 ? list.model.data(list.model.index(top, 0), 0x0102) : 0   // FirstRole
        Library.timeline.columns = columns
        if (row > 0) list.positionViewAtIndex(Library.timeline.lineOf(row), ListView.Beginning)
    }
    Component.onCompleted: Library.timeline.columns = columns
    function resize(factor) { wanted = Math.max(64, Math.min(420, wanted * factor)) }
    function show(row) { list.positionViewAtIndex(Library.timeline.lineOf(row), ListView.Contain) }
    function toTop() { list.positionViewAtBeginning() }

    function move(dx, dy) {
        current = Library.timeline.step(current, dx, dy)
        show(current)
    }
    Keys.onLeftPressed: move(-1, 0)
    Keys.onRightPressed: move(1, 0)
    Keys.onUpPressed: move(0, -1)
    Keys.onDownPressed: move(0, 1)
    Keys.onReturnPressed: if (current >= 0) opened(current)
    Keys.onEnterPressed: if (current >= 0) opened(current)
    Keys.onPressed: function (e) {
        if (e.key === Qt.Key_Space && current >= 0) { Library.toggleSelected(current); e.accepted = true }
        else if (e.key === Qt.Key_PageDown) { move(0, Math.max(1, Math.floor(list.height / side))); e.accepted = true }
        else if (e.key === Qt.Key_PageUp) { move(0, -Math.max(1, Math.floor(list.height / side))); e.accepted = true }
        else if (e.key === Qt.Key_Home) { current = 0; toTop(); e.accepted = true }
        else if (e.key === Qt.Key_End) { current = Library.assets.count - 1; show(current); e.accepted = true }
    }

    ListView {
        id: list
        objectName: "grid"
        anchors.fill: parent
        anchors.rightMargin: Library.desktop ? 14 : 0
        model: Library.timeline
        clip: true
        cacheBuffer: Math.max(400, height)
        boundsBehavior: Flickable.StopAtBounds
        flickDeceleration: 2600
        maximumFlickVelocity: 9000
        delegate: Item {
            id: line
            // Both are undefined for a moment while a line that is going away is still drawn.
            readonly property var photos: tiles || []
            readonly property string month: heading || ""
            width: ListView.view ? ListView.view.width : 0
            height: month.length ? (index === 0 ? 48 : 72) : view.side + App.Theme.gap
            App.Words {
                visible: line.month.length > 0
                anchors.left: parent.left
                anchors.leftMargin: Library.desktop ? 2 : App.Theme.margin - 4
                anchors.bottom: parent.bottom
                anchors.bottomMargin: 14
                text: line.month
                font.pixelSize: App.Theme.word
                font.weight: Font.Medium
            }
            Row {
                spacing: App.Theme.gap
                Repeater {
                    model: line.photos
                    App.Tile {
                        width: view.side
                        height: view.side
                        photo: modelData
                        current: view.activeFocus && view.current === modelData.row
                        onOpened: { view.current = modelData.row; view.opened(modelData.row) }
                        onFrameWanted: view.frameWanted(modelData)
                        Connections {
                            target: view.videoFrames
                            ignoreUnknownSignals: true
                            function onReady(address) { if (address === modelData.tile) again() }
                        }
                    }
                }
            }
        }
        footer: Item { width: 1; height: 40 }
        WheelHandler {
            acceptedModifiers: Qt.ControlModifier
            onWheel: function (e) { view.resize(e.angleDelta.y > 0 ? 1.12 : 1 / 1.12) }
        }
    }
    // Another album: the list drops every line it holds. Left to itself it keeps some for good, as ghosts under the new
    // album, when changes it has not drawn yet are waiting (photos trashed, then another album opened at once).
    Connections {
        target: Library
        function onViewChanged() { list.model = null; list.model = Library.timeline }
    }
    property var videoFrames: null

    PinchHandler {
        target: null
        property real before: 1
        onActiveChanged: before = 1
        onActiveScaleChanged: if (active && Math.abs(activeScale / before - 1) > 0.12) { view.resize(activeScale / before); before = activeScale }
    }

    App.Scrubber { anchors.fill: parent; list: list }
}
