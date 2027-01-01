# TaskBridge - Windows setup (no administrator rights needed)
#
# What this does:
#   1. Finds Python 3.8 or newer
#   2. Starts TaskBridge in the background when you sign in   (Startup folder)
#   3. Shows today's tasks when you unlock or wake the PC      (Task Scheduler, if allowed)
#   4. Adds a "TaskBridge" shortcut to your desktop
#   5. Starts TaskBridge now and opens it
#
# Undo everything with scripts\windows\uninstall.ps1 (or "Uninstall TaskBridge.bat")

$ErrorActionPreference = 'Stop'
$AppDir = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)   # project root (scripts\windows -> ..\..)
$Server = Join-Path $AppDir 'hub\server.py'
$Icon = Join-Path $AppDir 'web\icons\taskbridge.ico'
$TaskName = 'TaskBridge (show tasks on unlock)'

function Say([string]$msg, [string]$color = 'Gray') { Write-Host $msg -ForegroundColor $color }

Say ''
Say 'TaskBridge setup' 'Cyan'
Say '----------------' 'Cyan'

# ---- 1. Python ------------------------------------------------------------
# The Windows download includes its own Python in the "python" folder; otherwise use an installed one.
$py = $null
$bundled = Join-Path $AppDir 'python\python.exe'
if (Test-Path $bundled) { $py = $bundled }
$candidates = @(
    @{ Exe = 'py';      Pre = @('-3') },
    @{ Exe = 'python';  Pre = @() },
    @{ Exe = 'python3'; Pre = @() }
)
if (-not $py) {
    foreach ($c in $candidates) {
        $cmd = Get-Command $c.Exe -ErrorAction SilentlyContinue
        if (-not $cmd) { continue }
        $pyArgs = $c.Pre + @('-c', 'import sys; print(sys.executable if sys.version_info >= (3, 8) else 0)')
        try {
            $out = & $cmd.Source @pyArgs 2>$null | Select-Object -Last 1
            if ($LASTEXITCODE -eq 0 -and $out -and (Test-Path $out.Trim())) { $py = $out.Trim(); break }
        } catch { }
    }
}
if (-not $py) {
    Say 'Python 3 was not found.' 'Red'
    Say 'Install it from https://www.python.org/downloads/  (tick "Add python.exe to PATH"), then run this again.' 'Yellow'
    exit 1
}
$pyw = Join-Path (Split-Path $py) 'pythonw.exe'   # pythonw = runs without a black console window
if (-not (Test-Path $pyw)) { $pyw = $py }
Say "[ok] Python: $py" 'Green'

function New-Shortcut([string]$Path, [string]$Arguments, [string]$Description) {
    $ws = New-Object -ComObject WScript.Shell
    $s = $ws.CreateShortcut($Path)
    $s.TargetPath = $pyw
    $s.Arguments = $Arguments
    $s.WorkingDirectory = $AppDir
    if (Test-Path $Icon) { $s.IconLocation = $Icon }
    $s.Description = $Description
    $s.Save()
}

# ---- 2. Start at sign-in --------------------------------------------------
$startup = [Environment]::GetFolderPath('Startup')
New-Shortcut (Join-Path $startup 'TaskBridge.lnk') "`"$Server`" --detach" 'Starts TaskBridge and shows today''s tasks'
Say '[ok] TaskBridge starts automatically when you sign in.' 'Green'

# ---- 3. Show tasks on unlock / wake ---------------------------------------
try {
    $user = "$env:USERDOMAIN\$env:USERNAME"
    $ns = 'Root/Microsoft/Windows/TaskScheduler'
    $unlockClass = Get-CimClass -Namespace $ns -ClassName 'MSFT_TaskSessionStateChangeTrigger'
    $unlock = New-CimInstance -CimClass $unlockClass -ClientOnly -Property @{ StateChange = [uint32]8; UserId = $user; Enabled = $true }
    $eventClass = Get-CimClass -Namespace $ns -ClassName 'MSFT_TaskEventTrigger'
    $wakeQuery = '<QueryList><Query Id="0" Path="System"><Select Path="System">' +
                 '*[System[Provider[@Name=''Microsoft-Windows-Power-Troubleshooter''] and EventID=1]]' +
                 '</Select></Query></QueryList>'
    $wake = New-CimInstance -CimClass $eventClass -ClientOnly -Property @{ Enabled = $true; Subscription = $wakeQuery }

    $action = New-ScheduledTaskAction -Execute $pyw -Argument "`"$Server`" --detach" -WorkingDirectory $AppDir
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger @($unlock, $wake) -Settings $settings `
        -Principal $principal -Description 'Shows your TaskBridge tasks when you unlock or wake this PC.' -Force | Out-Null
    Say '[ok] Your tasks also show up when you unlock the PC or open the lid.' 'Green'
} catch {
    Say "[skip] Could not add the 'show on unlock' task: $($_.Exception.Message)" 'Yellow'
    Say '       TaskBridge still opens when you sign in. To add it, run this installer as Administrator.' 'Yellow'
}

# ---- 4. Desktop shortcut --------------------------------------------------
$desktop = [Environment]::GetFolderPath('Desktop')
New-Shortcut (Join-Path $desktop 'TaskBridge.lnk') "`"$Server`" --detach --open" 'Open TaskBridge'
Say '[ok] Desktop shortcut "TaskBridge" created.' 'Green'

# ---- 5. Start now ---------------------------------------------------------
Start-Process -FilePath $pyw -ArgumentList @("`"$Server`"", '--detach', '--open') -WorkingDirectory $AppDir
Start-Sleep -Seconds 4
Say ''
& $py $Server --info
Say ''
Say 'If Windows asks whether Python may use the network: allow it on PRIVATE networks only.' 'Yellow'
Say 'Then on your phone: TaskBridge -> Settings -> Connect a phone -> scan the QR code.' 'Cyan'
