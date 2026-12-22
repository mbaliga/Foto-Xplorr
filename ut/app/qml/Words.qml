import QtQuick 2.15
import "." as App

// All text goes through here, so the face and colour are set in one place.
Text {
    color: App.Theme.ink
    font.family: App.Theme.face
    font.pixelSize: App.Theme.body
    renderType: Text.QtRendering
    elide: Text.ElideRight
}
