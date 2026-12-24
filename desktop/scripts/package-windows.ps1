# Puts Fotoz for Windows together: Fotoz.exe, Qt, the core with its small Java runtime; then a zip and an installer.
# Both are unsigned, and say so in their names.
#   package-windows.ps1 -Build build\app -Core build\jvmcore\fotozcore.dll -Jars core-jars -Out dist
# Needs: windeployqt on PATH, JAVA_HOME (a JDK 17, for jlink), NSIS, and a Visual Studio developer shell (VCToolsRedistDir).
param([Parameter(Mandatory)][string]$Build, [Parameter(Mandatory)][string]$Core, [Parameter(Mandatory)][string]$Jars, [Parameter(Mandatory)][string]$Out)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$repo = (Resolve-Path "$PSScriptRoot\..\..").Path
$version = (Select-String -Path "$repo\ut\app\CMakeLists.txt" -Pattern 'project\(fotoz VERSION ([0-9.]+)').Matches[0].Groups[1].Value
$name = "Fotoz-$version-windows-x64-unsigned"
New-Item -ItemType Directory -Force $Out | Out-Null
$Out = (Resolve-Path $Out).Path
$stage = "$Out\Fotoz"
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory "$stage\core" | Out-Null

Copy-Item "$Build\Fotoz.exe" $stage
windeployqt --release --no-translations --no-opengl-sw --no-compiler-runtime --qmldir "$repo\ut\app\qml" "$stage\Fotoz.exe"
if (-not (Test-Path "$stage\Qt6Multimedia.dll")) { throw 'windeployqt left Qt Multimedia out' }
# Microsoft's C++ runtime, beside the program, so nothing else has to be installed.
Copy-Item (Get-ChildItem "$env:VCToolsRedistDir\x64\Microsoft.VC*.CRT\*.dll").FullName $stage

Copy-Item $Core "$stage\core"
Copy-Item -Recurse $Jars "$stage\core\jars"
# Not compressed: a runtime started from another program can't find its own zip.dll to unpack itself, and ends the program.
# The installer and the zip compress it anyway.
& "$env:JAVA_HOME\bin\jlink.exe" --add-modules java.base,java.logging,jdk.unsupported --strip-debug --no-header-files --no-man-pages --compress=0 --output "$stage\core\runtime"
Copy-Item "$repo\LICENSE*" $stage -ErrorAction SilentlyContinue

# What the uninstaller may take away: exactly the files put there, never "everything in this folder".
$lines = Get-ChildItem $stage -File | ForEach-Object { "Delete `"`$INSTDIR\$($_.Name)`"" }
$lines += Get-ChildItem $stage -Directory | Where-Object { $_.Name -notin 'core', 'qml' } | ForEach-Object { "RMDir /r `"`$INSTDIR\$($_.Name)`"" }
Set-Content "$stage.files.nsh" $lines -Encoding utf8

Compress-Archive -Force "$stage" "$Out\$name.zip"
$nsis = (Get-Command makensis -ErrorAction SilentlyContinue).Source
if (-not $nsis) { $nsis = "${env:ProgramFiles(x86)}\NSIS\makensis.exe" }
& $nsis /V2 "/DVERSION=$version" "/DSTAGE=$stage" "/DOUTPUT=$Out\$name-setup.exe" "$repo\desktop\packaging\fotoz.nsi"
Get-ChildItem $Out -File | Format-Table Name, Length
