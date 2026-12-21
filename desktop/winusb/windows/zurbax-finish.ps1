# Zurbax: finishes a Windows installed from a stick made by Zurbax "Make a
# Windows USB". Runs with administrator rights at each sign-in (a task that
# zurbax-first-sign-in.ps1 sets up) until it has all worked, then removes
# itself. Log: %LOCALAPPDATA%\zurbax-finish.log
#   -Clean 1  Windows' extra apps removed; no ads, Copilot, Recall, widgets
#             or telemetry (Xbox, the Store, Photos, Paint and the other
#             useful apps stay)
#   -Look 1   the Zurbax look's apps, from winget: Seelen UI (a dock and a
#             menu bar), Flow Launcher (Spotlight-style search, Alt+Space)
#             and QuickLook (a file preview on the space bar)
param([int]$Look = 1, [int]$Clean = 1)
$ErrorActionPreference = 'SilentlyContinue'
Start-Transcript -Path "$env:LOCALAPPDATA\zurbax-finish.log" -Append | Out-Null

function Set-Reg([string]$Path, [string]$Name, $Value, [string]$Type = 'DWord') {
    if (-not (Test-Path $Path)) { New-Item -Path $Path -Force | Out-Null }
    New-ItemProperty -Path $Path -Name $Name -Value $Value -PropertyType $Type -Force | Out-Null
}

if ($Clean) {
    $extras = 'Clipchamp.Clipchamp', 'Microsoft.BingNews', 'Microsoft.BingSearch', 'Microsoft.Copilot',
              'Microsoft.Windows.Ai.Copilot.Provider', 'Microsoft.GetHelp', 'Microsoft.Getstarted',
              'Microsoft.MicrosoftOfficeHub', 'Microsoft.MicrosoftSolitaireCollection', 'Microsoft.OutlookForWindows',
              'Microsoft.People', 'Microsoft.PowerAutomateDesktop', 'Microsoft.Todos', 'Microsoft.WindowsFeedbackHub',
              'Microsoft.WindowsMaps', 'Microsoft.ZuneVideo', 'Microsoft.549981C3F5F10', 'Microsoft.Windows.DevHome',
              'MicrosoftCorporationII.MicrosoftFamily', 'MicrosoftTeams', 'MSTeams', 'Microsoft.YourPhone'
    foreach ($e in $extras) {
        Get-AppxPackage -Name $e -AllUsers | Remove-AppxPackage -AllUsers
        Get-AppxProvisionedPackage -Online | Where-Object DisplayName -eq $e | Remove-AppxProvisionedPackage -Online | Out-Null
    }
    # the whole computer (Windows Setup set most of these already)
    Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\CloudContent' 'DisableWindowsConsumerFeatures' 1
    Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\DataCollection' 'AllowTelemetry' 0
    Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsCopilot' 'TurnOffWindowsCopilot' 1
    Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsAI' 'DisableAIDataAnalysis' 1
    Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Dsh' 'AllowNewsAndInterests' 0
    Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\AdvertisingInfo' 'DisabledByGroupPolicy' 1
}

if ($Look) {
    # winget arrives in the background after the first sign-in; wait for it and the internet
    $ready = $false
    for ($i = 0; $i -lt 90; $i++) {
        if ($i -eq 6 -and -not (Get-Command winget -ErrorAction SilentlyContinue)) {
            Add-AppxPackage -RegisterByFamilyName -MainPackage Microsoft.DesktopAppInstaller_8wekyb3d8bbwe
        }
        $online = $false
        try { Invoke-WebRequest -Uri 'https://cdn.winget.microsoft.com/cache/source.msix' -Method Head -UseBasicParsing -TimeoutSec 10 | Out-Null; $online = $true } catch {}
        if ($online -and (Get-Command winget -ErrorAction SilentlyContinue)) { $ready = $true; break }
        Start-Sleep -Seconds 10
    }
    if (-not $ready) { Write-Output 'no internet or winget yet: next sign-in'; Stop-Transcript | Out-Null; exit 1 }

    $apps = [ordered]@{ 'Seelen.SeelenUI' = 'Seelen UI'; 'Flow-Launcher.Flow-Launcher' = 'Flow Launcher'; 'QL-Win.QuickLook' = 'QuickLook' }
    $all = $true
    foreach ($id in $apps.Keys) {
        winget list --id $id -e --accept-source-agreements --disable-interactivity | Out-Null
        if ($LASTEXITCODE -ne 0) {
            winget install --id $id -e --silent --accept-package-agreements --accept-source-agreements --disable-interactivity
            if ($LASTEXITCODE -ne 0) { Write-Output "couldn't install $id ($LASTEXITCODE)"; $all = $false; continue }
        }
        # start it now; from here on it starts by itself
        $app = Get-StartApps | Where-Object { $_.Name -like "$($apps[$id])*" } | Select-Object -First 1
        if ($app) { Start-Process "shell:AppsFolder\$($app.AppID)" }
    }
    if (-not $all) { Stop-Transcript | Out-Null; exit 1 }   # the rest at the next sign-in
}

Unregister-ScheduledTask -TaskName 'Zurbax finish' -Confirm:$false
Write-Output 'all done'
Stop-Transcript | Out-Null
