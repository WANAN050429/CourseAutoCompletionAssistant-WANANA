# Generate extension icons (pure ASCII source to avoid PS 5.1 encoding issues)
Add-Type -AssemblyName System.Drawing
$dir = Join-Path $PSScriptRoot '..\xuexitong-assistant\icons'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
foreach ($size in @(16, 48, 128)) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect,
    [System.Drawing.Color]::FromArgb(255, 66, 133, 244),
    [System.Drawing.Color]::FromArgb(255, 123, 97, 255), 45.0)
  $g.FillEllipse($brush, 0, 0, $size - 1, $size - 1)
  $font = New-Object System.Drawing.Font('Microsoft YaHei', ($size * 0.42), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
  $g.DrawString([string][char]0x5237, $font, [System.Drawing.Brushes]::White, [System.Drawing.RectangleF]$rect, $sf)
  $bmp.Save((Join-Path $dir ("icon{0}.png" -f $size)), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
Write-Host 'icons done'
