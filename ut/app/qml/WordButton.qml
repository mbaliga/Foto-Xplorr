import QtQuick 2.15
import QtQuick.Controls 2.15
import "." as App

// A word that does something. [strong] is the one thing a screen wants pressed.
AbstractButton {
    id: button
    property bool strong: false
    property color tint: App.Theme.ink
    implicitHeight: App.Theme.touch
    implicitWidth: words.implicitWidth + (strong ? 44 : 24)
    hoverEnabled: true
    focusPolicy: Qt.TabFocus
    Accessible.name: text
    contentItem: Item {
        App.Words {
            id: words
            anchors.centerIn: parent
            text: button.text
            font.weight: Font.Medium
            color: button.strong ? App.Theme.ground : button.tint
        }
    }
    background: Rectangle {
        radius: height / 2
        color: button.strong ? App.Theme.accent : App.Theme.ink
        opacity: button.strong ? (button.pressed ? 0.7 : 1) : button.visualFocus ? 0.16 : button.hovered ? 0.07 : 0
    }
}
