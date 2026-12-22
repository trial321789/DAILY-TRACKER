# One-shot release: bump -> build -> push code -> publish APK -> delete old release.
#
#   powershell -ExecutionPolicy Bypass -File tools/release.ps1 -Message "feat(...): ..."
#
# Requires: node, the android SDK (ANDROID_HOME or %LOCALAPPDATA%\Android\Sdk),
# a JDK 21 (JAVA_HOME, or the known local paths), and a stored GitHub
# credential (Git Credential Manager).

param(
    [string]$Message = 'release: build and publish',
    [string]$Notes = '',
    [switch]$NoBump
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# ── tools ────────────────────────────────────────────────────────
$git = (Get-Command git -ErrorAction SilentlyContinue).Source
if (-not $git) { $git = 'C:\Users\ADMIN\AppData\Local\Programs\Git\cmd\git.exe' }
if (-not (Test-Path $git)) { throw 'git not found' }

$jdk = $env:JAVA_HOME
if (-not $jdk -or -not (Test-Path "$jdk\bin\java.exe")) {
    $jdk = @(
        'C:\Users\ADMIN\AppData\Local\Temp\opencode\jdk',
        "$env:USERPROFILE\jdk-21\jdk-21.0.13.1+2",
        'C:\Program Files\Android\Android Studio\jbr'
    ) | Where-Object { Test-Path "$_\bin\java.exe" } | Select-Object -First 1
}
if (-not $jdk) { throw 'No JDK found. Set JAVA_HOME to a JDK 21.' }

$sdk = $env:ANDROID_HOME
if (-not $sdk) { $sdk = "$env:LOCALAPPDATA\Android\Sdk" }
if (-not (Test-Path $sdk)) { throw "Android SDK not found at $sdk" }

# ── version bump ────────────────────────────────────────────────
$gradlePath = 'android/app/build.gradle'
$gradle = Get-Content $gradlePath -Raw
$code = [int]([regex]::Match($gradle, 'versionCode\s+(\d+)')).Groups[1].Value
$name = [regex]::Match($gradle, 'versionName\s+"([^"]+)"').Groups[1].Value

if (-not $NoBump) {
    $code++
    $parts = $name.Split('.')
    $parts[$parts.Length - 1] = [string]([int]$parts[$parts.Length - 1] + 1)
    $name = $parts -join '.'
    $gradle = $gradle -replace "versionCode\s+\d+", "versionCode $code"
    $gradle = $gradle -replace 'versionName\s+"[^"]+"', "versionName `"$name`""
    Set-Content $gradlePath $gradle
}

$manifest = Get-Content version.json -Raw | ConvertFrom-Json
$manifest.versionCode = $code
$manifest.versionName = $name
if ($Notes) { $manifest.notes = $Notes }
$manifest | ConvertTo-Json | Set-Content version.json

Write-Host "== Releasing v$name (versionCode $code) =="

# ── build ──────────────────────────────────────────────────────
node tools/build-web.mjs
& '.\node_modules\.bin\cap.cmd' sync android

Push-Location android
$env:JAVA_HOME = $jdk
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
& '.\gradlew.bat' assembleDebug --no-daemon --max-workers=2
$buildExit = $LASTEXITCODE
Pop-Location
if ($buildExit -ne 0) { throw 'Gradle build failed' }

$apk = Join-Path $root 'android/app/build/outputs/apk/debug/app-debug.apk'
if (-not (Test-Path $apk)) { throw "APK missing: $apk" }

# ── push the source ────────────────────────────────────────────
& $git add -A
& $git commit -m $Message
if ($LASTEXITCODE -ne 0) { Write-Host 'Nothing new to commit' }

$env:GCM_INTERACTIVE = 'never'
$env:GIT_TERMINAL_PROMPT = '0'
& $git push origin main
if ($LASTEXITCODE -ne 0) { throw 'git push failed' }

# ── publish the APK, drop the old releases ─────────────────────
$cred = "protocol=https`nhost=github.com`n`n" | & $git credential fill 2>$null
$token = (($cred | Where-Object { $_ -match '^password=' }) -replace '^password=', '').Trim()
if (-not $token) { throw 'No stored GitHub credential' }

$headers = @{
    Authorization = "Bearer $token"
    'User-Agent' = 'daily-tracker'
    Accept = 'application/vnd.github+json'
}
$releasesUrl = 'https://api.github.com/repos/trial321789/DAILY-TRACKER/releases'
$tag = "apk-$code"

$releases = Invoke-RestMethod -Uri $releasesUrl -Headers $headers
$existing = $releases | Where-Object { $_.tag_name -eq $tag }

if (-not $existing) {
    $body = @{
        tag_name = $tag
        name = "Daily Tracker APK v$name"
        body = $manifest.notes
        draft = $false
        prerelease = $false
    } | ConvertTo-Json

    $release = Invoke-RestMethod -Method Post -Uri $releasesUrl -Headers $headers `
        -Body $body -ContentType 'application/json'
    $upload = ($release.upload_url -replace '\{\?name,label\}', '?name=lifeos.apk')
    Invoke-RestMethod -Method Post -Uri $upload -Headers $headers `
        -ContentType 'application/vnd.android.package-archive' -InFile $apk | Out-Null
    Write-Host "Published release $tag with lifeos.apk"
}

$releases = Invoke-RestMethod -Uri $releasesUrl -Headers $headers
foreach ($release in $releases) {
    if ($release.tag_name -eq $tag) { continue }
    Invoke-RestMethod -Method Delete -Uri "$releasesUrl/$($release.id)" -Headers $headers
    try {
        Invoke-RestMethod -Method Delete `
            -Uri "https://api.github.com/repos/trial321789/DAILY-TRACKER/git/refs/tags/$($release.tag_name)" `
            -Headers $headers
    } catch { }
    Write-Host "Deleted old release $($release.tag_name)"
}

Write-Host "== Done: v$name ($tag) pushed and published =="
