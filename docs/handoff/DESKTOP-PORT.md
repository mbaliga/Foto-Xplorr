# Windows and Mac: how they are built (22 December 2026)

Owner request, 6 December 2026: Windows and Mac too. Both are the Qt shell that Ubuntu Touch and Linux use (`ut/app`, `FOTOZ_DESKTOP`), so a change
to one is a change to all four.

## The core
androidx publishes no Room and no bundled SQLite for Kotlin/Native on Windows. So on Windows and Mac the same Kotlin code runs on a small Java runtime
that ships inside the app (`jlink`: java.base, java.logging, jdk.unsupported), and `ut/jvmcore/shim.cpp` offers it under the same C functions as
`libfotozcore.so`. The shell can't tell which one it has. Everything in `:ut:bridge` except file access is shared, and `DesktopLibraryTest` holds the
JVM build to what `BridgeApiTest` holds the native one to.

## What the packages are
| | Made by | Holds |
|---|---|---|
| `Fotoz-<version>-windows-x64-unsigned-setup.exe`, `.zip` | `desktop/scripts/package-windows.ps1`, `desktop/packaging/fotoz.nsi` | Fotoz.exe, Qt 6.8, Microsoft's C++ runtime, core. Installs for one person, no administrator |
| `Fotoz-<version>-mac-apple-silicon-unsigned.dmg` | `desktop/scripts/package-mac.sh` | Fotoz.app with Qt and the core inside |

`desktop.yml` runs the shell's tests against this core on both systems, then installs the package and starts it with none of the build's own Qt or Java
in reach, on a folder whose name has an umlaut and a space, and counts the photos it read and drew. On Windows it uninstalls it again and
checks that the photos are still there.

## Pictures and video
Qt reads JPEG, PNG, GIF, BMP, WebP and TIFF on both. HEIC: on a Mac through the system (Qt's plugin), on Windows through Windows' own decoder when its
HEIF extension is there, which Windows 11 brings. RAW shows the JPEG that cameras put inside. Video is Qt Multimedia.

## Trash
Fotoz's own, not the Recycle Bin: a hidden `.fotoz-trash` in the library folder, so that it stays listed until deleted for good and works the
same on every system.

## Not in this version
Intel Macs, Windows on Arm, signing, an updater, "Open with Fotoz" for file types, recognition of what is in a picture.

## DEVICE_CHECKS, Windows
1. SmartScreen warns (it is unsigned): More info, Run anyway. It installs without asking for an administrator and is in the Start menu.
2. Add your Pictures folder, also one inside OneDrive. Files that are only online should not all be downloaded.
3. An iPhone's HEIC shows, upright.
4. A video plays with sound.
5. Trash, Undo, Put back, Delete for good, watching the folder in Explorer.
6. Open With shows Windows' own chooser; Show in Folder selects the file.
7. Close and reopen: folders, favourites, Archived and Trash are as they were.
8. A second screen at another scale, and Windows' own snapping.

## DEVICE_CHECKS, Mac
1. It is unsigned: Privacy & Security, Open Anyway. Then it opens from Applications like any other.
2. Adding Pictures or Desktop brings up macOS's own question once.
3. HEIC and RAW show, upright.
4. A video plays with sound.
5. Trash, Undo, Put back, Delete for good, watching the folder in Finder.
6. Share opens the macOS sheet by the button; Show in Folder selects the file in Finder.
7. Close and reopen: folders, favourites, Archived and Trash are as they were.
8. Full screen, and a trackpad pinch on a photo.
