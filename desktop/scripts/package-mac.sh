#!/usr/bin/env bash
# Puts Fotoz for Mac together: Fotoz.app with Qt and the core with its small Java runtime inside, then a disk image.
# Unsigned (only the ad-hoc signature Apple silicon needs to run anything at all), and it says so in its name.
#   package-mac.sh <build>/Fotoz.app <build>/libfotozcore.dylib <core-jars> <out>
# Needs: macdeployqt on PATH and JAVA_HOME (a JDK 17, for jlink). Makes the app for the kind of Mac it runs on.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
built=$1 core=$2 jars=$3 out=$4
version=$(sed -n 's/^project(fotoz VERSION \([0-9.]*\).*/\1/p' "$repo/ut/app/CMakeLists.txt")
case $(uname -m) in arm64) kind=apple-silicon ;; *) kind=intel ;; esac
name="Fotoz-$version-mac-$kind-unsigned"

rm -rf "$out/image" && mkdir -p "$out/image"
app="$out/image/Fotoz.app"
cp -R "$built" "$app"
macdeployqt "$app" -qmldir="$repo/ut/app/qml" -verbose=1
inside="$app/Contents/Resources/core"
mkdir -p "$inside"
cp "$core" "$inside/libfotozcore.dylib"
cp -R "$jars" "$inside/jars"
# Not compressed, for the reason package-windows.ps1 gives; the disk image compresses it.
"$JAVA_HOME/bin/jlink" --add-modules java.base,java.logging,jdk.unsupported --strip-debug --no-header-files --no-man-pages --compress=0 --output "$inside/runtime"

# Ad-hoc, from the inside out: everything that is code, then the app around it.
find "$inside" "$app/Contents/Frameworks" "$app/Contents/PlugIns" -type f \( -name '*.dylib' -o -perm -u+x \) -print0 | while IFS= read -r -d '' f; do
  if file -b "$f" | grep -q Mach-O; then codesign --force --sign - "$f"; fi
done
codesign --force --sign - "$app"
codesign --verify --strict "$app"

ln -s /Applications "$out/image/Applications"
for try in 1 2 3; do     # the runner's own disk watchers sometimes hold the image for a moment
  hdiutil create -volname Fotoz -srcfolder "$out/image" -format UDZO -ov "$out/$name.dmg" && break
  [ "$try" = 3 ] && exit 1
  sleep 5
done
ls -l "$out"
