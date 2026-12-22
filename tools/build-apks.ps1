# Build both APKs from the one Android project.
#
#   artifacts/daily-tracker.apk       personal  (com.lifeos.tracker)
#   artifacts/daily-tracker-sale.apk  sale      (com.lifeos.tracker.sale)
#
# The sale APK has its own applicationId, so both can be installed on
# the same phone. Both are signed with the local key (debug key when the
# personal keystore is absent).

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# ── tools ────────────────────────────────────────────────────────
$jdk = $env:JAVA_HOME
if (-not $jdk -or -not (Test-Path "$jdk\bin\java.exe")) {
    $candidates = @()
    Get-ChildItem "$env:USERPROFILE\jdk-21" -Directory -ErrorAction SilentlyContinue |
        ForEach-Object { $candidates += $_.FullName }
    $jdk = $candidates | Where-Object { Test-Path "$_\bin\java.exe" } | Select-Object -First 1
}
if (-not $jdk) { throw 'No JDK 21 found. Set JAVA_HOME to a JDK 21.' }

$sdk = $env:ANDROID_HOME
if (-not $sdk) { $sdk = "$env:LOCALAPPDATA\Android\Sdk" }
if (-not (Test-Path $sdk)) { throw "Android SDK not found at $sdk" }

$env:JAVA_HOME = $jdk
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk

New-Item -ItemType Directory -Path artifacts -Force | Out-Null

function Build-Apk([string]$flavor, [string]$suffix, [string]$output) {
    Write-Host "== $flavor =="

    if ($flavor -eq 'sale') { node tools/build-web.mjs --flavor sale }
    else { node tools/build-web.mjs }
    if ($LASTEXITCODE -ne 0) { throw 'web build failed' }

    & '.\node_modules\.bin\cap.cmd' sync android
    if ($LASTEXITCODE -ne 0) { throw 'cap sync failed' }

    Push-Location android
    try {
        if ($suffix) {
            & '.\gradlew.bat' assembleDebug --no-daemon --max-workers=2 "-PappIdSuffix=$suffix"
        } else {
            & '.\gradlew.bat' assembleDebug --no-daemon --max-workers=2
        }
        if ($LASTEXITCODE -ne 0) { throw 'gradle failed' }
    } finally {
        Pop-Location
    }

    Copy-Item 'android\app\build\outputs\apk\debug\app-debug.apk' "artifacts\$output" -Force
    Write-Host "-> artifacts\$output"
}

Build-Apk 'personal' '' 'daily-tracker.apk'
Build-Apk 'sale' '.sale' 'daily-tracker-sale.apk'

# Leave the project synced with the personal flavor.
node tools/build-web.mjs
& '.\node_modules\.bin\cap.cmd' sync android
