import XCTest

/// The same app on an iPad: upright and on its side, with a keyboard and a pointer, and in a narrow window. ios.yml runs this
/// on an iPad simulator with the same pictures in it; on an iPhone it has nothing to say.
final class PadTests: XCTestCase {
    private var app: XCUIApplication!
    private struct NothingThere: Error {}

    override func setUpWithError() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "for an iPad")
        continueAfterFailure = true
        XCUIDevice.shared.orientation = .portrait
        app = XCUIApplication()
        app.launch()
        let ask = app.buttons["Choose what Fotoz can see"]
        if ask.waitForExistence(timeout: 8) {     // access wasn't granted beforehand: say yes to iPadOS's own question
            ask.tap()
            let yes = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow Full Access"]
            if yes.waitForExistence(timeout: 20) { yes.tap() }
        }
        guard tiles.firstMatch.waitForExistence(timeout: 120) else { shot("pad-00-nothing"); throw NothingThere() }
        print("fotoz pad: window", app.windows.firstMatch.frame, "pointer", XCUIDevice.shared.supportsPointerInteraction)
    }

    private var tiles: XCUIElementQuery { app.buttons.matching(identifier: "photo") }
    private var width: CGFloat { app.windows.firstMatch.frame.width }
    private func button(_ label: String) -> XCUIElement { app.buttons[label].firstMatch }
    private func shot(_ name: String) {
        Thread.sleep(forTimeInterval: 1.2)
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = name; a.lifetime = .keepAlways
        add(a)
    }
    /// Esc, or ⌘. which iPadOS counts as the same for keyboards without one: the simulator doesn't pass every Esc on.
    /// When neither is heard, the walk goes on by the button.
    private func esc(_ what: String, until done: () -> Bool, otherwise label: String) {
        for (name, key) in [("Esc", { self.app.typeKey(.escape, modifierFlags: []) }), ("⌘.", { self.app.typeKey(".", modifierFlags: .command) })] where !done() {
            key()
            for _ in 0..<6 where !done() { Thread.sleep(forTimeInterval: 0.5) }
            print("fotoz pad:", what, name, done())
        }
        XCTAssertTrue(done(), what)
        if !done(), button(label).exists { button(label).tap() }
        Thread.sleep(forTimeInterval: 1.5)
    }
    private func turn(_ way: UIDeviceOrientation) {
        XCUIDevice.shared.orientation = way
        Thread.sleep(forTimeInterval: 1.5)
    }
    /// The photo in the middle of the screen, by its spoken name.
    private func page() -> String {
        app.images.matching(identifier: "page").allElementsBoundByIndex.first { abs($0.frame.midX - app.frame.midX) < 20 }?.label ?? ""
    }
    /// Photos reach across the whole width, none of them blown up, with the places beside them.
    private func checkWide(_ how: String) {
        XCTAssertFalse(button("Where to go").exists, "\(how): the places are beside the photos")
        XCTAssertTrue(button("Videos").exists, how)
        let frames = tiles.allElementsBoundByIndex.prefix(12).map(\.frame)
        XCTAssertGreaterThan(frames.map(\.maxX).max() ?? 0, width - 60, "\(how): photos reach the right edge")
        XCTAssertLessThan(frames.map(\.width).max() ?? 999, 240, how)
    }

    func testAWideScreen() {
        fill()
        checkWide("upright")
        shot("pad-01-upright")
        turn(.landscapeLeft)
        checkWide("on its side")
        shot("pad-02-side")
        if XCUIDevice.shared.supportsPointerInteraction { tiles.element(boundBy: 2).hover(); shot("pad-03-pointer") }

        // One photo. What it says about itself, and the share sheet, hang from their buttons.
        tiles.element(boundBy: 0).tap()
        XCTAssertTrue(button("Details").waitForExistence(timeout: 10))
        shot("pad-04-photo-side")
        button("Details").tap()
        let shape = app.staticTexts.matching(NSPredicate(format: "label CONTAINS '×'")).firstMatch
        XCTAssertTrue(shape.waitForExistence(timeout: 10))
        XCTAssertGreaterThan(shape.frame.minX, width / 2, "details are by their button, not in the middle")
        shot("pad-05-details")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.8)).tap()
        Thread.sleep(forTimeInterval: 1)
        XCTAssertFalse(shape.exists)
        button("Share").tap()
        let sheet = app.descendants(matching: .any).matching(NSPredicate(format: "identifier == 'ActivityListView' OR label == 'Copy' OR label BEGINSWITH 'Save'")).firstMatch
        XCTAssertTrue(sheet.waitForExistence(timeout: 20))
        XCTAssertGreaterThan(sheet.frame.midX, width / 2, "the share sheet is by its button")
        shot("pad-06-share")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.8)).tap()
        Thread.sleep(forTimeInterval: 1)
        turn(.portrait)
        shot("pad-07-photo-upright")

        // A keyboard: the next one, a favourite and back, details, and out.
        let one = page()
        XCTAssertFalse(one.isEmpty)
        app.typeKey(.rightArrow, modifierFlags: [])
        Thread.sleep(forTimeInterval: 1)
        XCTAssertNotEqual(page(), one, "the right arrow turns the page")
        app.typeKey(.leftArrow, modifierFlags: [])
        Thread.sleep(forTimeInterval: 1)
        XCTAssertEqual(page(), one)
        app.typeKey("f", modifierFlags: [])
        XCTAssertTrue(button("Remove from Favourites").waitForExistence(timeout: 5), "F marks a favourite")
        Thread.sleep(forTimeInterval: 1.5)      // Photos has taken it in
        app.typeKey("f", modifierFlags: [])
        XCTAssertTrue(button("Add to Favourites").waitForExistence(timeout: 5))
        app.typeKey("i", modifierFlags: [])
        XCTAssertTrue(shape.waitForExistence(timeout: 5), "I shows the details")
        shot("pad-08-details-upright")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.8)).tap()
        Thread.sleep(forTimeInterval: 1)
        esc("Esc leaves the photo", until: { !button("Details").exists }, otherwise: "Back")

        // And in the grid.
        app.typeKey("f", modifierFlags: .command)
        XCTAssertTrue(app.textFields["searchField"].waitForExistence(timeout: 5), "⌘F searches")
        let ready = expectation(for: NSPredicate(format: "hasKeyboardFocus == true"), evaluatedWith: app.textFields["searchField"])
        wait(for: [ready], timeout: 10)
        app.typeText("not type:video")
        XCTAssertTrue(app.staticTexts["not type: video"].waitForExistence(timeout: 5), "what the search understood")
        shot("pad-09-search")
        esc("Esc ends the search", until: { app.staticTexts["title"].exists }, otherwise: "Clear search")
        app.typeKey("a", modifierFlags: .command)
        XCTAssertTrue(button("Clear selection").waitForExistence(timeout: 5), "⌘A picks them all")
        shot("pad-10-picked")
        button("Share").tap()
        XCTAssertTrue(sheet.waitForExistence(timeout: 60))
        shot("pad-11-share-many")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.8)).tap()
        Thread.sleep(forTimeInterval: 1)
        app.typeKey(",", modifierFlags: .command)
        XCTAssertTrue(app.staticTexts["Fotoz"].waitForExistence(timeout: 5), "⌘, opens the settings")
        shot("pad-12-settings")
        esc("Esc closes the settings", until: { !app.staticTexts["Fotoz"].exists }, otherwise: "Close")
    }

    func testThenANarrowWindow() {
        pull(to: CGSize(width: 390, height: 900))
        shot("pad-22-narrow")
        XCTAssertLessThan(width, 600)
        XCTAssertTrue(button("Where to go").exists, "in a narrow window the places are behind the photos")
        button("Where to go").tap()
        shot("pad-23-narrow-places")
        button("Photos").tap()
        Thread.sleep(forTimeInterval: 1)
        tiles.element(boundBy: 0).tap()
        XCTAssertTrue(button("Details").waitForExistence(timeout: 10))
        button("Details").tap()
        shot("pad-24-narrow-details")
    }

    /// Takes the window by its lower right corner, as a finger does.
    private func pull(to size: CGSize) {
        let w = app.windows.firstMatch
        let start = w.coordinate(withNormalizedOffset: .zero)
        let corner = w.coordinate(withNormalizedOffset: CGVector(dx: 1, dy: 1)).withOffset(CGVector(dx: -8, dy: -8))
        corner.press(forDuration: 0.2, thenDragTo: start.withOffset(CGVector(dx: size.width, dy: size.height)), withVelocity: .slow, thenHoldForDuration: 0.3)
        Thread.sleep(forTimeInterval: 2)
        print("fotoz pad: window now", app.windows.firstMatch.frame, "app", app.frame)
    }

    /// iPadOS may open an app in a window. Makes it fill the screen, one way or another.
    private func fill() {
        let screen = XCUIApplication(bundleIdentifier: "com.apple.springboard").frame.width
        for way in ["double tap", "keys", "Settings"] where app.windows.firstMatch.frame.width < screen - 1 {
            switch way {
            case "double tap": app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0)).withOffset(CGVector(dx: 0, dy: 14)).doubleTap()
            case "keys": app.typeKey("f", modifierFlags: .function)
            default:
                let settings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
                settings.launch()
                let row = settings.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Multitasking'")).firstMatch
                if row.waitForExistence(timeout: 20) { row.tap() }
                let whole = settings.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Full Screen Apps'")).firstMatch
                if whole.waitForExistence(timeout: 10) { whole.tap() }
                shot("pad-00-multitasking")
                app.activate()
            }
            Thread.sleep(forTimeInterval: 2)
            print("fotoz pad: after", way, app.windows.firstMatch.frame, "of", screen)
        }
        XCTAssertGreaterThanOrEqual(app.windows.firstMatch.frame.width, screen - 1, "the window fills the screen")
    }
}
