import XCTest

/// A walk through the real app over a real (simulator) photo library: open, turn the page, trash, undo, quit, come back,
/// put back, archive, favourite, search. ios.yml adds the pictures and grants access before it runs this.
final class WalkTests: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launch()
        let ask = app.buttons["Choose what Fotoz can see"]
        if ask.waitForExistence(timeout: 5) {     // access wasn't granted beforehand: say yes to iOS's own question
            ask.tap()
            let system = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow Full Access"]
            if system.waitForExistence(timeout: 10) { system.tap() }
        }
    }

    private var tiles: XCUIElementQuery { app.buttons.matching(identifier: "photo") }
    private func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = name; a.lifetime = .keepAlways
        add(a)
    }
    private func button(_ label: String) -> XCUIElement { app.buttons[label].firstMatch }
    private func press(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        let b = button(label)
        XCTAssertTrue(b.waitForExistence(timeout: 10), "no \(label)", file: file, line: line)
        b.tap()
    }
    private func go(_ place: String, titled: String? = nil) {
        if button("Where to go").exists {
            button("Where to go").tap()
            XCTAssertTrue(button(place).waitForExistence(timeout: 5))
            XCTAssertEqual(button(place).frame.minX, 0, accuracy: 1, "the places come out of the left edge")
        }
        press(place)
        XCTAssertTrue(app.staticTexts[titled ?? place].waitForExistence(timeout: 5))
        sleep(1)
    }
    /// The tiles' own spoken names, which carry the date, tell one photo from another.
    private func labels() -> [String] { tiles.allElementsBoundByIndex.map(\.label) }

    func testTheWholeWalk() throws {
        XCTAssertTrue(tiles.firstMatch.waitForExistence(timeout: 60), "the library never appeared")
        sleep(2)
        shot("1-photos")
        let first = tiles.element(boundBy: 0).label

        // Open the first, turn the page, clear the screen and bring it back.
        tiles.element(boundBy: 0).tap()
        XCTAssertTrue(button("Move to Trash").waitForExistence(timeout: 10))
        sleep(1)
        shot("2-photo")
        app.swipeLeft()
        sleep(1)
        press("Details"); sleep(1); shot("3-details")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.15)).tap()     // beside the sheet closes it
        sleep(1)
        app.swipeRight()
        sleep(1)

        // Into the Trash, and back with Undo.
        press("Move to Trash")
        press("Undo")
        press("Back")
        shot("3-back")
        XCTAssertTrue(tiles.firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(labels().contains(first), "Undo didn't bring it back")

        // Into the Trash from the grid, then quit: it must still be there next time.
        let before = tiles.count
        tiles.element(boundBy: 0).press(forDuration: 0.8)
        shot("4-picked")
        press("Move to Trash")
        sleep(1)
        XCTAssertFalse(labels().contains(first))
        app.terminate()
        app.launch()
        XCTAssertTrue(tiles.firstMatch.waitForExistence(timeout: 60))
        sleep(1)
        XCTAssertFalse(labels().contains(first), "the Trash was forgotten between runs")
        if button("Where to go").exists { button("Where to go").tap(); sleep(1); shot("5-places"); press("Trash") } else { press("Trash") }
        XCTAssertTrue(tiles.firstMatch.waitForExistence(timeout: 5))
        XCTAssertEqual(labels(), [first])
        shot("6-trash")

        // Put it back.
        tiles.element(boundBy: 0).press(forDuration: 0.8)
        press("Put back")
        XCTAssertTrue(app.staticTexts["The Trash is empty"].waitForExistence(timeout: 5))
        go("Photos")
        XCTAssertTrue(labels().contains(first))
        XCTAssertEqual(tiles.count, before)

        // Archive hides it from Photos and shows it in Archived.
        tiles.element(boundBy: 0).press(forDuration: 0.8)
        press("Archive")
        sleep(1)
        XCTAssertFalse(labels().contains(first))
        go("Archived")
        XCTAssertEqual(labels(), [first])
        tiles.element(boundBy: 0).press(forDuration: 0.8)
        press("Move out of Archived")
        XCTAssertTrue(app.staticTexts["Nothing archived"].waitForExistence(timeout: 5))

        // A favourite, kept by Photos itself.
        go("Photos")
        tiles.element(boundBy: 0).press(forDuration: 0.8)
        press("Add to Favourites")
        sleep(2)
        go("Favourites")
        XCTAssertEqual(tiles.count, 1)
        XCTAssertTrue(tiles.firstMatch.label.hasSuffix("favourite"))

        // Search.
        go("Photos")
        press("Search")
        app.textFields.firstMatch.typeText("zzzz")
        XCTAssertTrue(app.staticTexts["Nothing matches"].waitForExistence(timeout: 10))
        press("Clear search")
        XCTAssertTrue(tiles.firstMatch.waitForExistence(timeout: 10))
        go("Videos")
        let video = app.buttons.matching(identifier: "video").firstMatch
        XCTAssertTrue(video.waitForExistence(timeout: 5))
        video.tap()
        press("Play"); sleep(2); shot("7-video")
        press("Back")
    }
}
