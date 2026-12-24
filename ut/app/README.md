# Fotoz for Ubuntu Touch, Linux, Windows and Mac (`ut/app`)

A **native Qt Quick shell** over the Fotoz Kotlin core (`libfotozcore.so`, built from `:ut:bridge` by Kotlin/Native). It is *not*
a port of the Android Compose app and shares only the core logic: the database schema, the sync engine, the catalogue queries and
the search parser. Status: `docs/handoff/UT-PORT.md`, `LINUX-PORT.md`, `DESKTOP-PORT.md`. What only a device can show: `ut/OWNER_VERIFY.md`.

```
qml/            Main and WordRail (the library), Timeline and Tile (the grid), Viewer, ZoomPhoto, VideoView, Welcome, SettingsSheet, Theme
src/CoreApi     QLibrary binding of the C ABI (loads libfotozcore at runtime; a missing core is an on-screen error)
src/Models      FolderModel, AssetModel (paged fotoz_query_page), TimelineModel (months and lines of tiles)
src/LibraryController   the object QML uses; scans on a worker thread; trash, restore, archive, favourites, selection
src/PhotoImageProvider  tiles and full pictures, decoded off the GUI thread, tiles kept on disk
src/SystemActions       open with, show in folder, copy, share
tests/          fakecore.cpp (same ABI, canned data), tst_shell (glue + QML), tst_realcore (real core, real files)
manifest.json.in, fotoz.apparmor.in, fotoz.desktop.in, clickable.yaml, assets/icon.svg   click packaging
```

## Build on a Linux desktop (Qt 5.15 or Qt 6)
```
sudo apt install cmake g++ qtbase5-dev qtdeclarative5-dev qtquickcontrols2-5-dev \
     qml-module-qtquick2 qml-module-qtquick-controls2 qml-module-qtquick-layouts qml-module-qtquick-window2 qml-module-qtquick-templates2
./ut/scripts/build-core.sh amd64                       # Gradle + Kotlin/Native -> ut/app/prebuilt/amd64/libfotozcore.so
cmake -S ut/app -B build/ut-app -DFOTOZ_BUILD_TESTS=ON -DFOTOZ_CORE_LIB=$PWD/ut/app/prebuilt/amd64/libfotozcore.so
cmake --build build/ut-app && ctest --test-dir build/ut-app --output-on-failure
FOTOZ_CORE_LIB=$PWD/ut/app/prebuilt/amd64/libfotozcore.so build/ut-app/fotoz      # run it
```
Environment: `FOTOZ_CORE_LIB` (core path override), `FOTOZ_DB` (database path), `FOTOZ_QC2_STYLE` (Quick Controls 2 style).

## Linux desktop build (same sources; `docs/handoff/LINUX-PORT.md`)
```
linux/scripts/build-linux.sh 6          # core + Qt 6 shell + tests + .deb/.tar.gz (use 5 for the Qt 5.15 build)
cmake -S ut/app -B build/d -DFOTOZ_DESKTOP=ON -DFOTOZ_QT_MAJOR=6 -DFOTOZ_CORE_LIB=... && cmake --install build/d --prefix /usr
```
`-DFOTOZ_DESKTOP=ON` adds the folder picker, folder watching, `fotoz [FOLDER...]`, the FHS layout and CPack. Without it you get the click layout.
Flatpak: `linux/flatpak/`. Packaging gate: `linux/scripts/verify-linux.sh`.

## Build the click
```
./ut/scripts/build-core.sh arm64        # cross-links the phone core (linuxArm64); CI does this on an x86 runner
cd ut/app && clickable build --arch arm64
```
CI: `.github/workflows/ut.yml` (lane `click`). Needs Docker (Clickable's build images).

## Design rules this directory keeps
- **No network code.** No QtNetwork, no WebEngine, no URL literals, no networking AppArmor group: `ut/scripts/verify-offline.sh`.
- **Honest UI.** A file nothing here can show says what kind of file it is.
- **A photo is never lost.** Files change only when someone uses Trash, and then by one rename inside their own folder. Only "delete for good" on
  something already in the Trash deletes a file. `PhotoTrashTest`, `BridgeApiTest` and `tst_realcore` hold it to that.
