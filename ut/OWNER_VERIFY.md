# Ubuntu Touch: what only a phone or its owner can settle

CI builds the click, runs click-review on it and runs the app's own tests on a desktop with the same Qt. Nobody has run it on a phone.

## DEVICE_CHECKS
Install: take `fotoz.mbaliga_0.5.0_arm64.click` from the **Fotoz Ubuntu Touch** run and open it with UT Tweak Tool, or `adb push` it and
`pkcon install-local --allow-untrusted <file>`.

1. It starts, finds Pictures and Videos by itself and fills with photos by month. If it says the core can't be loaded, copy that line.
2. Scroll a large library fast. Tiles keep up, and Lomiri doesn't close the app for its memory.
3. Open a photo: swipe, pinch, double-tap, pull down to leave. A sideways or HEIC photo from an iPhone is upright, or says it can't be shown.
4. Play a video, with sound. Drag along it.
5. Move a photo to Trash, Undo, move it again, quit and reopen: it is still in Trash. Put it back.
6. Share from a photo opens Lomiri's sheet, and the other app receives the picture.
7. Archive one: it is only in Archived. Mark a favourite, quit, reopen: both are kept.
8. Switch away during the first read of a big library and come back: it goes on, and nothing is missing.

## Yours to do or decide
- **The Trash on the phone only hides.** The click may read Pictures and Videos, not change them, which is what you allowed on 18 Nov
  (`ut/scripts/click-review-gate.py`). So Trash hides a photo and Put back shows it; the file stays, no space is freed, and there is no
  "delete for good" there. Real moves need `picture_files` and `video_files` instead of their `_read` forms. The code for it is in and tested
  (it is what Linux, Windows and Mac use); it needs those two words in `ut/app/fotoz.apparmor.in` and your word on the two new review findings.
- An OpenStore account, and its reviewers' approval of the reserved groups. A sideloaded click needs neither.
- The maintainer line in `ut/app/manifest.json.in` is a GitHub no-reply address. Give the one you want shown.
