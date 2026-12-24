; Fotoz for Windows: installs for the person running it, without asking for an administrator.
;   makensis /DVERSION=0.5.0 /DSTAGE=<folder with Fotoz.exe> /DOUTPUT=<setup.exe> fotoz.nsi
Unicode true
!include "MUI2.nsh"
Name "Fotoz"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\Fotoz"
InstallDirRegKey HKCU "Software\Fotoz" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "..\..\ut\app\packaging\fotoz.ico"
!define MUI_UNICON "..\..\ut\app\packaging\fotoz.ico"
!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\Fotoz"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Fotoz.exe"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "Fotoz"
  ; An older version's own parts go first, so nothing of it is left beside the new ones.
  RMDir /r "$INSTDIR\core"
  RMDir /r "$INSTDIR\qml"
  SetOutPath "$INSTDIR"
  File /r "${STAGE}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Fotoz.lnk" "$INSTDIR\Fotoz.exe"
  WriteRegStr HKCU "Software\Fotoz" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "Fotoz"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL}" "Publisher" "A System of Cells"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\Fotoz.exe"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINSTALL}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL}" "NoRepair" 1
SectionEnd

; Takes Fotoz away and leaves every photo, every Trash folder and the library's own record of them where they are.
Section "Uninstall"
  RMDir /r "$INSTDIR\core"
  RMDir /r "$INSTDIR\qml"
  !include "${STAGE}.files.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Fotoz.lnk"
  DeleteRegKey HKCU "${UNINSTALL}"
  DeleteRegKey HKCU "Software\Fotoz"
SectionEnd
