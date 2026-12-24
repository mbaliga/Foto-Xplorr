import QtQuick 2.15
import QtQuick.Controls 2.15
import "." as App

// An icon with a finger-sized target, a name for screen readers, and that name as a hint under the pointer.
AbstractButton {
    id: button
    property string glyph: ""
    property string label: ""
    property bool filled: false
    property color tint: App.Theme.ink
    implicitWidth: App.Theme.touch
    implicitHeight: App.Theme.touch
    hoverEnabled: true
    focusPolicy: Qt.TabFocus
    Accessible.name: label
    ToolTip.visible: hovered && label.length > 0 && Library.desktop
    ToolTip.delay: 500
    ToolTip.text: label
    contentItem: Item {
        App.Icon {
            anchors.centerIn: parent
            name: button.glyph
            filled: button.filled
            color: button.tint
            opacity: !button.enabled ? 0.3 : button.pressed ? 0.5 : button.hovered || !Library.desktop ? 1 : 0.82
        }
    }
    background: Rectangle {
        radius: width / 2
        color: App.Theme.ink
        opacity: button.visualFocus ? 0.16 : button.hovered ? 0.07 : 0
        Behavior on opacity { NumberAnimation { duration: App.Theme.quick } }
    }
}
