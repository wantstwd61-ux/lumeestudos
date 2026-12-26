Unicode true
Name "Lume Estudos"
OutFile "Instalar-Lume.exe"
InstallDir "$LOCALAPPDATA\Programs\LumeEstudos"
RequestExecutionLevel user
!include MUI2.nsh
!define MUI_ICON "Lume.ico"
!define MUI_UNICON "Lume.ico"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Lume.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"
Section
SetOutPath "$INSTDIR"
File Lume.exe
File Lume.ico
File Manual.txt
CreateShortcut "$DESKTOP\Lume Estudos.lnk" "$INSTDIR\Lume.exe" "" "$INSTDIR\Lume.ico"
CreateShortcut "$SMPROGRAMS\Lume Estudos.lnk" "$INSTDIR\Lume.exe" "" "$INSTDIR\Lume.ico"
WriteUninstaller "$INSTDIR\Desinstalar.exe"
WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LumeEstudos" "DisplayName" "Lume Estudos"
WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LumeEstudos" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
SectionEnd
Section "Uninstall"
Delete "$DESKTOP\Lume Estudos.lnk"
Delete "$SMPROGRAMS\Lume Estudos.lnk"
Delete "$INSTDIR\Manual.txt"
Delete "$INSTDIR\Lume.exe"
Delete "$INSTDIR\Lume.ico"
Delete "$INSTDIR\Desinstalar.exe"
RMDir "$INSTDIR"
DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LumeEstudos"
SectionEnd
