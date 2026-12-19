# Regenerate the PWA icons (src/ui/icon-*.png) from the app palette.
# One-off tool: the PNGs are committed, this only exists to redo them.
#
#   powershell -ExecutionPolicy Bypass -File tools/make-pwa-icons.ps1

Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root 'src/ui'

$size = 512
$bmp = New-Object System.Drawing.Bitmap($size, $size)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.ColorTranslator]::FromHtml('#0f172a'))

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

$accent = [System.Drawing.ColorTranslator]::FromHtml('#3b82f6')
$accentSoft = [System.Drawing.ColorTranslator]::FromHtml('#93c5fd')
$white = [System.Drawing.Color]::White

# Calendar body (blue) + dark page + rings.
$bodyRect = New-RoundedRect 126 158 260 232 30
$bodyBrush = New-Object System.Drawing.SolidBrush($accent)
$g.FillPath($bodyBrush, $bodyRect)

$pageRect = New-RoundedRect 150 214 212 152 14
$pageBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#0f172a'))
$g.FillPath($pageBrush, $pageRect)

$ringBrush = New-Object System.Drawing.SolidBrush($white)
foreach ($x in 186, 302) {
    $ring = New-RoundedRect $x 122 24 64 12
    $g.FillPath($ringBrush, $ring)
}

# Three checklist rows inside the page.
$dotBrush = New-Object System.Drawing.SolidBrush($accentSoft)
$linePen = New-Object System.Drawing.Pen($accentSoft, 16)
$linePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$linePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
foreach ($y in 254, 292, 330) {
    $g.FillEllipse($dotBrush, 178, ($y - 8), 16, 16)
    $g.DrawLine($linePen, 212, $y, 318, $y)
}

$g.Dispose()

foreach ($target in @(@(512, 'icon-512.png'), @(192, 'icon-192.png'), @(180, 'icon-180.png'))) {
    $dim = $target[0]
    $name = $target[1]
    if ($dim -eq $size) {
        $copy = $bmp
    } else {
        $copy = New-Object System.Drawing.Bitmap($dim, $dim)
        $cg = [System.Drawing.Graphics]::FromImage($copy)
        $cg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $cg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $cg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $cg.DrawImage($bmp, 0, 0, $dim, $dim)
        $cg.Dispose()
    }
    $copy.Save((Join-Path $outDir $name), [System.Drawing.Imaging.ImageFormat]::Png)
    if ($dim -ne $size) { $copy.Dispose() }
    Write-Output "wrote src/ui/$name ($dim x $dim)"
}

$bmp.Dispose()
