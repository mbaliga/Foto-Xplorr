import QtQuick 2.15
import QtQuick.Controls 2.15
import "." as App

// Where to go, as a run of words: the one you are in is large and bright, the rest are smaller and dimmer. Space alone
// separates them. Down the left of a wide window, and in the left room of a narrow one.
Item {
    id: rail
    signal chosen()
    signal settingsWanted()
    readonly property var places: [
        { album: "EVERYDAY", title: "Photos" },
        { album: "VIDEOS", title: "Videos" },
        { album: "FAVORITES", title: "Favourites" },
        { album: "SCREENSHOTS", title: "Screenshots" },
        { album: "ARCHIVED", title: "Archived" },
        { album: "TRASH", title: "Trash" }
    ]

    Flickable {
        id: flick
        anchors.fill: parent
        anchors.bottomMargin: 64
        contentHeight: column.height + 48
        boundsBehavior: Flickable.StopAtBounds
        clip: true
        Column {
            id: column
            y: 24
            width: rail.width
            Repeater {
                model: rail.places
                RailWord {
                    objectName: "place_" + modelData.album
                    words: modelData.title
                    current: Library.album === modelData.album
                    onClicked: { if (!current) Library.openAlbum(modelData.album, modelData.title); rail.chosen() }
                }
            }
            Item { width: 1; height: 28; visible: Library.folders.count > 0 }
            Repeater {
                id: folderList
                objectName: "folderList"
                model: Library.folders
                RailWord {
                    words: model.name
                    aside: model.itemCount.toLocaleString(Qt.locale(), "f", 0)
                    current: Library.album === "FOLDER" && Library.folderKey === model.folderKey
                    onClicked: { if (!current) Library.openFolder(model.folderKey, model.name); rail.chosen() }
                }
            }
        }
    }
    App.IconButton {
        objectName: "settingsButton"
        anchors.left: parent.left
        anchors.leftMargin: 10
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 12
        glyph: "settings"
        label: "Folders and settings"
        onClicked: rail.settingsWanted()
    }
}
