# Device checks: selection chrome and preview window

Both were built to the owner's references of 18 and 19 November 2026 and brought to the release candidate from pull request
#21. **Nothing here has run on a device.** The short list for a release is `DEVICE_CHECKS.md` in the repository root.

## 1. Selection chrome (the owner's 2026-11-18 reference)
- [ ] **Matches the reference.** On a real phone, long-press a photo and select many (select all): the black tab at the top
      left holds zip, move and copy; the black bar at the top right reads the count large and "SELECTED" smaller and grey; the
      pure red tab rises from the bottom edge near the right with the trash glyph. Put a screenshot beside the reference: same
      shapes, the tab's rounded bottom corners, the gap between tab and bar, the bar's length. (unverified)
- [ ] **Tiles.** Selected tiles show no mark; tiles not selected are dimmed; tapping a dimmed tile brightens it. (unverified)
- [ ] **48 dp targets.** Each tab glyph, the count bar (clears the selection) and the trash take a tap anywhere in a 48 dp
      square; no mis-taps on the neighbouring glyph. (unverified)
- [ ] **Font scale 2.** With system font size at its largest, select 9999 (or as many as there are): the count and
      "SELECTED" stay on one line inside the bar, the bar never covers the copy glyph. (unverified)
- [ ] **Cutout and status bar.** On a phone with a camera cutout or a tall status bar, the tab and the bar are not hidden
      under it and are not floating far below it; landscape too. (unverified)
- [ ] **RTL.** In an RTL language the chrome keeps the same left-to-right layout and the count text reads correctly. (unverified)
- [ ] **TalkBack.** A tile reads "Selected" or "Not selected" while selecting. (unverified)

## 2. Long-press preview window (the owner's 2026-11-19 reference)
- [ ] **Default mode.** Settings, Long press does = Quick preview, Preview window = "Closes when you let go" (the default on
      a fresh install and after an update). Hold a photo: the preview shows with no tab and no ✕; lift: it closes. (unverified)
- [ ] **Stays-open mode matches the reference.** Switch to "Stays open", hold a photo and lift: the window stays up; black
      frame, rounded outer corners, the tab top left with zip, move and copy, the square ✕ tab bottom right, concave fillets
      where the tabs meet the frame. Put a screenshot beside the reference. (unverified)
- [ ] **Release does not tap through.** Lifting the finger that opened the window does not open the viewer, select the
      tile, or press an icon. (unverified)
- [ ] **Closing.** The ✕, Back (gesture and button), and a tap outside the card each close the window; a tap on the photo
      itself does not. (unverified)
- [ ] **Icons act on the previewed item.** Zip exports only that item, move and copy open the folder picker for only that
      item, and the window closes after each. In the Trash no icons show. (unverified)
- [ ] **Video.** Hold a video in both modes: the preview shows it and the icons act on the video. (unverified)
- [ ] **Sensitive item.** A sensitive photo in the browsable list opens blurred in the window; a hidden one never opens. (unverified)
- [ ] **TalkBack.** Long-click (double tap and hold) opens the window in stays-open mode; the ✕ reads "Close preview" and the
      icons read "Export as zip", "Move to folder", "Copy to folder". (unverified)
- [ ] **Font scale 2 and 48 dp targets.** At the largest font size the Settings row and its chips fit; each icon and the ✕
      take a tap anywhere in a 48 dp square. Landscape and a tablet too (window capped at 520 dp). (unverified)
