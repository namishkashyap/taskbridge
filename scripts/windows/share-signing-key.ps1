# Run this once on your own PC. It gives GitHub the key that signs the Android app, so that the releases made there
# can update the app on your phone. GitHub keeps it as an encrypted secret; it is not shown here or anywhere else.
# Needs the GitHub CLI, signed in (gh auth login).
$ErrorActionPreference = 'Stop'
$OutputEncoding = New-Object Text.ASCIIEncoding      # no invisible mark in front of the key
Set-Location (Join-Path $PSScriptRoot '..\..')
$key = 'android\signing\release.jks'
$props = 'android\signing\release.properties'
if (-not (Test-Path $key) -or -not (Test-Path $props)) { Write-Host 'There is no signing key in android\signing.'; exit 1 }
$password = (Get-Content $props | Where-Object { $_ -like 'password=*' } | Select-Object -First 1).Substring(9)
function Stop-Here($why) { Write-Host "NOT done: $why" -ForegroundColor Red; exit 1 }
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Stop-Here 'the GitHub CLI (gh) is not installed.' }
[Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path $key))) | gh secret set ANDROID_KEYSTORE_B64
if ($LASTEXITCODE) { Stop-Here 'GitHub did not take the key. Is gh signed in (gh auth status)?' }
$password | gh secret set ANDROID_KEYSTORE_PASSWORD
if ($LASTEXITCODE) { Stop-Here 'GitHub did not take the password.' }
Write-Host 'Done. GitHub can now make versions that your phone accepts.' -ForegroundColor Green
