import QtQuick 2.15
import QtQuick.Controls 2.15
import "." as App

AbstractButton {
    id: word
    property string words
    property string aside
    property bool current: false
    width: parent ? parent.width : 0
    height: current ? 48 : 38
    hoverEnabled: true
    focusPolicy: Qt.TabFocus
    Accessible.name: words
    Accessible.selected: current
    contentItem: Item {
        App.Words {
            id: label
            anchors.left: parent.left
            anchors.leftMargin: App.Theme.margin
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(implicitWidth, parent.width - App.Theme.margin * 2 - (count.visible ? count.width + 10 : 0))
            text: word.words
            font.pixelSize: word.current ? App.Theme.title : App.Theme.word
            font.weight: word.current ? Font.Medium : Font.Normal
            opacity: word.current ? 1 : word.hovered || word.visualFocus ? 0.9 : 0.55
            Behavior on opacity { NumberAnimation { duration: App.Theme.quick } }
        }
        App.Words {
            id: count
            anchors.left: label.right
            anchors.leftMargin: 10
            anchors.baseline: label.baseline
            visible: text.length > 0 && (word.current || word.hovered)
            text: word.aside
            font.pixelSize: App.Theme.small
            color: App.Theme.dim
        }
    }
    background: null
}
