# Device checks before the first Play release

Twelve checks on your phone, about 40 minutes. Nothing in this release has been run on a device by the people who built it.
Use the **Offline** build (`fotoz-arm64-INSTALL-THIS` from the pull request's "Fotoz debug APK" run) and work on copies of
photos you can afford to lose. The long lists behind these are in `docs/device-test/` and `docs/widgets.md`.

1. **Fresh install, no photos allowed.** Uninstall, install, open, deny access. It says why it needs photos and offers a way
   to allow them. Nothing crashes.
2. **Selected photos only (Android 14 and later).** Allow five photos. Exactly those five show, a strip says so, and
   "Choose more" adds others. Close and reopen: they are still there.
3. **Full access.** Allow everything. The library fills in, scrolls smoothly, and pinching goes from one column to stamps.
4. **Watch.** Open a photo and a video. Pinch to zoom, swipe between them. The video plays with sound, and survives turning
   the phone.
5. **Edit and save a copy.** Crop and change light on a photo, save a copy. The copy looks right and the original is unchanged.
6. **Replace the original.** On a copied photo, choose Replace the original. Android asks first, and the photo is replaced.
   Then give it a caption and a rating in its details: both are still there after closing and reopening it.
7. **Trash, restore, rename, move.** Trash a photo from last year: it leaves Photos and is in Trash at once. Restore it: it
   returns with its favourite and tags. Rename it: the new name shows at once. Then move a screenshot with a tag to another
   folder under Pictures: it keeps its date and tag, and nothing goes to the trash.
8. **Archive.** Archive a favourite video that is also in a collection. It leaves Photos, Videos, Favourites and the collection
   and shows only in Discover, Archive. Unarchive it and it is back everywhere.
9. **Select many and preview.** Hold a photo and select several: the black tab, the count bar and the red bin match your
   18 November picture. In Settings, Media, set Preview window to "Stays open" and hold a photo: it matches your 19 November
   picture, and the cross closes it.
10. **Widgets.** Add all six and resize them. Tap a photo: Fotoz opens on that photo. Mark a photo that is showing as sensitive:
    it leaves the widget within a few seconds.
11. **Share clean.** Share a photo that has a location to yourself. The copy that arrives has no location in its details.
12. **Overnight, and the compass.** Leave the phone charging overnight: the Indexing widget's percentage has gone up. Then open
    Experimental, Compass view: Android asks for approximate location only, and photos appear around you.
