# Fotoz online

The web version of Fotoz: a gallery, viewer, light editor and photo tools that run entirely inside the browser. There is no server. Photos are never uploaded, there are no accounts and no tracking, and the page asks no other address for anything (its own content security policy forbids it, and the tests watch for it).

## Run it

```bash
npm install
npm run dev        # while working on it
npm run build      # type check, dist/, offline script, size report
npm run preview    # the built version, on port 4174
npm test           # unit tests
npm run test:e2e   # Chrome and WebKit against dist/ (first: npx playwright install webkit)
```

Checks run on GitHub only when something in `web/` changes. When a browser journey fails there, screenshots are printed in the log (`PICTURE name`, then base64); to print them at any time, set `PICTURES=all` for `npx playwright test --project=pictures`.

Node 22 or newer. The browser tests use the Chrome that is on the machine. Two unit tests lean on tools from outside when they are there: 7-Zip opens the locked zips, and Pillow reads the photo details back.

## Put it online

Copy `dist/` to any static host. Every path is relative, so it works at the top of a domain or in any folder below one. It needs HTTPS (or localhost): browsers only allow offline use, folder access and encryption there. No server settings are needed; if the host lets you choose, serve `sw.js` with `Cache-Control: no-cache`.

The first load is about 59 KB zipped plus 88 KB of type. The HEIC decoder (about 720 KB zipped) is a file of its own, fetched when a HEIC photo is first met or quietly after the page has settled, so that it also works offline.

## What each browser can and can't do

| | Chrome, Edge (computer) | Chrome (Android) | Safari (iPhone, iPad, Mac) | Firefox |
|---|---|---|---|---|
| Open a folder and find it again next time | yes | where the version has the folder picker | no: choose or drop photos | no: choose or drop photos |
| Rename, move, save over, delete to the bin in the real folder | yes | as above | no: get new files instead | no: get new files instead |
| Keep a copy inside the browser | yes | yes | yes, not in a private window | yes, not in a private window |
| Show HEIC | through the decoder | through the decoder | by itself | through the decoder |
| Convert to WebP | yes | yes | no | yes |
| Convert to AVIF | offered only where the browser can write it; none does today | | | |
| Share sheet | where the system has one | yes | yes | on Android |
| Appear in the system's share list, once installed | yes | yes | no | no |

The page asks the browser what it can do and offers only that; nothing here depends on the browser's name.

Good to know:

- **Chosen photos last until the tab closes.** They come back only if they were in an opened folder or a copy was kept.
- **A kept copy is the browser's to throw away.** Clearing site data removes it, and Safari may remove it after a few weeks without a visit unless the page was added to the Home Screen. It is a convenience, not a backup.
- **Large photos on iPhone and iPad.** Safari limits how large a drawing can be. A result that had to be made smaller says so.
- **RAW photos** are shown and converted from the preview the camera stored inside the file, not developed from sensor data.
- **Favourites, tags and notes** are kept in this browser and hang on a file's name and size. Renaming in Fotoz carries them along; renaming elsewhere loses them. They are not written into the photo.
- **Names in a locked zip can be read by anyone**, as in every AES-256 zip. "Hide the names" puts a zip inside the zip. Windows Explorer can't open AES zips; 7-Zip, Keka, WinZip and iZip can.
- **Removing details** cuts them out of JPEG, PNG and WebP files without touching the picture. Other kinds have to be made again as a new picture, and the page says so.

## How originals are kept safe

Everything that changes a folder goes through `src/fs/folder.ts`. A new file never takes a name that is in use. A moved file leaves its place only after the new one has been compared byte for byte (or the browser's own move did it). Deleting moves files into `Fotoz bin/<date and time>/` inside the same folder, with their subfolders kept, so any file manager can put them back; only "Delete for good" inside the bin removes anything. Saving over a photo moves the old one to the bin first. `test/folder.test.ts` breaks each step on purpose and checks that nothing is lost.

## Where things are

`src/core` what a photo is, dates, search, albums, storage. `src/grid` layout arithmetic and the gallery. `src/viewer`, `src/editor`, `src/ops` (zip, encryption, PDF, details, rename, convert), `src/fs` the opened folder, `src/rooms` the panels around the photos, `src/workers` decoding away from the page.

The pictures in `e2e/pictures` are drawn by `scripts/make-pictures.py`; none shows a real person or place.

## Licences

Fotoz online is under the repository's own licence. It ships with Preact (MIT), exifr (MIT), libheif-js (LGPL-3.0, an unmodified separate file that can be swapped) and the Hyle Grotesk typeface; the full texts are in `public/licences.txt` and behind the page's information button. `src/core/rawpreview.ts` began in Fylz's web viewer (Apache-2.0, same owner). To list them again after a change of packages: `npm run licences`.
