import QtQuick 2.15
import QtMultimedia 5.15

// Video on Qt 5.15 (Ubuntu Touch). VideoView6.qml is its twin; Viewer.qml loads whichever this build can use.
Item {
    id: view
    property url source
    readonly property bool playing: player.playbackState === MediaPlayer.PlayingState
    readonly property bool failed: player.error !== MediaPlayer.NoError
    readonly property bool showing: player.status === MediaPlayer.Buffered || player.status === MediaPlayer.EndOfMedia || player.position > 0
    readonly property real position: player.position
    readonly property real duration: player.duration
    function toggle() { playing ? player.pause() : player.play() }
    function seek(ms) { player.seek(ms) }
    function stop() { player.stop() }
    MediaPlayer { id: player; source: view.source; autoPlay: true }
    VideoOutput { anchors.fill: parent; source: player; fillMode: VideoOutput.PreserveAspectFit; autoOrientation: true }
}
