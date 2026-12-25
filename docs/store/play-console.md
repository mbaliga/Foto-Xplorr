# Fotoz — Play Console answer sheet

> Only the **deltas** from `Personal-Tracker/store/HOUSE_DEFAULTS.md`.

| | |
|---|---|
| applicationId | `com.fotoxplorr.app` (the **offline** flavor — no `INTERNET` permission, no network library on the classpath, enforced at build time) |
| Version at time of writing | `0.5.0` (versionCode `5`) in `app/build.gradle.kts`; its notes are `fastlane/.../changelogs/5.txt`. Every later upload needs a higher versionCode. |
| Target API level | 36 (Android 16), the level Play has required of new apps and updates since 31 Aug 2026 |
| File to upload | `fotoz-app-offline-release-signed.aab` from the "Signed release (Play upload)" workflow. Not the `connect` one. |
| Category | **Photography** (the app is now a full photo/video editor and metadata tool, not just a browser — Tools remains defensible if the reviewer prefers it) |
| Tags | gallery, photo editor, video editor, offline, local first, privacy |
| Contact email | `fotoxplorr@asystemofcells.com` |
| Website | `https://asystemofcells.com/fotoz` |
| Privacy policy | `https://asystemofcells.com/fotoz/privacy` (the site's own route; there is no `/fotoxplorr` page) |

> **Name settled: Fotoz.** The store title is "Fotoz: Gallery" (`fastlane/.../title.txt`),
> and the listing text and privacy policy say Fotoz. The app was called Foto Xplorr until
> October 2026; the repository name, the `com.fotoxplorr.app` applicationId and the contact
> address keep the old name. **The applicationId is fixed for good by the first Play
> upload**; the owner's other apps use `com.asoc.<name>`, so decide before that upload.
> The app itself sends support mail to `fotoz@asystemofcells.com` (Settings, About):
> make sure both addresses receive mail, or use one of them in both places. The full description says "formerly Foto
> Xplorr" once so existing users can find it. (Some branch names elsewhere spell it "Foto
> Xlorr" — typos, not a name.)
>
> **Two flavors, one listing.** This listing is for the **offline** flavor: no
> network permission at all, nothing in Data safety to disclose. The listing text
> describes this build only. A separate
> `connect` build (`com.fotoxplorr.app.connect`) adds an opt-in, bring-your-own-key
> AI feature and a live map, and would need its own listing (or its own Data
> safety answers) if it is ever published — do not submit its APK under this
> listing's answers.

## Deltas from the house defaults

### Photo and video permissions — the strictest part of Play policy
Photo and video access is one of the most tightly policed permission families on
Play. Get this right first. There is no audio permission and no media-playback service.

**Photo and video permissions declaration** (Play Console, App content). Suggested text:

> Fotoz is a gallery app: its core purpose is to show, search, organise, edit and back up
> all of the photos and videos on the device. It lists the whole library in a timeline,
> albums and a map, finds duplicates across it, and is used in place of the phone's
> built-in gallery. The system photo picker returns only items chosen one time, so it
> cannot support any of this. The app also works with Android 14's "selected photos"
> access. It has no network permission; photos never leave the device.

**Location: approximate only, on purpose.** Google requires a declaration for
`ACCESS_FINE_LOCATION`, justified by a core feature that approximate location cannot serve,
from 27 January 2027 (Play Console Help, "Minimum Scope: Foreground Location Access and the
Location Button", read 22 Dec 2026). An optional compass view is not that, so 0.5.0 asks for
`ACCESS_COARSE_LOCATION` alone.

The table is the offline flavor's **merged** manifest (`app/build/intermediates/
merged_manifests/offlineDebug/...`), checked against `app/src/main/AndroidManifest.xml`
on 21 Oct 2026, again on 28 Oct 2026 for the `CAMERA` row, and edited on 22 Dec 2026 for location and the wake lock. Re-check it against a fresh merged manifest before each submission.

| Permission | Why | Notes |
|---|---|---|
| `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO` | The product: a gallery, editor and player for the user's own photos and videos. | **A gallery/editor is an eligible core use.** Play requires broad media access to be the app's core function, and here it plainly is. |
| `READ_MEDIA_VISUAL_USER_SELECTED` | Supports Android 14+ partial access, with an in-app "manage selection" affordance. | **Keep it.** |
| `READ_EXTERNAL_STORAGE` | Legacy path. | Carries `android:maxSdkVersion="32"`. |
| `WRITE_EXTERNAL_STORAGE` | Legacy path for saving an edit/conversion/metadata change. | Carries `android:maxSdkVersion="28"` — Android 9 and below only; every write on newer Android goes through per-file consent instead. |
| `ACCESS_MEDIA_LOCATION` | Reads GPS embedded in the user's own photos, which Android 10+ otherwise redacts. | This, not `ACCESS_FINE_LOCATION`, is what the metadata/map features actually need — see below. |
| `ACCESS_COARSE_LOCATION` | An optional on-device compass view places photos around the device's approximate position while that screen is open. | Asked when that view is used, never at launch. No precise location. |
| `CAMERA` | The optional Chroma ID tool reads a surface's colour from two small camera pictures (torch off, torch on), asked when the tool is opened and used only while it is on screen. Pictures stay in memory and are erased; nothing is saved or sent (ADR-017). | A regular runtime permission, no special declaration form. Declared with `camera.any`, `camera` and `camera.autofocus` all `required="false"`, so Play does not hide Fotoz from a phone with no camera. **No** microphone or audio permission: the reel maker's sound file comes from the system document picker. |
| `POST_NOTIFICATIONS` | The progress notification for a conversion, export or copy/move. | Requested once on Android 13+, the first time such a job runs (not at launch, and not for any audio feature). |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC`, `FOREGROUND_SERVICE_MEDIA_PROCESSING` | `JobForegroundService` keeps a conversion/export/copy job alive and cancellable when the app is backgrounded. | Declared service types are `dataSync\|mediaProcessing` only. **The foreground-service declaration form must list data sync and media processing, and no longer media playback.** |
| `WAKE_LOCK` | Held while an encrypted backup, or its check, runs, so it finishes with the screen off (released when it ends, six hours at most). The video player library declares it too. | A normal permission, no prompt and no form. |
| `RECEIVE_BOOT_COMPLETED` | Lets a scheduled background organisation job survive a reboot. | Declared for this alone; no boot receiver runs other code. |

The merged manifest also carries a build-internal signature permission
(`<applicationId>.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`, from AndroidX) that is not a
user-facing permission and needs no declaration.

### Data safety
**No data collected. No data shared.** Play counts data as collected only when it is sent
off the device, and this build cannot send anything. Location, photos and the camera are
used on the device only, so none of them is ticked.

| Question | Answer |
|---|---|
| Collect or share any user data? | **No** ("Photos and videos" and "Location" are used but not collected/transmitted — see below) |
| Encrypted in transit? | N/A — no network permission |
| Deletion? | Users can delete data in the app (uninstall removes everything the app stored) |

Batch 8 added the camera (Chroma ID) and a picked sound file (reel maker). Neither changes the
answers above: camera pictures are held in memory and erased, the colour history and the sound file
stay on the device, so the form still reads **no data collected, no data shared**. Do not tick
"Photos and videos", "Audio files" or "Audio" as collected; if the form asks about hardware, the
camera is used by one optional tool and the microphone is not used. Full wording: ADR-017.

Claims that must stay true for this build: photos and videos are never uploaded;
no remote indexing; similarity, face/pet/identity recognition, and metadata writes
are all computed and applied locally; a photo the app hides is never opened for another app; the map downloads no tiles; there is no AI
feature in this build at all (that is the `connect` build's story, not this one's).

### Content rating
- Category `Utility, Productivity, Communication, or Other`.
- **"Does the app contain user-generated content?"** → No in the store sense: it
  displays, organises and edits the user's own local media and shares nothing to
  any service.
- Everything else No. Expected **Everyone**.

> The app has a "sensitive media" flag and smart album, and a spot-heal/editing
> toolset. These are local organisation/editing features, not a content category
> the app ships, and do not change any rating answer. Do not screenshot the
> sensitive-media album with real content.

### Large screens
Ship `tenInchScreenshots/`. The adjustable grid (two to seven columns) and the
editor's tool rail are both a tablet argument, and the app supports mouse/keyboard
on ChromeOS.

## F-Droid
- The licence is **PolyForm Noncommercial 1.0.0** (`LICENSE`): source-available and free
  for noncommercial use, **not** an OSI/F-Droid free-software licence. An earlier version
  of this sheet said Apache-2.0; that was wrong. F-Droid inclusion needs a free-software
  licence, so do not submit there unless the licence changes. The store description says
  "source-available", not "open source", for the same reason.
- This (offline) build declares no non-free network dependency — no `NonFreeNet`
  tag would be needed. If the `connect` build is ever submitted separately, that one needs
  `NonFreeNet` for its optional third-party AI providers.

## Pre-submit checklist

- [ ] Decide the applicationId (see the note at the top): the first upload fixes it.
- [ ] **Check the hosted privacy page** says what `docs/store/privacy-policy.md` says. Changed
      in 0.5.0: approximate location only, the wake lock for a backup, home-screen widgets.
- [ ] Answer the **photo and video permissions** form (text above) and the **foreground
      service** form: data sync (encrypted backup, copy to a folder) and media processing
      (video conversion and export). Both forms ask for a short screen recording.
- [ ] **Data safety**: no data collected, no data shared.
- [ ] A personal developer account first needs a closed test with 12 testers for 14 days.
- [ ] Screenshots from a **prepared photo library**, not your real one: the
      timeline grid, the editor mid-edit, the video editor, the full-screen viewer with
      metadata, the actions room's quick strip, plus a tablet shot. No Audio screens.
- [ ] Confirm the AAB is the **offline** one before uploading under this listing, and that
      its merged manifest matches the permission table above (no `INTERNET`, no
      `ACCESS_FINE_LOCATION`, no audio permission).
- [ ] Re-check this sheet's version/versionCode line against `app/build.gradle.kts`
      before each submission — it drifts every release.

Batch 9 added optional cloud sync and a Services hub. In the listed (offline) app the only sync is a copy to a folder the person picks; WebDAV, S3, Google Drive and Dropbox exist only in the connect build, which is not the listed app. If the connect build is ever listed, the Data safety answers ("Encrypted in transit", "collect or share") and the privacy policy must be redone first (ADR-018).
