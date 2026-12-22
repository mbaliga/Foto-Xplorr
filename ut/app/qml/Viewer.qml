import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Window 2.15
import "." as App

// One photo or video over the whole window. Swipe or arrow keys to the next, tap to hide the controls.
Item {
    id: viewer
    objectName: "viewerPage"
    property int startIndex: 0
    property bool chrome: true
    property bool details: false
    readonly property int row: pages.currentIndex
    property int changes: 0
    // Always the photo of the page in view, whatever order things are told in: Trash and the rest act on this one.
    readonly property var photo: changes >= 0 ? Library.assets.get(pages.currentIndex) : ({})
    signal closed()
    signal deleteWanted(var ids)
    signal shareWanted(var paths)
    readonly property bool inTrash: photo.trashed === true
    readonly property string path: photo.path || ""

    function ids() { return [photo.assetId] }
    function close() { closed() }
    function toTrash() { if (photo.assetId && !inTrash) Library.trash(ids()) }
    function mark() { if (photo.assetId && !inTrash) Library.setFavorite(ids(), !photo.favorite) }
    function page() { return pages.currentItem }

    focus: true
    Component.onCompleted: forceActiveFocus()
    Keys.onLeftPressed: pages.decrementCurrentIndex()
    Keys.onRightPressed: pages.incrementCurrentIndex()
    Keys.onEscapePressed: close()
    Keys.onDeletePressed: inTrash ? (photo.setAside ? undefined : deleteWanted(ids())) : toTrash()
    Keys.onPressed: function (e) {
        if (e.key === Qt.Key_Home) pages.currentIndex = 0
        else if (e.key === Qt.Key_End) pages.currentIndex = pages.count - 1
        else if (e.key === Qt.Key_I) viewer.details = !viewer.details
        else if (e.key === Qt.Key_F) mark()
        else if (e.key === Qt.Key_Space) { if (page() && page().video) page().toggle(); else viewer.chrome = !viewer.chrome }
        else if (e.key === Qt.Key_Plus || e.key === Qt.Key_Equal) { if (page()) page().zoomBy(1.4) }
        else if (e.key === Qt.Key_Minus) { if (page()) page().zoomBy(1 / 1.4) }
        else if (e.key === Qt.Key_0) { if (page()) page().zoomBy(0.001) }
        else return
        e.accepted = true
    }
    Connections {
        target: Library.assets
        function onDataChanged() { ++viewer.changes }
        function onCountChanged() { if (Library.assets.count === 0) viewer.close(); else ++viewer.changes }
    }

    Rectangle { anchors.fill: parent; color: "#000000" }

    ListView {
        id: pages
        objectName: "viewer"
        anchors.fill: parent
        orientation: ListView.Horizontal
        snapMode: ListView.SnapOneItem
        highlightRangeMode: ListView.StrictlyEnforceRange
        highlightMoveDuration: 180
        boundsBehavior: Flickable.StopAtBounds
        cacheBuffer: Math.max(1, width)
        model: Library.assets
        interactive: !(currentItem && currentItem.zoomed)
        onWidthChanged: positionViewAtIndex(currentIndex, ListView.Beginning)
        Component.onCompleted: { positionViewAtIndex(viewer.startIndex, ListView.Beginning); currentIndex = viewer.startIndex }
        delegate: Item {
            id: page
            width: ListView.view ? ListView.view.width : 0
            height: ListView.view ? ListView.view.height : 0
            readonly property bool here: ListView.isCurrentItem
            readonly property bool video: isVideo
            readonly property bool zoomed: still.zoomed
            readonly property var player: film.item
            function toggle() { if (film.item) film.item.toggle() }
            function zoomBy(f) { if (!video) still.zoomBy(f) }

            App.ZoomPhoto {
                id: still
                anchors.fill: parent
                active: page.here
                view: page.video ? "" : model.view
                moving: mime === "image/gif" ? uri : ""
                onTapped: viewer.chrome = !viewer.chrome
            }
            Loader {
                id: film
                anchors.fill: parent
                active: page.video && page.here
                source: page.video ? (Library.qtMajor >= 6 ? "VideoView6.qml" : "VideoView5.qml") : ""
                onLoaded: item.source = uri
            }
            MouseArea { anchors.fill: parent; enabled: page.video; onClicked: viewer.chrome = !viewer.chrome }
            Column {
                anchors.centerIn: parent
                spacing: 8
                visible: page.video ? film.status === Loader.Error || (film.item !== null && film.item.failed) : still.failed
                App.Words { anchors.horizontalCenter: parent.horizontalCenter; text: model.name; font.weight: Font.Medium }
                App.Words { anchors.horizontalCenter: parent.horizontalCenter; color: App.Theme.dim; text: page.video ? "This video can't be played here." : "This file can't be shown here." }
                App.WordButton {
                    anchors.horizontalCenter: parent.horizontalCenter
                    visible: System.canOpenWith
                    text: "Open with another app"
                    onClicked: System.openWith(model.path)
                }
            }
        }
    }

    // ---- controls ----
    Item {
        anchors.fill: parent
        opacity: viewer.chrome ? 1 : 0
        visible: opacity > 0
        Behavior on opacity { NumberAnimation { duration: App.Theme.quick } }

        Rectangle {
            width: parent.width; height: 96
            gradient: Gradient { GradientStop { position: 0; color: "#B0000000" } GradientStop { position: 1; color: "#00000000" } }
        }
        App.IconButton { id: back; objectName: "closeViewer"; x: 8; y: 12; glyph: "back"; label: "Back"; onClicked: viewer.close() }
        Column {
            anchors.left: back.right; anchors.leftMargin: 6
            anchors.right: parent.right; anchors.rightMargin: App.Theme.margin
            anchors.verticalCenter: back.verticalCenter
            spacing: 1
            App.Words { width: parent.width; text: Library.humanDate(viewer.photo.dateTakenMs || 0); font.weight: Font.Medium }
            App.Words { width: parent.width; text: viewer.photo.name || ""; color: "#C9C5D1"; font.pixelSize: App.Theme.small; elide: Text.ElideMiddle }
        }

        App.IconButton {
            objectName: "prevButton"
            visible: Library.desktop && pages.currentIndex > 0
            anchors.left: parent.left; anchors.leftMargin: 12; anchors.verticalCenter: parent.verticalCenter
            glyph: "back"; label: "Previous"
            onClicked: pages.decrementCurrentIndex()
        }
        App.IconButton {
            objectName: "nextButton"
            visible: Library.desktop && pages.currentIndex < pages.count - 1
            anchors.right: parent.right; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter
            glyph: "next"; label: "Next"
            onClicked: pages.incrementCurrentIndex()
        }

        Rectangle {
            width: parent.width; height: 150; anchors.bottom: parent.bottom
            gradient: Gradient { GradientStop { position: 0; color: "#00000000" } GradientStop { position: 1; color: "#C0000000" } }
        }
        Column {
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 14
            anchors.horizontalCenter: parent.horizontalCenter
            spacing: 6
            // Video: play, a line to drag along, and how far in it is.
            Row {
                id: transport
                readonly property var player: pages.currentItem && pages.currentItem.video ? pages.currentItem.player : null
                visible: player !== null && !player.failed
                anchors.horizontalCenter: parent.horizontalCenter
                spacing: 8
                App.IconButton { objectName: "playButton"; glyph: transport.player && transport.player.playing ? "pause" : "play"; filled: glyph === "play"; label: glyph === "play" ? "Play" : "Pause"; onClicked: transport.player.toggle() }
                Item {
                    width: Math.min(viewer.width - 190, 520); height: App.Theme.touch
                    readonly property real part: transport.player && transport.player.duration > 0 ? transport.player.position / transport.player.duration : 0
                    Rectangle { anchors.verticalCenter: parent.verticalCenter; width: parent.width; height: 3; radius: 2; color: "#55FFFFFF" }
                    Rectangle { anchors.verticalCenter: parent.verticalCenter; width: parent.width * parent.part; height: 3; radius: 2; color: App.Theme.accent }
                    Rectangle { anchors.verticalCenter: parent.verticalCenter; x: parent.width * parent.part - 6; width: 12; height: 12; radius: 6; color: App.Theme.ink }
                    MouseArea {
                        anchors.fill: parent
                        preventStealing: true
                        function go(x) { transport.player.seek(Math.max(0, Math.min(1, x / width)) * transport.player.duration) }
                        onPressed: function (m) { go(m.x) }
                        onPositionChanged: function (m) { go(m.x) }
                    }
                }
                App.Words { anchors.verticalCenter: parent.verticalCenter; width: 56; font.pixelSize: App.Theme.small; text: transport.player ? Library.humanLength(Math.max(1, transport.player.position)) : "" }
            }
            Row {
                anchors.horizontalCenter: parent.horizontalCenter
                spacing: 6
                App.IconButton { objectName: "favouriteButton"; visible: !viewer.inTrash; glyph: "heart"; filled: viewer.photo.favorite === true; tint: filled ? App.Theme.accent : App.Theme.ink; label: filled ? "Remove from Favourites" : "Add to Favourites"; onClicked: viewer.mark() }
                App.IconButton { objectName: "shareButton"; visible: !viewer.inTrash && (System.canShareSheet || !Library.desktop); glyph: "share"; label: "Share"; onClicked: viewer.shareWanted([viewer.path]) }
                App.IconButton { visible: !viewer.inTrash && Library.desktop; glyph: "copy"; label: "Copy"; onClicked: System.copy([viewer.path]) }
                App.IconButton { objectName: "openWithButton"; visible: !viewer.inTrash && System.canOpenWith; glyph: "open"; label: "Open with another app"; onClicked: System.openWith(viewer.path) }
                App.IconButton { glyph: "info"; label: "Details"; tint: viewer.details ? App.Theme.accent : App.Theme.ink; onClicked: viewer.details = !viewer.details }
                App.IconButton { objectName: "archiveButton"; visible: !viewer.inTrash; glyph: "archive"; filled: false; label: viewer.photo.archived ? "Move out of Archived" : "Archive"; onClicked: Library.setArchived(viewer.ids(), !viewer.photo.archived) }
                App.IconButton { objectName: "restoreButton"; visible: viewer.inTrash; glyph: "restore"; label: "Put back"; onClicked: Library.restore(viewer.ids()) }
                App.IconButton { objectName: "trashButton"; visible: !viewer.photo.setAside; glyph: "trash"; label: viewer.inTrash ? "Delete for good" : "Move to Trash"; onClicked: viewer.inTrash ? viewer.deleteWanted(viewer.ids()) : viewer.toTrash() }
            }
        }
    }

    Rectangle {
        id: panel
        objectName: "details"
        visible: viewer.details
        anchors.right: parent.right
        anchors.rightMargin: viewer.width > 700 ? 20 : 0
        anchors.bottom: parent.bottom
        anchors.bottomMargin: viewer.width > 700 ? 90 : 0
        width: viewer.width > 700 ? 340 : viewer.width
        height: facts.height + 48
        radius: 18
        color: App.Theme.raised
        MouseArea { anchors.fill: parent }
        Column {
            id: facts
            x: 22; y: 22
            width: parent.width - 44
            spacing: 14
            App.Words { width: parent.width; text: viewer.photo.name || ""; font.weight: Font.Medium; elide: Text.ElideMiddle }
            App.Words { width: parent.width; text: Library.humanDate(viewer.photo.dateTakenMs || 0); color: App.Theme.dim }
            App.Words {
                width: parent.width
                color: App.Theme.dim
                text: [viewer.photo.pixelWidth > 0 ? viewer.photo.pixelWidth + " × " + viewer.photo.pixelHeight : "",
                       Library.humanSize(viewer.photo.sizeBytes || 0), Library.humanLength(viewer.photo.durationMs || 0)].filter(function (t) { return t.length > 0 }).join("   ")
            }
            App.Words { width: parent.width; visible: !viewer.inTrash; text: viewer.path; color: App.Theme.dim; font.pixelSize: App.Theme.small; wrapMode: Text.WrapAnywhere; maximumLineCount: 4 }
            App.WordButton { x: -12; visible: Library.desktop && !viewer.inTrash; text: "Show in folder"; tint: App.Theme.accent; onClicked: System.showInFolder(viewer.path) }
        }
    }
}
