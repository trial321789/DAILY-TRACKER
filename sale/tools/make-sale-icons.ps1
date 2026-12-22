# Regenerate the sale app's icons: PWA icons (src/ui) and the Android
# launcher mipmaps, in the sale's green palette so it can never be
# mistaken for the personal (blue) app.
#
#   powershell -ExecutionPolicy Bypass -File sale/tools/make-sale-icons.ps1

Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$uiDir = Join-Path $root 'src/ui'
$resDir = Join-Path $root 'android/app/src/main/res'

$bg = [System.Drawing.ColorTranslator]::FromHtml('#052e16')
$accent = [System.Drawing.ColorTranslator]::FromHtml('#22c55e')
$accentSoft = [System.Drawing.ColorTranslator]::FromHtml('#bbf7d0')
$white = [System.Drawing.Color]::White
$pageColor = [System.Drawing.ColorTranslator]::FromHtml('#0f172a')

function New-RoundedRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $path.AddArc($x, $y, $d, $d, 180, 90)
    $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    return $path
}

function New-Icon([int]$size) {
    $bmp = New-Object System.Drawing.Bitmap(512, 512)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear($bg)

    $body = New-RoundedRect 126 158 260 232 30
    $g.FillPath((New-Object System.Drawing.SolidBrush($accent)), $body)

    $page = New-RoundedRect 150 214 212 152 14
    $g.FillPath((New-Object System.Drawing.SolidBrush($pageColor)), $page)

    $ringBrush = New-Object System.Drawing.SolidBrush($white)
    foreach ($x in 186, 302) {
        $g.FillPath($ringBrush, (New-RoundedRect $x 122 24 64 12))
    }

    $dotBrush = New-Object System.Drawing.SolidBrush($accentSoft)
    $pen = New-Object System.Drawing.Pen($accentSoft, 16)
    $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    foreach ($y in 254, 292, 330) {
        $g.FillEllipse($dotBrush, 178, ($y - 8), 16, 16)
        $g.DrawLine($pen, 212, $y, 318, $y)
    }
    $g.Dispose()

    if ($size -eq 512) { return $bmp }

    $scaled = New-Object System.Drawing.Bitmap($size, $size)
    $sg = [System.Drawing.Graphics]::FromImage($scaled)
    $sg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $sg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $sg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $sg.DrawImage($bmp, 0, 0, $size, $size)
    $sg.Dispose()
    $bmp.Dispose()
    return $scaled
}

# PWA icons.
foreach ($target in @(@(512, 'icon-512.png'), @(192, 'icon-192.png'), @(180, 'icon-180.png'))) {
    $img = New-Icon $target[0]
    $img.Save((Join-Path $uiDir $target[1]), [System.Drawing.Imaging.ImageFormat]::Png)
    $img.Dispose()
    Write-Output "wrote src/ui/$($target[1])"
}

# Android launcher icons, one per density (square + round).
$densities = @{ 'mdpi' = 48; 'hdpi' = 72; 'xhdpi' = 96; 'xxhdpi' = 144; 'xxxhdpi' = 192 }
foreach ($density in $densities.Keys) {
    $size = $densities[$density]
    $dir = Join-Path $resDir "mipmap-$density"
    if (-not (Test-Path $dir)) { continue }

    $square = New-Icon $size
    $square.Save((Join-Path $dir 'ic_launcher.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $square.Dispose()

    $round = New-Object System.Drawing.Bitmap($size, $size)
    $rg = [System.Drawing.Graphics]::FromImage($round)
    $rg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $clip = New-Object System.Drawing.Drawing2D.GraphicsPath
    $clip.AddEllipse(0, 0, $size, $size)
    $rg.SetClip($clip)
    $src = New-Icon $size
    $rg.DrawImage($src, 0, 0)
    $src.Dispose()
    $rg.Dispose()
    $round.Save((Join-Path $dir 'ic_launcher_round.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $round.Dispose()
    Write-Output "wrote mipmap-$density"
}

# Use the PNGs on every Android version (the adaptive XML would keep the
# old foreground).
Get-ChildItem (Join-Path $resDir 'mipmap-anydpi-v26') -File -ErrorAction SilentlyContinue |
    Remove-Item -Force
