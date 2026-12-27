; DMR-Personel — Windows installer (Inno Setup 6)
; Build: installer\build.ps1   (ISCC.exe /DAppVersion=<sürüm> Dmr-Personel.iss)
#ifndef AppVersion
  #define AppVersion "2.2.0"
#endif

[Setup]
AppId={{D4B03A8C-6C2E-4B5A-9A8E-4D7F2B5C6A10}
AppName=DMR-Personel
AppVersion={#AppVersion}
AppVerName=DMR-Personel {#AppVersion}
AppPublisher=DMR
AppPublisherURL=https://github.com/msdemir79/DMR-Personel
AppSupportURL=https://github.com/msdemir79/DMR-Personel/issues
AppUpdatesURL=https://github.com/msdemir79/DMR-Personel/releases
AppCopyright=DMR-Personel
VersionInfoVersion={#AppVersion}.0
VersionInfoProductName=DMR-Personel
VersionInfoDescription=DMR-Personel Kurulum
VersionInfoCompany=DMR
DefaultDirName={localappdata}\Programs\DMR-Personel
DefaultGroupName=DMR-Personel
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
UsePreviousAppDir=yes
UsePreviousGroup=yes
AllowNoIcons=yes
OutputDir=..\dist
OutputBaseFilename=DMR-Personel-Setup-{#AppVersion}
SetupIconFile=DMR-Personel.ico
UninstallDisplayIcon={app}\DMR-Personel.exe
Compression=lzma2/ultra64
SolidCompression=yes
LZMAUseSeparateProcess=yes
WizardStyle=modern
ShowLanguageDialog=no
CloseApplications=yes
RestartApplications=no
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
DisableWelcomePage=no

[Languages]
Name: "turkish"; MessagesFile: "compiler:Languages\Turkish.isl"

[Tasks]
Name: "desktopicon"; Description: "Masaüstünde kısayol oluştur"; GroupDescription: "Ek görevler:"; Flags: checkedonce
Name: "autostart"; Description: "Windows açılışında arka planda başlat (sistem tepsisinde çalışır)"; GroupDescription: "Ek görevler:"; Flags: unchecked

[Files]
Source: "..\dist\stage\app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Dirs]
Name: "{localappdata}\DMR-Personel\data"; Flags: uninsneveruninstall
Name: "{localappdata}\DMR-Personel\logs"; Flags: uninsneveruninstall

[Icons]
Name: "{group}\DMR-Personel"; Filename: "{app}\DMR-Personel.exe"; Comment: "DMR-Personel'i başlat"
Name: "{group}\Veri Klasörünü Aç"; Filename: "{app}\DMR-Personel.exe"; Parameters: "--open-data"; Comment: "Veritabanı ve yedek dosyalarını aç"
Name: "{group}\Kullanım Kılavuzu"; Filename: "{app}\README.md"
Name: "{group}\DMR-Personel'yi Kaldır"; Filename: "{uninstallexe}"
Name: "{autodesktop}\DMR-Personel"; Filename: "{app}\DMR-Personel.exe"; Comment: "DMR-Personel'i başlat"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "DMR-Personel"; ValueData: """{app}\DMR-Personel.exe"" --background"; Flags: uninsdeletevalue; Tasks: autostart

[Run]
Filename: "{app}\DMR-Personel.exe"; Description: "DMR-Personel'i şimdi başlat"; Flags: nowait postinstall skipifsilent
