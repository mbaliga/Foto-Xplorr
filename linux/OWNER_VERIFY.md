# Linux desktop: what only a desktop or its owner can settle

CI installs the .deb on Ubuntu 24.04, starts Fotoz without a screen, and checks that it read and drew a folder of photos. It has not been seen on a
real desktop.

## DEVICE_CHECKS
Install: `sudo apt install ./fotoz_0.5.0_amd64.deb` (from the **Fotoz Linux** run), or `flatpak install --user fotoz-x86_64.flatpak`.

1. "Fotoz" is in the launcher with its icon. It opens on "Choose a folder"; Pictures fills in by month.
2. Your own library: how long the first read takes, and that the window stays quick meanwhile.
3. Copy photos into the folder while Fotoz is open: they appear by themselves.
4. Open a photo: arrow keys, wheel and double-click to zoom, drag, Esc. HEIC, AVIF and RAW show, or the tile says the kind of file it is.
5. A video plays with sound.
6. Move photos to Trash and look in the folder: they are in its hidden `.fotoz-trash`. Put them back: same names, same places, same dates.
7. Open With and Show in Folder do that, on GNOME and on KDE.
8. A 4K screen at 150 %, and the window made as narrow as it goes.

## Yours to do or decide
- The Flatpak may only read `~/Pictures` (`linux/scripts/verify-linux.sh` holds it to that), so its Trash hides and does not move, as on the phone.
- App id `io.github.mbaliga.Fotoz`, or one on a domain of yours. It can't be changed once people have it.
- The maintainer address in the .deb is a GitHub no-reply address.
- Flathub: they build from source and the core arrives built, and the licence counts as proprietary there. Sideloading needs neither settled.
