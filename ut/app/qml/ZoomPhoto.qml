import QtQuick 2.15
import QtQuick.Window 2.15
import "." as App

// One picture, fitted to the window: pinch, wheel or double-tap to go closer, drag to look around.
Item {
    id: photo
    property string view: ""          // image://photo/view/...
    property string moving: ""        // a file address, for animated pictures
    property bool active: false       // on screen, not just ready beside it
    readonly property bool zoomed: flick.zoom > 1.01
    readonly property bool failed: picture.status === Image.Error
    readonly property int fit: Math.ceil(Math.max(Screen.width, Screen.height, 1024) * Screen.devicePixelRatio)
    signal tapped()

    function reset() { flick.zoom = 1; flick.contentX = 0; flick.contentY = 0 }
    // Closer or further about a point of the window, which stays under the finger or pointer.
    function zoomTo(z, x, y) {
        z = Math.max(1, Math.min(12, z))
        var px = (flick.contentX + x) / flick.contentWidth, py = (flick.contentY + y) / flick.contentHeight
        flick.zoom = z
        flick.contentX = Math.max(0, Math.min(flick.contentWidth - flick.width, px * flick.contentWidth - x))
        flick.contentY = Math.max(0, Math.min(flick.contentHeight - flick.height, py * flick.contentHeight - y))
    }
    function zoomBy(factor) { zoomTo(flick.zoom * factor, width / 2, height / 2) }
    onActiveChanged: if (!active) reset()

    Flickable {
        id: flick
        anchors.fill: parent
        property real zoom: 1
        contentWidth: width * zoom
        contentHeight: height * zoom
        interactive: zoom > 1.01
        boundsBehavior: Flickable.StopAtBounds
        clip: true
        Item {
            width: flick.contentWidth
            height: flick.contentHeight
            Image {
                id: picture
                anchors.fill: parent
                source: photo.view
                sourceSize.width: photo.fit
                sourceSize.height: photo.fit
                fillMode: Image.PreserveAspectFit
                asynchronous: true
                cache: false
                smooth: true
                mipmap: true
            }
            // Close up, the picture is read again at its own size.
            Loader {
                anchors.fill: parent
                active: photo.active && flick.zoom > 1.4 && !photo.moving.length
                sourceComponent: Image {
                    source: photo.view
                    sourceSize.width: 9000
                    sourceSize.height: 9000
                    fillMode: Image.PreserveAspectFit
                    asynchronous: true
                    cache: false
                    opacity: status === Image.Ready ? 1 : 0
                }
            }
            Loader {
                anchors.fill: parent
                active: photo.active && photo.moving.length > 0
                sourceComponent: AnimatedImage {
                    source: photo.moving
                    fillMode: Image.PreserveAspectFit
                    asynchronous: true
                    cache: false
                    playing: true
                }
            }
        }
        PinchArea {
            width: Math.max(flick.contentWidth, flick.width)
            height: Math.max(flick.contentHeight, flick.height)
            property real from: 1
            onPinchStarted: from = flick.zoom
            onPinchUpdated: function (p) { photo.zoomTo(from * p.scale, p.center.x - flick.contentX, p.center.y - flick.contentY) }
            MouseArea {
                anchors.fill: parent
                property bool twice: false
                onClicked: { twice = false; single.restart() }
                onDoubleClicked: function (m) {
                    twice = true
                    single.stop()
                    if (photo.zoomed) photo.reset(); else photo.zoomTo(2.5, m.x - flick.contentX, m.y - flick.contentY)
                }
                onWheel: function (w) { photo.zoomTo(flick.zoom * (w.angleDelta.y > 0 ? 1.2 : 1 / 1.2), w.x - flick.contentX, w.y - flick.contentY) }
                Timer { id: single; interval: 230; onTriggered: if (!parent.twice) photo.tapped() }
            }
        }
    }
}
