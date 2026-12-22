import QtQuick 2.15
import "." as App

// Asked only before something that can't be undone.
Item {
    id: confirm
    objectName: "confirm"
    property string question
    property string verb
    property var act: null
    visible: false
    function ask(question, verb, act) { confirm.question = question; confirm.verb = verb; confirm.act = act; visible = true; forceActiveFocus() }
    function answer(yes) { visible = false; var a = act; act = null; if (yes && a) a() }
    Keys.onEscapePressed: answer(false)
    Rectangle { anchors.fill: parent; color: "#B0000000" }
    MouseArea { anchors.fill: parent; hoverEnabled: true; onWheel: function (w) { w.accepted = true } onClicked: confirm.answer(false) }
    Rectangle {
        anchors.centerIn: parent
        width: Math.min(parent.width - 40, 380)
        height: words.height + 100
        radius: 22
        color: App.Theme.raised
        MouseArea { anchors.fill: parent }
        App.Words { id: words; x: 26; y: 28; width: parent.width - 52; text: confirm.question; font.pixelSize: App.Theme.word; wrapMode: Text.WordWrap; elide: Text.ElideNone }
        Row {
            anchors.right: parent.right; anchors.rightMargin: 14
            anchors.bottom: parent.bottom; anchors.bottomMargin: 14
            App.WordButton { objectName: "confirmNo"; text: "Cancel"; onClicked: confirm.answer(false) }
            App.WordButton { objectName: "confirmYes"; text: confirm.verb; tint: App.Theme.danger; onClicked: confirm.answer(true) }
        }
    }
}
