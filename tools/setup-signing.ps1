# One-time signing setup for this PC. See SIGNING.md.
#
# Copies the shared signing keystore + its properties into
#   %USERPROFILE%\.daily-tracker-signing\
# points DAILY_TRACKER_SIGNING_DIR (user scope) at it, and verifies the
# fingerprint. Run this once per PC; after that every build on this
# machine signs with the same key as every other PC.
#
#   powershell -ExecutionPolicy Bypass -File tools\setup-signing.ps1
#   powershell -ExecutionPolicy Bypass -File tools\setup-signing.ps1 -SourceDir E:\usb-signing

param([string]$SourceDir = '')

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$canonical = Join-Path $env:USERPROFILE '.daily-tracker-signing'
$keystoreName = 'daily-tracker.keystore'
$propsName = 'keystore.properties'

function Find-Keytool {
    if ($env:JAVA_HOME -and (Test-Path "$env:JAVA_HOME\bin\keytool.exe")) { return "$env:JAVA_HOME\bin\keytool.exe" }
    $found = Get-ChildItem (Join-Path $env:USERPROFILE 'jdk-21') -Directory -ErrorAction SilentlyContinue |
        ForEach-Object { Join-Path $_.FullName 'bin\keytool.exe' } |
        Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($found) { return $found }
    $cmd = Get-Command keytool -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

function Read-Props([string]$path) {
    $props = @{}
    foreach ($line in Get-Content $path) {
        if ($line -match '^\s*([^#=]+?)\s*=\s*(.*)\s*$') { $props[$matches[1].Trim()] = $matches[2].Trim() }
    }
    return $props
}

function Resolve-StoreFile($propsDir, $storeFile) {
    if ([IO.Path]::IsPathRooted($storeFile) -and (Test-Path $storeFile)) { return $storeFile }
    foreach ($candidate in @(
        (Join-Path $propsDir $storeFile),
        (Join-Path $propsDir "app\$storeFile"),
        (Join-Path $repoRoot "personal\android\app\$storeFile"),
        (Join-Path $repoRoot "sale\android\app\$storeFile")
    )) {
        if (Test-Path $candidate) { return (Resolve-Path $candidate).Path }
    }
    return $null
}

# --- locate the source keystore --------------------------------------
if (-not $SourceDir) {
    foreach ($candidate in @(
        (Join-Path $repoRoot 'personal\android'),
        (Join-Path $repoRoot 'sale\android'),
        $canonical
    )) {
        if (Test-Path (Join-Path $candidate $propsName)) { $SourceDir = $candidate; break }
    }
}
if (-not $SourceDir -or -not (Test-Path (Join-Path $SourceDir $propsName))) {
    throw @"
No signing properties found. Copy daily-tracker.keystore and
keystore.properties from the personal PC (USB stick / private folder,
never git) into a folder, then re-run:
  powershell -ExecutionPolicy Bypass -File tools\setup-signing.ps1 -SourceDir <that-folder>
"@
}

$sourceProps = Join-Path $SourceDir $propsName
$props = Read-Props $sourceProps
$sourceKeystore = Resolve-StoreFile $SourceDir $props['storeFile']
if (-not $sourceKeystore) { throw "Keystore listed in $sourceProps not found (storeFile=$($props['storeFile']))." }

# --- install into the canonical folder --------------------------------
New-Item -ItemType Directory -Path $canonical -Force | Out-Null
$targetKeystore = Join-Path $canonical $keystoreName
Copy-Item $sourceKeystore $targetKeystore -Force

# Forward slashes: Java .properties treats backslashes as escapes.
$storeFileValue = $targetKeystore -replace '\\', '/'
$lines = @(
    "storeFile=$storeFileValue",
    "storePassword=$($props['storePassword'])",
    "keyAlias=$($props['keyAlias'])",
    "keyPassword=$($props['keyPassword'])"
)
$lines | Set-Content (Join-Path $canonical $propsName) -Encoding ASCII

# Permanent for this user (new shells pick it up; builds in this session
# get it immediately too).
[Environment]::SetEnvironmentVariable('DAILY_TRACKER_SIGNING_DIR', $canonical, 'User')
$env:DAILY_TRACKER_SIGNING_DIR = $canonical

Write-Host "Signing dir: $canonical"
Write-Host "DAILY_TRACKER_SIGNING_DIR set (User). New terminals pick it up automatically."

# --- verify ------------------------------------------------------------
$keytool = Find-Keytool
if (-not $keytool) {
    Write-Warning 'keytool not found - fingerprint not verified. Run tools\verify-signing.ps1 after installing JDK 21.'
    exit 0
}
& $keytool -list -v -keystore $targetKeystore -alias $props['keyAlias'] `
    -storepass $props['storePassword'] -keypass $props['keyPassword'] 2>&1 |
    Select-String -Pattern 'SHA1:|SHA256:' | ForEach-Object { $_.Line.Trim() }
Write-Host 'Expected SHA-1  : EA:2F:DE:F3:54:83:D6:A1:DA:5B:75:C1:DA:09:64:FB:E6:0E:C2:1E'
Write-Host 'If that differs, this is the wrong keystore - do not build releases with it.'
