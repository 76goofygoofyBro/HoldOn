# Draws the app icons (icons/icon-192.png, icon-512.png, icon-maskable-512.png).
# Run:  powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'icons'
New-Item -ItemType Directory -Force $out | Out-Null

function New-Icon([int]$size, [string]$file, [bool]$maskable) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.TextRenderingHint = 'AntiAliasGridFit'
    $g.Clear([System.Drawing.Color]::Transparent)
    $bg = [System.Drawing.ColorTranslator]::FromHtml('#0f1115')
    $brush = New-Object System.Drawing.SolidBrush $bg
    if ($maskable) {
        $g.FillRectangle($brush, 0, 0, $size, $size)
        $scale = 0.62   # stay inside the safe circle
    } else {
        $r = [int]($size * 0.22)
        $path = New-Object System.Drawing.Drawing2D.GraphicsPath
        $path.AddArc(0, 0, 2 * $r, 2 * $r, 180, 90)
        $path.AddArc($size - 2 * $r, 0, 2 * $r, 2 * $r, 270, 90)
        $path.AddArc($size - 2 * $r, $size - 2 * $r, 2 * $r, 2 * $r, 0, 90)
        $path.AddArc(0, $size - 2 * $r, 2 * $r, 2 * $r, 90, 90)
        $path.CloseFigure()
        $g.FillPath($brush, $path)
        $scale = 0.78
    }
    $d = $size * $scale
    $x = ($size - $d) / 2
    $w = $size * 0.085
    $track = New-Object System.Drawing.Pen ([System.Drawing.ColorTranslator]::FromHtml('#2e3340')), $w
    $g.DrawEllipse($track, $x, $x, $d, $d)
    $arc = New-Object System.Drawing.Pen ([System.Drawing.ColorTranslator]::FromHtml('#3ddc84')), $w
    $arc.StartCap = 'Round'; $arc.EndCap = 'Round'
    $g.DrawArc($arc, $x, $x, $d, $d, -90, 270)
    # orange dot where the green ring ends
    $dot = $w * 1.15
    $cx = $size / 2 - $d / 2
    $cy = $size / 2
    $g.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#ff9d4d'))), $cx - $dot / 2, $cy - $dot / 2, $dot, $dot)
    # letter H
    $font = New-Object System.Drawing.Font 'Segoe UI', ($size * 0.30 * $scale / 0.78), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
    $fmt = New-Object System.Drawing.StringFormat
    $fmt.Alignment = 'Center'; $fmt.LineAlignment = 'Center'
    $rect = New-Object System.Drawing.RectangleF 0, ($size * 0.015), $size, $size
    $g.DrawString('H', $font, [System.Drawing.Brushes]::White, $rect, $fmt)
    $g.Dispose()
    $bmp.Save((Join-Path $out $file), [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
}

New-Icon 192 'icon-192.png' $false
New-Icon 512 'icon-512.png' $false
New-Icon 512 'icon-maskable-512.png' $true
Write-Output "Icons written to $out"
