import QtQuick 2.15

// Gives videos a picture in the grid, one at a time, the first time each is seen. It is kept on disk like any tile, so
// this runs once per video. Without Qt's multimedia module, or for a video it can't play, the tile keeps its length.
Item {
    id: frames
    signal ready(string address)
    property var waiting: []
    property var tried: ({})
    property var now: null
    width: 320
    height: 320
    x: -10000

    function want(photo) {
        if (tried[photo.tile] || waiting.length > 200 || !System.isHere(photo.path)) return
        tried[photo.tile] = true
        waiting.push(photo)
        next()
    }
    function next() {
        if (now || waiting.length === 0) return
        now = waiting.pop()        // the latest asked for is the one on screen
        patience.restart()
        worker.setSource(Library.qtMajor >= 6 ? "VideoFrame6.qml" : "VideoFrame5.qml", { source: fileUrl(now.path) })
        if (worker.status === Loader.Error) { waiting = []; done() }
    }
    function fileUrl(path) { return (path.charAt(0) === "/" ? "file://" : "file:///") + path.split("/").map(encodeURIComponent).join("/").replace(/^([A-Za-z])%3A/, "$1:") }
    function done() {
        patience.stop()
        worker.setSource("")
        now = null
        Qt.callLater(next)
    }
    Loader { id: worker; anchors.fill: parent }
    Connections {
        target: worker.item
        ignoreUnknownSignals: true
        function onGot(image) {
            var address = frames.now ? frames.now.tile : ""
            if (address && Library.keepVideoTile(address, image)) frames.ready(address)
            frames.done()
        }
        function onGaveUp() { frames.done() }
    }
    Timer { id: patience; interval: 6000; onTriggered: frames.done() }
}
