# Fotoz for iOS / iPadOS

A **native SwiftUI app over the shared Kotlin core**. It is *not* a port of the Android Compose UI:
Hyle, cell-shell and crash-recovery are Android-only libraries today, so Compose Multiplatform on iOS
is not viable (this deviates from `docs/handoff/PORTING-PLAN.md` section 4 / Phase 10; reasons in
`docs/handoff/IOS-PORT.md`). What *is* shared is the logic: query parsing and matching
(`:core:search`), format classification and capabilities (`:core:formats`), and collision-safe rename
planning (`:core:organize`).

CI builds it and walks through it in a simulator; no device has run it. What is in it and what is not: `docs/handoff/IOS-PORT.md`. What only you
can check: `OWNER_VERIFY.md`.

```
ios/
  core/            Gradle module :ios:core  Kotlin facade (JSON in/out) -> FotozCore.xcframework
  FotozKit/        SwiftPM package          typed client, library model, UTI->MIME (Foundation only)
  Fotoz/           SwiftUI app target       PhotoKit source, grid, viewer, Trash, sharing, settings
  FotozTests/      XCTest                   real-framework smoke test against the shared contract
  FotozUITests/    XCUITest                 a walk through the app over a filled simulator library
  contract/        *.json                   Swift<->Kotlin wire contract, asserted from BOTH sides
  Config/Identity.xcconfig                  the ONE place the bundle id / version / team live
  project.yml                               XcodeGen spec (the .xcodeproj is generated, not committed)
  scripts/                                  offline gate, privacy-manifest lint, Xcode/simulator pickers
```

## Offline identity
iOS has no INTERNET permission to remove, so the proof is source-level: `scripts/verify-offline.sh`
fails on any networking API/framework, URL literal, ATS/background key, network library in the
Kotlin facade, or a PhotoKit request that could reach iCloud. Every PhotoKit request sets
`isNetworkAccessAllowed = false`; photos whose originals are only in iCloud show a cloud
and are never downloaded. **Telemetry exception (named, per owner ruling):** if installed through
TestFlight or the App Store, *Apple* collects crash reports/analytics per the device's own setting;
Fotoz adds nothing. This is stated in the app's settings.

## Build (macOS only; CI does this on `macos-latest`)
```bash
git submodule update --init --recursive
./gradlew -Pfotoz.ios=true :ios:core:assembleFotozCoreReleaseXCFramework   # -> ios/core/build/XCFrameworks/release/
brew install xcodegen && cd ios && xcodegen generate
xcodebuild test -project Fotoz.xcodeproj -scheme Fotoz -destination 'platform=iOS Simulator,name=<an iPhone>' CODE_SIGNING_ALLOWED=NO
```
Runs anywhere (also in the normal gate): `./gradlew :ios:core:jvmTest` and
`cd ios/FotozKit && swift test` (Linux or macOS; Swift 5.9+), `ios/scripts/verify-offline.sh`,
`python3 -I ios/scripts/verify-privacy-manifest.py`.

CI: `.github/workflows/ios.yml` (Linux Swift tests + gates; macOS simulator build/test + unsigned
archive; approval-gated signed export, optional TestFlight). Signing material is only ever a GitHub
*environment* secret (`apple-signing`), never in the repo.

## Changing the Swift<->Kotlin contract
Edit `ios/core/.../FotozCore.kt`, bump `API_VERSION` if shapes change, then
`FOTOZ_REGEN_CONTRACT=1 ./gradlew :ios:core:jvmTest`, review the `ios/contract` diff (that diff *is*
the API change), update `FotozKit/Sources/FotozKit/CoreClient.swift` (`expectedAPIVersion`, DTOs).
`swift test` and `ContractFixturesTest` then agree on the same bytes.
