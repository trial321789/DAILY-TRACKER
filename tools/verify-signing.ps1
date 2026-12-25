# Verify that this PC will sign with the shared release key.
# Exit 0 = OK, 1 = wrong key, 2 = not set up yet. See SIGNING.md.

$dir = $env:DAILY_TRACKER_SIGNING_DIR
if (-not $dir) { $dir = [Environment]::GetEnvironmentVariable('DAILY_TRACKER_SIGNING_DIR', 'User') }
if (-not $dir) { $dir = Join-Path $env:USERPROFILE '.daily-tracker-signing' }

$propsPath = Join-Path $dir 'keystore.properties'
if (-not (Test-Path $propsPath)) {
    Write-Host "NOT SET UP: no signing properties at $propsPath"
    Write-Host 'Run tools\setup-signing.ps1 once (see SIGNING.md).'
    exit 2
}

$props = @{}
foreach ($line in Get-Content $propsPath) {
    if ($line -match '^\s*([^#=]+?)\s*=\s*(.*)\s*$') { $props[$matches[1].Trim()] = $matches[2].Trim() }
}
$keystore = $props['storeFile']
if (-not $keystore -or -not (Test-Path $keystore)) {
    Write-Host "MISSING KEYSTORE: $keystore"
    exit 2
}

$keytool = $null
if ($env:JAVA_HOME -and (Test-Path "$env:JAVA_HOME\bin\keytool.exe")) { $keytool = "$env:JAVA_HOME\bin\keytool.exe" }
else {
    $keytool = Get-ChildItem (Join-Path $env:USERPROFILE 'jdk-21') -Directory -ErrorAction SilentlyContinue |
        ForEach-Object { Join-Path $_.FullName 'bin\keytool.exe' } |
        Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $keytool) { $keytool = 'keytool' }

$out = & $keytool -list -v -keystore $keystore -alias $props['keyAlias'] `
    -storepass $props['storePassword'] -keypass $props['keyPassword'] 2>&1 |
    Out-String -Width 500
$sha1 = (($out -split "`n" | Where-Object { $_ -match 'SHA1:' } | Select-Object -First 1) -replace '.*SHA1:\s*', '').Trim()
$sha256 = (($out -split "`n" | Where-Object { $_ -match 'SHA256:' } | Select-Object -First 1) -replace '.*SHA256:\s*', '').Trim()

$expectedSha1 = '32:92:DA:43:9F:69:23:15:A6:90:16:D4:32:5A:B9:88:78:C2:3C:7E'
Write-Host "Signing dir : $dir"
Write-Host "Keystore    : $keystore"
Write-Host "SHA-1       : $sha1"
Write-Host "SHA-256     : $sha256"

if ($sha1 -ne $expectedSha1) {
    Write-Host "MISMATCH: expected SHA-1 $expectedSha1"
    Write-Host 'This PC would sign updates the phone refuses. Re-run tools\setup-signing.ps1 with the correct keystore.'
    exit 1
}
Write-Host 'OK: this PC signs with the shared release key.'
exit 0
