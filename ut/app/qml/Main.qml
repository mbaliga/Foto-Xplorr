import QtQuick 2.15
import QtQuick.Controls 2.15
import "." as App

ApplicationWindow {
    id: win
    objectName: "window"
    visible: true
    width: Library.desktop ? 1180 : 420     // the phone shell is sized by the compositor; this is the desktop default
    height: Library.desktop ? 780 : 760
    minimumWidth: Library.desktop ? 380 : 0
    minimumHeight: Library.desktop ? 480 : 0
    title: "Fotoz"
    color: App.Theme.ground
    palette.window: App.Theme.ground
    palette.windowText: App.Theme.ink
    palette.toolTipBase: App.Theme.raised
    palette.toolTipText: App.Theme.ink

    readonly property bool wide: width >= 760
    readonly property bool empty: Library.sources.length === 0 && Library.assets.count === 0 && !Library.syncing
    readonly property bool inTrash: Library.album === "TRASH"
    readonly property bool selecting: Library.selectionCount > 0
    // The Trash of a folder Fotoz may not change (the phone's sandbox, a read-only drive): hidden, not moved.
    readonly property bool setAside: inTrash && Library.assets.count > 0 && Library.assets.get(0).setAside === true

    function openViewer(row) { viewer.at = row; viewer.active = true }
    function closeViewer() {
        var row = viewer.item ? viewer.item.row : -1
        viewer.active = false
        if (row >= 0) { grid.current = row; grid.show(row) }
        grid.forceActiveFocus()
    }
    function chooseFolder() { if (picker.status === Loader.Ready) picker.item.open(); else toast.say("Folders can't be chosen here.") }
    function confirmDelete(ids) {
        confirm.ask(ids.length === 1 ? "Delete this for good? It can't be brought back." : "Delete these " + ids.length + " for good? They can't be brought back.",
                    "Delete", function () { Library.deleteForGood(ids) })
    }
    function send(paths) {
        if (Library.desktop) { if (!System.share(paths)) System.copy(paths) }
        else { share.paths = paths; share.active = true }
    }
    function focusSearch() { search.open = true; field.forceActiveFocus(); field.selectAll() }

    Connections {
        target: Library
        function onTrashed(count) { toast.say(count === 1 ? "Moved to Trash" : count + " moved to Trash", true) }
        function onMessageChanged() { if (Library.message.length) toast.say(Library.message) }
        function onViewChanged() { if (!Library.query.length && field.text.length) { field.clear(); search.open = false } grid.current = -1 }
    }

    Shortcut { sequences: [StandardKey.Find]; enabled: !viewer.active; onActivated: win.focusSearch() }
    Shortcut { sequence: "Ctrl+R"; enabled: Library.ready && !Library.syncing; onActivated: Library.rescanAll() }
    Shortcut { sequence: "Ctrl+O"; enabled: Library.desktop && Library.ready; onActivated: win.chooseFolder() }
    Shortcut { sequences: [StandardKey.SelectAll]; enabled: !viewer.active && !field.activeFocus; onActivated: Library.selectAll() }
    Shortcut { sequences: [StandardKey.Undo]; enabled: Library.canUndoTrash && !field.activeFocus; onActivated: Library.undoTrash() }
    Shortcut { sequences: [StandardKey.Quit]; onActivated: Qt.quit() }

    Item {
        id: home
        anchors.fill: parent
        enabled: !viewer.active && !settings.active && !confirm.visible
        visible: !viewer.active || viewer.status !== Loader.Ready

        App.WordRail {
            id: rail
            objectName: "rail"
            visible: win.wide && !win.empty
            width: visible ? 216 : 0
            height: parent.height
            onSettingsWanted: settings.active = true
        }

        Item {
            id: main
            anchors.left: rail.right
            anchors.right: parent.right
            height: parent.height
            visible: !win.empty

            // ---- the one line above the photos: where you are and search, or what to do with the ones picked ----
            Item {
                id: bar
                width: parent.width
                height: 68
                App.IconButton {
                    id: menu
                    objectName: "menuButton"
                    visible: !win.wide && !win.selecting
                    anchors.left: parent.left; anchors.leftMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    glyph: "menu"; label: "Where to go"
                    onClicked: room.open()
                }
                App.Words {
                    objectName: "pageTitle"
                    visible: !win.wide && !win.selecting && !search.open
                    anchors.left: menu.right; anchors.leftMargin: 4
                    anchors.right: search.left
                    anchors.verticalCenter: parent.verticalCenter
                    text: Library.assets.title
                    font.pixelSize: App.Theme.title
                    font.weight: Font.Medium
                }
                Item {
                    id: search
                    property bool open: win.wide
                    visible: !win.selecting
                    anchors.right: parent.right; anchors.rightMargin: win.wide ? 16 : 8
                    anchors.left: win.wide || !open ? undefined : menu.right
                    width: win.wide ? Math.min(340, bar.width - 40) : App.Theme.touch
                    height: parent.height
                    Connections { target: win; function onWideChanged() { search.open = win.wide || field.text.length > 0 } }
                    App.IconButton {
                        id: lens
                        objectName: "searchButton"
                        anchors.right: search.open ? undefined : parent.right
                        anchors.left: search.open ? parent.left : undefined
                        anchors.verticalCenter: parent.verticalCenter
                        glyph: "search"; label: "Search"
                        onClicked: win.focusSearch()
                    }
                    TextField {
                        id: field
                        objectName: "searchField"
                        visible: search.open
                        anchors.left: lens.right
                        anchors.right: clear.left
                        anchors.verticalCenter: parent.verticalCenter
                        placeholderText: "Name, folder or August 2024"
                        placeholderTextColor: "#7F7B88"
                        color: App.Theme.ink
                        selectionColor: App.Theme.accent
                        selectedTextColor: App.Theme.ground
                        font.family: App.Theme.face
                        font.pixelSize: App.Theme.word
                        inputMethodHints: Qt.ImhNoPredictiveText | Qt.ImhNoAutoUppercase
                        background: Item { Rectangle { anchors.bottom: parent.bottom; width: parent.width; height: 1; color: App.Theme.accent; visible: field.activeFocus } }
                        onTextEdited: debounce.restart()
                        onAccepted: { debounce.stop(); Library.search(text); grid.forceActiveFocus() }
                        Keys.onEscapePressed: win.endSearch()
                        Keys.onDownPressed: grid.forceActiveFocus()
                        Timer { id: debounce; interval: 220; onTriggered: Library.search(field.text) }
                    }
                    App.IconButton {
                        id: clear
                        objectName: "clearSearch"
                        visible: search.open && (field.text.length > 0 || !win.wide)
                        width: visible ? App.Theme.touch : 0
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        glyph: "close"; label: "Clear search"
                        onClicked: win.endSearch()
                    }
                }

                Row {
                    visible: win.selecting
                    anchors.left: parent.left; anchors.leftMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    App.IconButton { objectName: "clearSelection"; glyph: "close"; label: "Clear selection"; onClicked: Library.clearSelection() }
                    App.Words { objectName: "selectionCount"; anchors.verticalCenter: parent.verticalCenter; leftPadding: 6; text: Library.selectionCount.toLocaleString(Qt.locale(), "f", 0); font.pixelSize: App.Theme.title; font.weight: Font.Medium }
                }
                Row {
                    visible: win.selecting
                    anchors.right: parent.right; anchors.rightMargin: 10
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 2
                    App.IconButton { objectName: "favouriteSelected"; visible: !win.inTrash; glyph: "heart"; label: "Add to Favourites"; onClicked: { Library.setFavorite(Library.selectedIds(), true); Library.clearSelection() } }
                    App.IconButton { visible: !win.inTrash && (System.canShareSheet || !Library.desktop); glyph: "share"; label: "Share"; onClicked: win.send(Library.selectedPaths()) }
                    App.IconButton { visible: !win.inTrash && Library.desktop; glyph: "copy"; label: "Copy"; onClicked: { if (System.copy(Library.selectedPaths())) toast.say("Copied") } }
                    App.IconButton { objectName: "archiveSelected"; visible: !win.inTrash; glyph: "archive"; label: Library.album === "ARCHIVED" ? "Move out of Archived" : "Archive"; onClicked: Library.setArchived(Library.selectedIds(), Library.album !== "ARCHIVED") }
                    App.IconButton { objectName: "restoreSelected"; visible: win.inTrash; glyph: "restore"; label: "Put back"; onClicked: Library.restore(Library.selectedIds()) }
                    App.IconButton { objectName: "trashSelected"; visible: !win.setAside; glyph: "trash"; label: win.inTrash ? "Delete for good" : "Move to Trash"; onClicked: win.inTrash ? win.confirmDelete(Library.selectedIds()) : Library.trash(Library.selectedIds()) }
                }
                App.WordButton {
                    objectName: "emptyTrash"
                    visible: win.inTrash && !win.selecting && Library.assets.count > 0 && !win.setAside
                    anchors.verticalCenter: parent.verticalCenter
                    x: win.wide ? -8 : bar.width - width - 56
                    text: "Empty"
                    tint: App.Theme.danger
                    onClicked: confirm.ask("Delete everything in the Trash for good? It can't be brought back.", "Delete all", function () { Library.emptyTrash() })
                }
                App.Words {
                    visible: win.setAside && !win.selecting
                    anchors.left: parent.left; anchors.leftMargin: win.wide ? 2 : App.Theme.margin
                    anchors.bottom: parent.bottom; anchors.bottomMargin: win.wide ? 24 : -6
                    text: "Hidden from the library. The files stay in their folder."
                    color: App.Theme.dim
                    font.pixelSize: App.Theme.small
                }
                // Reading the folders: a short light that runs along the bottom of the line.
                Rectangle {
                    visible: Library.syncing
                    anchors.bottom: parent.bottom
                    width: 90; height: 2; radius: 1
                    color: App.Theme.accent
                    SequentialAnimation on x {
                        running: Library.syncing
                        loops: Animation.Infinite
                        NumberAnimation { from: 0; to: Math.max(0, bar.width - 90); duration: 1500; easing.type: Easing.InOutSine }
                        NumberAnimation { from: Math.max(0, bar.width - 90); to: 0; duration: 1500; easing.type: Easing.InOutSine }
                    }
                }
            }

            App.Timeline {
                id: grid
                objectName: "timeline"
                anchors.top: bar.bottom
                anchors.bottom: parent.bottom
                width: parent.width
                focus: true
                videoFrames: frames
                onOpened: function (row) { win.openViewer(row) }
                onFrameWanted: function (photo) { frames.want(photo) }
                Keys.onEscapePressed: { if (win.selecting) Library.clearSelection(); else if (Library.query.length) win.endSearch() }
                Keys.onDeletePressed: {
                    var ids = win.selecting ? Library.selectedIds() : current >= 0 ? [Library.assets.get(current).assetId] : []
                    if (!ids.length || win.setAside) return
                    if (win.inTrash) win.confirmDelete(ids); else Library.trash(ids)
                }
            }
            App.Words {
                objectName: "nothingHere"
                anchors.centerIn: grid
                visible: Library.assets.count === 0 && !Library.syncing
                color: App.Theme.dim
                font.pixelSize: App.Theme.word
                text: Library.assets.error.length ? Library.assets.error : Library.query.length ? "Nothing matches"
                    : ({ FAVORITES: "No favourites yet", TRASH: "The Trash is empty", ARCHIVED: "Nothing archived", VIDEOS: "No videos", SCREENSHOTS: "No screenshots" })[Library.album] || "No photos"
            }
        }

        App.Welcome {
            objectName: "welcome"
            anchors.fill: parent
            visible: win.empty && Library.ready
            onChooseWanted: win.chooseFolder()
        }
        App.Words {
            objectName: "coreError"
            anchors.centerIn: parent
            width: Math.min(parent.width - 60, 560)
            visible: !Library.ready
            text: Library.coreError.length ? Library.coreError : "The library is not open."
            wrapMode: Text.Wrap
            elide: Text.ElideNone
            horizontalAlignment: Text.AlignHCenter
        }
    }
    function endSearch() { debounce.stop(); field.clear(); search.open = win.wide; Library.search(""); grid.forceActiveFocus() }

    // The left room on a narrow window.
    Drawer {
        id: room
        objectName: "room"
        width: Math.min(win.width * 0.8, 300)
        height: win.height
        edge: Qt.LeftEdge
        interactive: !win.wide && !viewer.active && !settings.active && !win.empty
        background: Rectangle { color: App.Theme.ground }
        App.WordRail {
            anchors.fill: parent
            onChosen: room.close()
            onSettingsWanted: { room.close(); settings.active = true }
        }
    }

    Loader {
        id: viewer
        property int at: 0
        anchors.fill: parent
        active: false
        sourceComponent: App.Viewer {
            startIndex: viewer.at
            onClosed: win.closeViewer()
            onDeleteWanted: function (ids) { win.confirmDelete(ids) }
            onShareWanted: function (paths) { win.send(paths) }
        }
    }
    Loader {
        id: settings
        anchors.fill: parent
        active: false
        sourceComponent: App.SettingsSheet {
            focus: true
            Component.onCompleted: forceActiveFocus()
            Keys.onEscapePressed: closed()
            onClosed: { settings.active = false; grid.forceActiveFocus() }
            onChooseWanted: win.chooseFolder()
        }
    }
    Loader {
        id: share
        property var paths: []
        anchors.fill: parent
        active: false
        source: active ? "ContentShare.qml" : ""
        onLoaded: { item.paths = paths; item.finished.connect(function () { share.active = false }) }
        onStatusChanged: if (status === Loader.Error) { active = false; toast.say("Sharing isn't available here") }
    }
    App.VideoFrames { id: frames }
    App.Toast {
        id: toast
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: viewer.active ? 130 : 24
        onUndone: Library.undoTrash()
    }
    App.Confirm {
        id: confirm
        anchors.fill: parent
        onVisibleChanged: if (!visible) (viewer.active && viewer.item ? viewer.item : grid).forceActiveFocus()
    }
    // Desktop only. Qt 5.15: Qt.labs.platform (FolderPicker.qml). Qt 6: Qt Quick Dialogs (FolderPicker6.qml).
    Loader {
        id: picker
        objectName: "pickerLoader"
        active: Library.desktop
        source: Library.qtMajor >= 6 ? "FolderPicker6.qml" : "FolderPicker.qml"
        onLoaded: item.chosen.connect(function (p) { Library.addFolder(p) })
    }
    Component.onCompleted: grid.forceActiveFocus()
}
