# scripts/make-icon.ps1
# Builds scripts/felta.ico (the icon used by the desktop shortcut) from the Felta logo.
# You do not need to run this: felta.ico is already included. It is kept so the icon can be rebuilt.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\make-icon.ps1

param(
  [string]$Logo = (Join-Path $PSScriptRoot '..\src\imports\image-removebg-preview__2_.png'),
  [string]$Out = (Join-Path $PSScriptRoot 'felta.ico'),
  [string]$PreviewPng = ''
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

# The logo is a yellow oval with a tagline underneath. At icon size the tagline would be an unreadable
# smudge, so only the oval is used (this is its bounding box inside the 400x400 image).
$cropX = 40; $cropY = 96; $cropW = 316; $cropH = 120

$logoImage = [System.Drawing.Image]::FromFile((Resolve-Path $Logo).Path)

function New-IconPng([int]$Size) {
  $bmp = New-Object System.Drawing.Bitmap -ArgumentList $Size, $Size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)

  # Rounded square in the same blue as the app's sidebar
  $d = [int]($Size * 0.22) * 2
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc(0, 0, $d, $d, 180, 90)
  $path.AddArc($Size - $d - 1, 0, $d, $d, 270, 90)
  $path.AddArc($Size - $d - 1, $Size - $d - 1, $d, $d, 0, 90)
  $path.AddArc(0, $Size - $d - 1, $d, $d, 90, 90)
  $path.CloseFigure()
  $rect = New-Object System.Drawing.Rectangle -ArgumentList 0, 0, $Size, $Size
  $top = [System.Drawing.Color]::FromArgb(255, 29, 78, 216)
  $bottom = [System.Drawing.Color]::FromArgb(255, 23, 37, 84)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush -ArgumentList $rect, $top, $bottom, ([single]90)
  $g.FillPath($brush, $path)

  # The logo oval, centred
  $w = $Size * 0.86
  $h = $w * $cropH / $cropW
  $dest = New-Object System.Drawing.RectangleF -ArgumentList (($Size - $w) / 2), (($Size - $h) / 2), $w, $h
  $src = New-Object System.Drawing.RectangleF -ArgumentList $cropX, $cropY, $cropW, $cropH
  $g.DrawImage($logoImage, $dest, $src, [System.Drawing.GraphicsUnit]::Pixel)
  $g.Dispose()

  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  return , $ms.ToArray()
}

$sizes = 256, 64, 48, 32, 16
$images = @()
foreach ($s in $sizes) {
  $data = New-IconPng $s
  $images += , $data
  if ($PreviewPng -and $s -eq 256) { [System.IO.File]::WriteAllBytes($PreviewPng, $data) }
}

# An .ico file is a small header, one directory entry per image, then the images (PNG data is allowed
# since Windows Vista).
$stream = New-Object System.IO.MemoryStream
$writer = New-Object System.IO.BinaryWriter -ArgumentList $stream
$writer.Write([uint16]0)              # reserved
$writer.Write([uint16]1)              # type: icon
$writer.Write([uint16]$sizes.Count)   # number of images
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $dim = if ($sizes[$i] -ge 256) { 0 } else { $sizes[$i] }  # 0 means 256
  $writer.Write([byte]$dim)
  $writer.Write([byte]$dim)
  $writer.Write([byte]0)              # palette size
  $writer.Write([byte]0)              # reserved
  $writer.Write([uint16]1)            # colour planes
  $writer.Write([uint16]32)           # bits per pixel
  $writer.Write([uint32]$images[$i].Length)
  $writer.Write([uint32]$offset)
  $offset += $images[$i].Length
}
foreach ($data in $images) { $writer.Write([byte[]]$data) }
$writer.Flush()
[System.IO.File]::WriteAllBytes($Out, $stream.ToArray())
$logoImage.Dispose()

Write-Host "Wrote $Out ($((Get-Item $Out).Length) bytes, sizes: $($sizes -join ', '))"
