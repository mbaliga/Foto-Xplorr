import QtQuick 2.15
import QtQuick.Controls 2.15
import "." as App

AbstractButton {
    id: toggle
    checkable: true
    implicitHeight: 52
    focusPolicy: Qt.TabFocus
    Accessible.role: Accessible.CheckBox
    Accessible.name: text
    Accessible.checked: checked
    contentItem: Item {
        App.Words { anchors.left: parent.left; anchors.right: track.left; anchors.rightMargin: 16; anchors.verticalCenter: parent.verticalCenter; text: toggle.text }
        Rectangle {
            id: track
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            width: 44; height: 26; radius: 13
            color: toggle.checked ? App.Theme.accent : "transparent"
            border.width: toggle.checked ? 0 : 1.6
            border.color: App.Theme.dim
            Rectangle {
                anchors.verticalCenter: parent.verticalCenter
                x: toggle.checked ? parent.width - width - 4 : 5
                width: toggle.checked ? 18 : 14; height: width; radius: width / 2
                color: toggle.checked ? App.Theme.ground : App.Theme.dim
                Behavior on x { NumberAnimation { duration: App.Theme.quick } }
            }
        }
    }
    background: Rectangle { color: App.Theme.ink; radius: 12; opacity: toggle.visualFocus ? 0.1 : 0 }
}
