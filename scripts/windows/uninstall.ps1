# TaskBridge - remove the Windows auto-start pieces. Your tasks (the data folder) are NOT deleted.
$AppDir = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)   # project root (scripts\windows -> ..\..)
$Server = Join-Path $AppDir 'hub\server.py'

Remove-Item (Join-Path ([Environment]::GetFolderPath('Startup')) 'TaskBridge.lnk') -ErrorAction SilentlyContinue
Remove-Item (Join-Path ([Environment]::GetFolderPath('Desktop')) 'TaskBridge.lnk') -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName 'TaskBridge (show tasks on unlock)' -Confirm:$false -ErrorAction SilentlyContinue

# Stop the running hub (only processes running this copy of hub\server.py)
Get-CimInstance Win32_Process -Filter "Name like 'python%'" |
    Where-Object { $_.CommandLine -and $_.CommandLine -like "*$Server*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

Write-Host 'TaskBridge auto-start removed. Your tasks are still in the data folder.' -ForegroundColor Green
