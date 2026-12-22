import QtQuick 2.15
import QtMultimedia 5.15

// Plays the first moment of a video, silently and out of sight, until there is a frame to keep as its tile.
Item {
    id: grab
    property url source
    signal got(var image)
    signal gaveUp()
    MediaPlayer {
        id: player
        source: grab.source
        muted: true
        autoPlay: true
        onPositionChanged: if (position > 250 && !timer.running) timer.start()
        onError: grab.gaveUp()
        onStatusChanged: if (status === MediaPlayer.EndOfMedia || status === MediaPlayer.InvalidMedia) timer.start()
    }
    VideoOutput { id: output; anchors.fill: parent; source: player; fillMode: VideoOutput.PreserveAspectCrop; autoOrientation: true }
    Timer {
        id: timer
        interval: 120
        onTriggered: { player.pause(); if (!output.grabToImage(function (r) { grab.got(r.image) })) grab.gaveUp() }
    }
}
