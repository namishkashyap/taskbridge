; Task String for Windows - installer (NSIS 3).  Built by scripts/build/build_windows.py, which passes:
;   /DVERSION=1.1.0  /DVERSION4=1.1.0.0  /DSRC=<staged app folder>  /DPKGDIR=<this folder>  /DOUTFILE=<setup exe>
;
; Installs for the current user only (no administrator rights) into %LOCALAPPDATA%\Programs\TaskBridge.
; Tasks and settings live in %APPDATA%\TaskBridge and are kept on update and (by default) on uninstall.
;
; Silent install:    TaskBridge-Setup-x.y.z.exe /S         (all options except the firewall rule, which needs a UAC prompt)
; Silent uninstall:  "Uninstall TaskBridge.exe" /S          (keeps your tasks)

Unicode true
!ifdef X86                       ; NSIS for Windows makes only 32-bit installers; what it installs is the same
  Target x86-unicode
!else
  Target amd64-unicode
!endif
ManifestDPIAware true
ManifestSupportedOS Win10
RequestExecutionLevel user
SetCompressor /SOLID lzma

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!include "WinVer.nsh"

!define APP "Task String"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\TaskBridge"
!define TASK_NAME "TaskBridge (show tasks on unlock)"
!define FW_RULE "TaskBridge"

Name "${APP}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\TaskBridge"
InstallDirRegKey HKCU "Software\TaskBridge" "InstallDir"
BrandingText "Task String ${VERSION}"
ShowInstDetails show
ShowUninstDetails show

VIProductVersion "${VERSION4}"
VIFileVersion "${VERSION4}"
VIAddVersionKey "ProductName" "Task String"
VIAddVersionKey "FileDescription" "Task String Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "Task String"
VIAddVersionKey "LegalCopyright" "MIT License"

!define MUI_ICON "${SRC}\web\icons\taskbridge.ico"
!define MUI_UNICON "${SRC}\web\icons\taskbridge.ico"
!define MUI_ABORTWARNING
!define MUI_COMPONENTSPAGE_SMALLDESC
!define MUI_WELCOMEFINISHPAGE_BITMAP "${PKGDIR}\wizard.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${PKGDIR}\wizard.bmp"
!define MUI_WELCOMEPAGE_TITLE "Welcome to Task String ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "Task String keeps your tasks on this PC and your phone in sync over your own Wi-Fi or network cable. No account, no cloud.$\r$\n$\r$\nIt opens your tasks when you sign in or open the lid, and your phone can show them every morning.$\r$\n$\r$\nNo administrator rights are needed. Click Next to continue."
!define MUI_FINISHPAGE_TITLE "Task String is installed"
!define MUI_FINISHPAGE_TEXT "To connect your Android phone: open the Task String app on the phone while it is on the same Wi-Fi. This PC and the phone find each other; press Connect on both."
!define MUI_FINISHPAGE_RUN "$INSTDIR\TaskBridge.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Task String now"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; ------------------------------------------------------------------ helpers

; Stop a Task String that is running from this folder, so its files can be replaced.
!macro StopHub
  ; The window saves every change at once; this closes it the way its own cross does.
  nsExec::Exec '"$SYSDIR\taskkill.exe" /IM "Task String.exe"'
  Pop $0
  ${If} ${FileExists} "$INSTDIR\TaskBridge.exe"
    DetailPrint "Stopping Task String if it is running..."
    nsExec::Exec '"$INSTDIR\TaskBridge.exe" --stop'
    Pop $0
    Sleep 1500
  ${EndIf}
!macroend

; Task Scheduler entry: run "TaskBridge.exe --background" when this user unlocks the PC (and, if $1 = 1,
; when the PC wakes from sleep). Written as UTF-16 XML for schtasks.
Function WriteTaskXml
  ReadEnvStr $2 "USERDOMAIN"
  ReadEnvStr $3 "USERNAME"
  ${If} $2 != ""
    StrCpy $3 "$2\$3"
  ${EndIf}
  FileOpen $0 "$PLUGINSDIR\task.xml" w
  FileWriteUTF16LE /BOM $0 '<?xml version="1.0" encoding="UTF-16"?>$\r$\n'
  FileWriteUTF16LE $0 '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">$\r$\n'
  FileWriteUTF16LE $0 '  <RegistrationInfo><Description>Shows your Task String tasks when you unlock or wake this PC.</Description></RegistrationInfo>$\r$\n'
  FileWriteUTF16LE $0 '  <Triggers>$\r$\n'
  FileWriteUTF16LE $0 '    <SessionStateChangeTrigger><Enabled>true</Enabled><StateChange>SessionUnlock</StateChange><UserId>$3</UserId></SessionStateChangeTrigger>$\r$\n'
  ${If} $1 == 1
    FileWriteUTF16LE $0 "    <EventTrigger><Enabled>true</Enabled><Subscription>&lt;QueryList&gt;&lt;Query Id='0' Path='System'&gt;&lt;Select Path='System'&gt;*[System[Provider[@Name='Microsoft-Windows-Power-Troubleshooter'] and EventID=1]]&lt;/Select&gt;&lt;/Query&gt;&lt;/QueryList&gt;</Subscription></EventTrigger>$\r$\n"
  ${EndIf}
  FileWriteUTF16LE $0 '  </Triggers>$\r$\n'
  FileWriteUTF16LE $0 '  <Principals><Principal id="Author"><UserId>$3</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>$\r$\n'
  FileWriteUTF16LE $0 '  <Settings>$\r$\n'
  FileWriteUTF16LE $0 '    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>$\r$\n'
  FileWriteUTF16LE $0 '    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>$\r$\n'
  FileWriteUTF16LE $0 '    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>$\r$\n'
  FileWriteUTF16LE $0 '    <ExecutionTimeLimit>PT5M</ExecutionTimeLimit>$\r$\n'
  FileWriteUTF16LE $0 '    <Enabled>true</Enabled>$\r$\n'
  FileWriteUTF16LE $0 '  </Settings>$\r$\n'
  FileWriteUTF16LE $0 '  <Actions Context="Author"><Exec><Command>"$INSTDIR\TaskBridge.exe"</Command><Arguments>--background</Arguments><WorkingDirectory>$INSTDIR</WorkingDirectory></Exec></Actions>$\r$\n'
  FileWriteUTF16LE $0 '</Task>$\r$\n'
  FileClose $0
FunctionEnd

; After a silent install or update, start Task String in the background, as at sign-in.
; (A normal install offers "Open Task String now" on the last page instead.)
Function .onInstSuccess
  ${If} ${Silent}
    Exec '"$INSTDIR\TaskBridge.exe" --background'
  ${EndIf}
FunctionEnd

; ------------------------------------------------------------------ sections

Section "Task String" SecApp
  SectionIn RO
  SetShellVarContext current
  InitPluginsDir
  !insertmacro StopHub

  ; Replace the program files (never touch anything else in this folder; your data is in %APPDATA%\TaskBridge).
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\hub"
  RMDir /r "$INSTDIR\web"
  RMDir /r "$INSTDIR\python"
  RMDir /r "$INSTDIR\android"
  RMDir /r "$INSTDIR\docs"
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall TaskBridge.exe"

  ; Another copy (e.g. the zip download used before) still holding the port?
  check_other:
  nsExec::Exec '"$INSTDIR\TaskBridge.exe" --stop'
  Pop $0
  ${If} $0 == 3
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Another copy of Task String is still running on this PC (probably the zip version you used before).$\r$\n$\r$\nClose it first: run $\"Uninstall TaskBridge.bat$\" in its folder, or end $\"pythonw.exe$\" in Task Manager. Then click Retry.$\r$\n$\r$\nYour tasks are not lost: the Task String page on this PC and your phone send them to the new version when they connect." /SD IDCANCEL IDRETRY check_other
    DetailPrint "Another copy of Task String is still running; close it, then start Task String."
  ${EndIf}

  ; Start menu entry (choices below are re-applied on every install)
  ; "TaskBridge.lnk" is the name these had before the app was called Task String.
  Delete "$SMPROGRAMS\TaskBridge.lnk"
  CreateShortcut "$SMPROGRAMS\Task String.lnk" "$INSTDIR\TaskBridge.exe" "" "$INSTDIR\TaskBridge.exe" 0 SW_SHOWNORMAL "" "Your tasks on this PC and your phone"
  Delete "$SMSTARTUP\Task String.lnk"
  Delete "$SMSTARTUP\TaskBridge.lnk"
  Delete "$DESKTOP\Task String.lnk"
  Delete "$DESKTOP\TaskBridge.lnk"
  nsExec::Exec '"$SYSDIR\schtasks.exe" /Delete /TN "${TASK_NAME}" /F'
  Pop $0

  ; Apps & features entry
  WriteRegStr HKCU "Software\TaskBridge" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "Task String"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "Task String"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\TaskBridge.exe"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall TaskBridge.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall TaskBridge.exe" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" "$0"
SectionEnd

Section "Start Task String when I sign in" SecStartup
  SetShellVarContext current
  CreateShortcut "$SMSTARTUP\Task String.lnk" "$INSTDIR\TaskBridge.exe" "--background" "$INSTDIR\TaskBridge.exe" 0 SW_SHOWNORMAL "" "Starts Task String and shows today's tasks"
  DetailPrint "Task String will start when you sign in."
SectionEnd

Section "Show my tasks when I unlock or wake the PC" SecUnlock
  StrCpy $1 1
  Call WriteTaskXml
  nsExec::ExecToLog '"$SYSDIR\schtasks.exe" /Create /F /TN "${TASK_NAME}" /XML "$PLUGINSDIR\task.xml"'
  Pop $0
  ${If} $0 != 0
    ; Some PCs do not allow the wake-up trigger without admin rights: try unlock only.
    StrCpy $1 0
    Call WriteTaskXml
    nsExec::ExecToLog '"$SYSDIR\schtasks.exe" /Create /F /TN "${TASK_NAME}" /XML "$PLUGINSDIR\task.xml"'
    Pop $0
  ${EndIf}
  ${If} $0 == 0
    DetailPrint "Your tasks will also show when you unlock the PC or open the lid."
  ${Else}
    DetailPrint "Could not add the unlock/wake task (Task String still starts when you sign in)."
  ${EndIf}
SectionEnd

Section "Desktop shortcut" SecDesktop
  SetShellVarContext current
  CreateShortcut "$DESKTOP\Task String.lnk" "$INSTDIR\TaskBridge.exe" "" "$INSTDIR\TaskBridge.exe" 0 SW_SHOWNORMAL "" "Open Task String"
SectionEnd

Section "Let my phone connect over Wi-Fi" SecFirewall
  ${If} ${Silent}
    DetailPrint "Silent install: skipped the firewall rule (Task String offers to add it when you open it)."
  ${Else}
    DetailPrint "Adding a Windows Firewall rule so your phone can reach this PC (Windows asks for permission)..."
    ; Keep this the same as firewall_params() in hub/winui.py (a unit test compares them). The outer quotes matter:
    ; cmd /c drops the first and the last quote of the line.
    StrCpy $1 '"$SYSDIR\netsh.exe" advfirewall firewall'
    StrCpy $2 '$1 add rule name="${FW_RULE}" dir=in action=allow program="$INSTDIR\python\pythonw.exe" enable=yes'
    ExecShellWait "runas" "$SYSDIR\cmd.exe" '/c "$1 delete rule name="${FW_RULE}" & $1 delete rule name=all dir=in program="$INSTDIR\python\pythonw.exe" & $2 profile=private,domain && $2 profile=public remoteip=localsubnet"' SW_HIDE
  ${EndIf}
SectionEnd

Function .onInit
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "Task String needs Windows 10 or 11 (64-bit)."
    Abort
  ${EndIf}
  SetShellVarContext current
  ; An update by itself keeps what was chosen: what is not there now was turned down or removed.
  ${If} ${Silent}
  ${AndIf} ${FileExists} "$INSTDIR\TaskBridge.exe"
    ${IfNot} ${FileExists} "$SMSTARTUP\Task String.lnk"
    ${AndIfNot} ${FileExists} "$SMSTARTUP\TaskBridge.lnk"
      !insertmacro UnselectSection ${SecStartup}
    ${EndIf}
    ${IfNot} ${FileExists} "$DESKTOP\Task String.lnk"
    ${AndIfNot} ${FileExists} "$DESKTOP\TaskBridge.lnk"
      !insertmacro UnselectSection ${SecDesktop}
    ${EndIf}
    nsExec::Exec '"$SYSDIR\schtasks.exe" /Query /TN "${TASK_NAME}"'
    Pop $0
    ${If} $0 != 0
      !insertmacro UnselectSection ${SecUnlock}
    ${EndIf}
  ${EndIf}
FunctionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecApp} "The Task String app with everything it needs, including the Android app for your phone."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecStartup} "Starts Task String in the background when you sign in to Windows."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecUnlock} "Opens your tasks when you unlock the PC or open the lid (adds a Task Scheduler entry)."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "A Task String icon on your desktop."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecFirewall} "Adds a Windows Firewall rule so devices on the same network can reach Task String on this PC. Windows asks for permission once."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

; ------------------------------------------------------------------ uninstall

Section "Uninstall"
  SetShellVarContext current
  !insertmacro StopHub
  Delete "$SMSTARTUP\Task String.lnk"
  Delete "$SMSTARTUP\TaskBridge.lnk"
  Delete "$DESKTOP\Task String.lnk"
  Delete "$DESKTOP\TaskBridge.lnk"
  Delete "$SMPROGRAMS\Task String.lnk"
  Delete "$SMPROGRAMS\TaskBridge.lnk"
  nsExec::Exec '"$SYSDIR\schtasks.exe" /Delete /TN "${TASK_NAME}" /F'
  Pop $0

  ${IfNot} ${Silent}
    nsExec::Exec '"$SYSDIR\netsh.exe" advfirewall firewall show rule name="${FW_RULE}"'
    Pop $0
    ${If} $0 == 0
      ExecShellWait "runas" "$SYSDIR\netsh.exe" 'advfirewall firewall delete rule name="${FW_RULE}"' SW_HIDE
    ${EndIf}
  ${EndIf}

  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\hub"
  RMDir /r "$INSTDIR\web"
  RMDir /r "$INSTDIR\python"
  RMDir /r "$INSTDIR\android"
  RMDir /r "$INSTDIR\docs"
  Delete "$INSTDIR\TaskBridge.exe"
  Delete "$INSTDIR\installed"
  Delete "$INSTDIR\README.md"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\CHANGELOG.md"
  Delete "$INSTDIR\THIRD_PARTY_NOTICES.md"
  Delete "$INSTDIR\Uninstall TaskBridge.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "Software\TaskBridge"

  ${IfNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Also delete your tasks and settings from this PC?$\r$\n$\r$\n$APPDATA\TaskBridge$\r$\n$\r$\nChoose No to keep them (they come back if you install Task String again)." IDNO keep_data
    RMDir /r "$APPDATA\TaskBridge"
    keep_data:
  ${EndIf}
SectionEnd
