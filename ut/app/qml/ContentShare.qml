import QtQuick 2.15
import Lomiri.Components 1.3
import Lomiri.Content 1.3

// Ubuntu Touch's own "share with" list (Content Hub): the only way one app hands a file to another there. Loaded only
// on the phone, and only when something is shared; anywhere these modules don't exist the Loader says so instead.
Rectangle {
    id: share
    property var paths: []
    property bool videos: false
    signal finished()
    color: theme.palette.normal.background
    Component { id: item; ContentItem {} }
    ContentPeerPicker {
        anchors.fill: parent
        contentType: share.videos ? ContentType.Videos : ContentType.Pictures
        handler: ContentHandler.Share
        showTitle: true
        onPeerSelected: {
            var transfer = peer.request()
            if (transfer && transfer.state === ContentTransfer.InProgress) {
                transfer.items = share.paths.map(function (p) { return item.createObject(share, { "url": "file://" + p.split("/").map(encodeURIComponent).join("/") }) })
                transfer.state = ContentTransfer.Charged
            }
            share.finished()
        }
        onCancelPressed: share.finished()
    }
}
