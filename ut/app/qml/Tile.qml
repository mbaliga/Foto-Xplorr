import QtQuick 2.15
import QtQuick.Window 2.15
import "." as App

// One photo in the grid.
Item {
    id: tile
    property var photo: ({})
    property bool current: false       // the keyboard's place
    property bool selecting: Library.selectionCount > 0
    readonly property bool selected: Library.selectionRevision >= 0 && Library.isSelected(photo.id)
    readonly property int dots: Math.min(320, Math.ceil(width * Screen.devicePixelRatio))
    signal opened()
    signal frameWanted()

    Accessible.role: Accessible.Button
    Accessible.name: (photo.isVideo ? "Video, " : "Photo, ") + photo.name

    // A tile that failed before its video had a frame tries again when one arrives.
    function again() { picture.source = ""; picture.source = photo.tile }

    Rectangle { anchors.fill: parent; color: App.Theme.tile; visible: picture.status !== Image.Ready }
    Image {
        id: picture
        anchors.fill: parent
        anchors.margins: tile.selected ? Math.round(tile.width * 0.09) : 0
        source: tile.photo.tile || ""
        sourceSize: Qt.size(tile.dots, tile.dots)
        fillMode: Image.PreserveAspectCrop
        asynchronous: true
        cache: false
        opacity: status === Image.Ready ? 1 : 0
        onStatusChanged: if (status === Image.Error && tile.photo.isVideo) tile.frameWanted()
        Behavior on opacity { NumberAnimation { duration: App.Theme.quick } }
        Behavior on anchors.margins { NumberAnimation { duration: App.Theme.quick } }
    }
    // What a tile that can't be shown is, in place of a blank: "CR3", "HEIC".
    App.Words {
        anchors.centerIn: parent
        visible: picture.status === Image.Error && !tile.photo.isVideo
        text: String(tile.photo.name).split(".").pop().toUpperCase()
        color: App.Theme.dim
        font.pixelSize: App.Theme.small
    }
    Rectangle {
        anchors.left: picture.left; anchors.right: picture.right; anchors.bottom: picture.bottom
        height: 34
        visible: tile.photo.isVideo === true || tile.photo.favorite === true
        gradient: Gradient {
            GradientStop { position: 0; color: "#00000000" }
            GradientStop { position: 1; color: "#80000000" }
        }
        App.Icon {
            visible: tile.photo.favorite === true
            anchors.left: parent.left; anchors.bottom: parent.bottom; anchors.margins: 7
            width: 14; height: 14
            name: "heart"; filled: true
        }
        App.Words {
            visible: tile.photo.isVideo === true
            anchors.right: parent.right; anchors.bottom: parent.bottom; anchors.margins: 7
            text: Library.humanLength(tile.photo.durationMs) || "Video"
            font.pixelSize: 12
        }
    }
    Rectangle {
        visible: tile.selecting
        anchors.right: parent.right; anchors.top: parent.top; anchors.margins: 6
        width: 22; height: 22; radius: 11
        color: tile.selected ? App.Theme.accent : "#66000000"
        border.width: tile.selected ? 0 : 1.5
        border.color: App.Theme.ink
        App.Icon { anchors.centerIn: parent; width: 16; height: 16; weight: 2; name: "check"; color: App.Theme.ground; visible: tile.selected }
    }
    Rectangle { anchors.fill: parent; color: "transparent"; border.width: 2; border.color: App.Theme.accent; visible: tile.current }
    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        property bool held: false
        onPressed: held = false
        onPressAndHold: { held = true; Library.toggleSelected(tile.photo.row) }
        onClicked: function (mouse) {
            if (held) return
            if (mouse.modifiers & Qt.ShiftModifier) Library.selectTo(tile.photo.row)
            else if (tile.selecting || mouse.button === Qt.RightButton || (mouse.modifiers & Qt.ControlModifier)) Library.toggleSelected(tile.photo.row)
            else tile.opened()
        }
    }
}
