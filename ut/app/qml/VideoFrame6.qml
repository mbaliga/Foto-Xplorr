import QtQuick
import QtMultimedia

// VideoFrame5.qml's twin for Qt 6.
Item {
    id: grab
    property url source
    signal got(var image)
    signal gaveUp()
    MediaPlayer {
        id: player
        source: grab.source
        videoOutput: output
        onPositionChanged: function (at) { if (at > 250 && !timer.running) timer.start() }
        onErrorOccurred: grab.gaveUp()
        onMediaStatusChanged: if (mediaStatus === MediaPlayer.EndOfMedia || mediaStatus === MediaPlayer.InvalidMedia) timer.start()
    }
    VideoOutput { id: output; anchors.fill: parent; fillMode: VideoOutput.PreserveAspectCrop }
    Component.onCompleted: player.play()
    Timer {
        id: timer
        interval: 120
        onTriggered: { player.pause(); if (!output.grabToImage(function (r) { grab.got(r.image) })) grab.gaveUp() }
    }
}
