import QtQuick 2.15
import QtQuick.Controls 2.15
import "." as App

// The folders Fotoz shows, two switches, and what version this is.
Item {
    id: sheet
    objectName: "settingsPage"
    signal closed()
    signal chooseWanted()
    Rectangle { anchors.fill: parent; color: App.Theme.ground }
    MouseArea { anchors.fill: parent }
    App.IconButton { id: back; objectName: "closeSettings"; x: 8; y: 12; glyph: "back"; label: "Back"; onClicked: sheet.closed() }
    Flickable {
        anchors.top: back.bottom; anchors.bottom: parent.bottom
        anchors.horizontalCenter: parent.horizontalCenter
        width: Math.min(parent.width, 620)
        contentHeight: column.height + 60
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        Column {
            id: column
            x: App.Theme.margin; y: 12
            width: parent.width - App.Theme.margin * 2
            App.Words { text: "Folders"; font.pixelSize: App.Theme.title; font.weight: Font.Medium; bottomPadding: 10 }
            Repeater {
                objectName: "sourceList"
                model: Library.sources
                Item {
                    width: column.width; height: 48
                    App.Words { anchors.left: parent.left; anchors.right: drop.left; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter; text: modelData; elide: Text.ElideMiddle }
                    App.IconButton { id: drop; anchors.right: parent.right; anchors.rightMargin: -10; anchors.verticalCenter: parent.verticalCenter; glyph: "close"; tint: App.Theme.dim; label: "Stop showing this folder"; onClicked: Library.removeFolder(modelData) }
                }
            }
            App.WordButton { objectName: "addFolderButton"; x: -12; visible: Library.desktop; text: "Add a folder"; tint: App.Theme.accent; onClicked: sheet.chooseWanted() }
            // The phone has no folder dialog, and its sandbox lets an app see only Pictures and Videos.
            App.WordButton { x: -12; visible: !Library.desktop; text: "Add Pictures and Videos"; tint: App.Theme.accent; onClicked: Library.addUsualFolders() }
            App.WordButton { objectName: "rescanButton"; x: -12; visible: Library.sources.length > 0; enabled: !Library.syncing; text: Library.syncing ? "Reading your folders" : "Look for new photos"; tint: Library.syncing ? App.Theme.dim : App.Theme.accent; onClicked: Library.rescanAll() }
            Item { width: 1; height: 28 }
            App.Toggle { objectName: "watchCheck"; visible: Library.desktop; width: column.width; text: "Notice new photos by itself"; checked: Library.watching; onToggled: Library.watching = checked }
            App.Toggle { objectName: "videosCheck"; width: column.width; text: "Show videos with photos"; checked: Library.showVideos; onToggled: Library.showVideos = checked }
            Item { width: 1; height: 36 }
            App.Words { text: "Fotoz " + AppVersion; color: App.Theme.dim }
            App.Words { width: column.width; topPadding: 6; text: "Offline. No account, no tracking, nothing leaves this device unless you send it."; color: App.Theme.dim; wrapMode: Text.WordWrap; elide: Text.ElideNone }
            App.Words { width: column.width; topPadding: 6; visible: !Library.ready; text: Library.coreError; color: App.Theme.danger; wrapMode: Text.WrapAnywhere; elide: Text.ElideNone }
        }
    }
}
