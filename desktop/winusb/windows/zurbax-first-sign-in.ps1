# Zurbax: runs once, at the first sign-in to a Windows installed from a stick
# made by Zurbax "Make a Windows USB" (its setup answer file starts it).
# The look for this account right away; then the rest (Windows' extra apps
# removed, the dock, menu bar, Spotlight-style search and Quick Look
# installed) as a task with administrator rights that runs at each sign-in
# until it has finished, since that part needs the internet.
param([int]$Look = 1, [int]$Clean = 1)
$ErrorActionPreference = 'SilentlyContinue'
$dir = 'C:\Windows\Setup\Scripts'
Start-Transcript -Path "$env:LOCALAPPDATA\zurbax-first-sign-in.log" -Append | Out-Null

function Set-Reg([string]$Path, [string]$Name, $Value, [string]$Type = 'DWord') {
    if (-not (Test-Path $Path)) { New-Item -Path $Path -Force | Out-Null }
    New-ItemProperty -Path $Path -Name $Name -Value $Value -PropertyType $Type -Force | Out-Null
}

if ($Look) {
    # dark and see-through, with the Zurbax red (#E5302A; Windows keeps it as 0xAABBGGRR)
    $p = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
    Set-Reg $p 'AppsUseLightTheme' 0
    Set-Reg $p 'SystemUsesLightTheme' 0
    Set-Reg $p 'EnableTransparency' 1
    Set-Reg $p 'ColorPrevalence' 0
    Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Accent' 'AccentColorMenu' 0xFF2A30E5
    Set-Reg 'HKCU:\Software\Microsoft\Windows\DWM' 'AccentColor' 0xFF2A30E5
    Set-Reg 'HKCU:\Software\Microsoft\Windows\DWM' 'ColorPrevalence' 0

    # a calm taskbar: centred, no search box, Task View, widgets or Copilot
    # (the Zurbax dock takes its place once it is installed)
    $a = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
    Set-Reg $a 'TaskbarAl' 1
    Set-Reg $a 'ShowTaskViewButton' 0
    Set-Reg $a 'ShowCopilotButton' 0
    Set-Reg $a 'TaskbarMn' 0
    Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Search' 'SearchboxTaskbarMode' 0
    # Explorer like a file manager for grown-ups: extensions shown, opens on This PC
    Set-Reg $a 'HideFileExt' 0
    Set-Reg $a 'LaunchTo' 1

    # the Zurbax wallpaper: the dot grid with the Zurbax mark
    $wall = "$dir\zurbax-wallpaper.png"
    if (Test-Path $wall) {
        Set-Reg 'HKCU:\Control Panel\Desktop' 'WallpaperStyle' '10' 'String'
        Set-Reg 'HKCU:\Control Panel\Desktop' 'TileWallpaper' '0' 'String'
        Add-Type -Namespace Zurbax -Name Wall -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)]
public static extern int SystemParametersInfo(int action, int param, string value, int flags);
'@
        [Zurbax.Wall]::SystemParametersInfo(20, 0, $wall, 3) | Out-Null
    }
}

if ($Clean) {
    # this account: no tips, suggested apps, ads in Start or Bing in search
    $c = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager'
    foreach ($n in 'SubscribedContent-338388Enabled', 'SubscribedContent-338389Enabled', 'SubscribedContent-353694Enabled',
                   'SubscribedContent-353696Enabled', 'SubscribedContent-310093Enabled', 'SystemPaneSuggestionsEnabled',
                   'SilentInstalledAppsEnabled', 'SoftLandingEnabled', 'PreInstalledAppsEnabled', 'OemPreInstalledAppsEnabled') {
        Set-Reg $c $n 0
    }
    Set-Reg 'HKCU:\Software\Policies\Microsoft\Windows\Explorer' 'DisableSearchBoxSuggestions' 1
    Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced' 'Start_IrisRecommendations' 0
    Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Privacy' 'TailoredExperiencesWithDiagnosticDataEnabled' 0
    Set-Reg 'HKCU:\Software\Microsoft\Windows\CurrentVersion\AdvertisingInfo' 'Enabled' 0
}

# the rest, with administrator rights, at each sign-in until it has all worked
$who = "$env:USERDOMAIN\$env:USERNAME"
$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$dir\zurbax-finish.ps1`" -Look $Look -Clean $Clean"
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $who
$principal = New-ScheduledTaskPrincipal -UserId $who -RunLevel Highest -LogonType Interactive
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2)
Register-ScheduledTask -TaskName 'Zurbax finish' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName 'Zurbax finish'

# show the new look now
Stop-Process -Name explorer -Force
Stop-Transcript | Out-Null
