import QtQuick 2.15
import "." as App

// One short line at the bottom that goes away by itself, with an Undo when there is one.
Rectangle {
    id: toast
    objectName: "toast"
    property string line
    property bool undo: false
    signal undone()
    function say(text, withUndo) { line = text; undo = withUndo === true; showing = text.length > 0; if (showing) life.restart() }
    property bool showing: false
    width: Math.min(row.width + 44, parent.width - 32)
    height: 48
    radius: 24
    color: App.Theme.raised
    border.width: 1
    border.color: "#33F4F1F7"
    opacity: showing ? 1 : 0
    visible: opacity > 0
    Behavior on opacity { NumberAnimation { duration: 180 } }
    Row {
        id: row
        anchors.centerIn: parent
        spacing: 6
        App.Words { anchors.verticalCenter: parent.verticalCenter; text: toast.line; width: Math.min(implicitWidth, toast.parent.width - (toast.undo ? 150 : 80)) }
        App.WordButton { objectName: "undoButton"; visible: toast.undo; text: "Undo"; tint: App.Theme.accent; onClicked: { toast.showing = false; toast.undone() } }
    }
    Timer { id: life; interval: toast.undo ? 7000 : 4000; onTriggered: toast.showing = false }
}
