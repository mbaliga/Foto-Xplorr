# iPhone and iPad: what only a device or its owner can settle

CI builds the app, and walks through it in an iPhone simulator over a made-up library: open, swipe, details, Trash, Undo, quit and reopen, put back,
archive, favourite, search, video. No device has run it, and there is no signed build.

## DEVICE_CHECKS
1. First launch asks iOS's question. Try "Limit Access" as well as full: Fotoz says "Only the N you picked", and Change opens the picker.
2. Your real library: how long until the first photos, and scrolling fast to the oldest.
3. A photo that is only in iCloud shows a cloud in the grid and "Only in iCloud" full screen. Fotoz must not fetch it.
4. Pinch, double-tap, drag at the edge of a zoomed photo to turn the page, pull down to leave. A 48 MP photo is sharp zoomed in.
5. Trash a photo, delete it for good from the Trash: iOS asks, and it is then in Photos' Recently Deleted. Say no once: it stays in Fotoz's Trash.
6. Favourite in Fotoz shows in Photos, and the other way round.
7. Share one photo and a few together to Messages and Files. On an iPad the sheet appears in a sensible place.
8. iPad: words down the left in landscape, one column in Slide Over, arrow keys and Esc on a keyboard.

## Yours to do or decide
1. Apple Developer Program. Then the `com.asoc.fotoz` App ID, a distribution certificate and an App Store profile, as secrets in a GitHub
   environment `apple-signing` with you as required reviewer. The names are listed in `.github/workflows/ios.yml`.
2. A `com.asoc.fotoz` row in your `NAMES.md`, or another id in `ios/Config/Identity.xcconfig`, the only place it is written.
3. On the first signed archive, Xcode's Privacy Report: if the Kotlin runtime uses a "required reason" API, `Fotoz/PrivacyInfo.xcprivacy` needs its code.
4. How it reaches your iPad: TestFlight or ad hoc.
