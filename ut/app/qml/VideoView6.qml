import QtQuick
import QtMultimedia

// Video on Qt 6 (the desktop builds). VideoView5.qml is its twin.
Item {
    id: view
    property url source
    readonly property bool playing: player.playbackState === MediaPlayer.PlayingState
    readonly property bool failed: player.error !== MediaPlayer.NoError
    readonly property bool showing: player.position > 0
    readonly property real position: player.position
    readonly property real duration: player.duration
    function toggle() { playing ? player.pause() : player.play() }
    function seek(ms) { player.position = ms }
    function stop() { player.stop() }
    MediaPlayer { id: player; source: view.source; audioOutput: AudioOutput {} videoOutput: output }
    VideoOutput { id: output; anchors.fill: parent; fillMode: VideoOutput.PreserveAspectFit }
    Component.onCompleted: player.play()
}
