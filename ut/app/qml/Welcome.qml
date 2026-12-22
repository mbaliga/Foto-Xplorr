import QtQuick 2.15
import "." as App

// A library with nothing in it yet.
Item {
    id: welcome
    signal chooseWanted()
    Column {
        anchors.centerIn: parent
        spacing: 0
        Image { anchors.horizontalCenter: parent.horizontalCenter; source: "qrc:/assets/icon-256.png"; width: 120; height: 120; sourceSize.width: 256; smooth: true; mipmap: true }
        Item { width: 1; height: 28 }
        App.Words { anchors.horizontalCenter: parent.horizontalCenter; text: "Fotoz"; font.pixelSize: 30; font.weight: Font.Medium }
        Item { width: 1; height: 28 }
        App.WordButton { objectName: "addPicturesButton"; anchors.horizontalCenter: parent.horizontalCenter; strong: true; text: "Show my pictures"; onClicked: Library.addUsualFolders() }
        Item { width: 1; height: 6 }
        App.WordButton { objectName: "chooseFolderButton"; anchors.horizontalCenter: parent.horizontalCenter; visible: Library.desktop; text: "Choose a folder"; onClicked: welcome.chooseWanted() }
    }
}
