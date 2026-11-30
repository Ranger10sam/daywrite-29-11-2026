Add-Type -AssemblyName System.Drawing
$assetDirectory = $PSScriptRoot
function New-DaywriteImage([string]$Name, [bool]$Transparent) {
  $bitmap = [System.Drawing.Bitmap]::new(1024, 1024)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.Clear($(if ($Transparent) { [System.Drawing.Color]::Transparent } else { [System.Drawing.ColorTranslator]::FromHtml('#FFF9F2') }))
  $outline = [System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml('#345849'), 28)
  $outline.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $mint = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#B5DDCA'))
  $lavender = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#D8CFF0'))
  $left = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $left.AddBezier(274,336,366,319,443,343,512,404)
  $left.AddLine(512,404,512,734)
  $left.AddBezier(512,734,443,673,366,649,274,666)
  $left.CloseFigure()
  $graphics.FillPath($mint,$left)
  $graphics.DrawPath($outline,$left)
  $right = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $right.AddBezier(750,336,658,319,581,343,512,404)
  $right.AddLine(512,404,512,734)
  $right.AddBezier(512,734,581,673,658,649,750,666)
  $right.CloseFigure()
  $graphics.FillPath($lavender,$right)
  $graphics.DrawPath($outline,$right)
  $leaf = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $leaf.AddBezier(512,404,498,294,546,220,656,194)
  $leaf.AddBezier(656,194,664,294,615,374,512,404)
  $leaf.CloseFigure()
  $graphics.FillPath($mint,$leaf)
  $graphics.DrawPath($outline,$leaf)
  $vein = [System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml('#345849'),20)
  $vein.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $vein.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $graphics.DrawLine($vein,512,404,616,249)
  $bitmap.Save((Join-Path $assetDirectory $Name),[System.Drawing.Imaging.ImageFormat]::Png)
  $vein.Dispose(); $leaf.Dispose(); $right.Dispose(); $left.Dispose(); $lavender.Dispose(); $mint.Dispose(); $outline.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}
# White-on-transparent silhouette of the same mark. Android tints the adaptive
# monochrome layer (themed icons) and renders notification icons from alpha only.
function New-DaywriteSilhouette([string]$Name, [double]$Scale, [int]$CenterY, [int]$Size) {
  $bitmap = [System.Drawing.Bitmap]::new(1024, 1024)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.Clear([System.Drawing.Color]::Transparent)
  $graphics.TranslateTransform(512, 512)
  $graphics.ScaleTransform($Scale, $Scale)
  $graphics.TranslateTransform(-512, -$CenterY)
  $white = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
  $outline = [System.Drawing.Pen]::new([System.Drawing.Color]::White, 28)
  $outline.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $gap = [System.Drawing.Pen]::new([System.Drawing.Color]::Transparent, 64)
  $gap.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $cut = [System.Drawing.Pen]::new([System.Drawing.Color]::Transparent, 22)
  $cut.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $cut.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pages = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $pages.AddBezier(274,336,366,319,443,343,512,404)
  $pages.AddLine(512,404,512,734)
  $pages.AddBezier(512,734,443,673,366,649,274,666)
  $pages.CloseFigure()
  $pages.StartFigure()
  $pages.AddBezier(750,336,658,319,581,343,512,404)
  $pages.AddLine(512,404,512,734)
  $pages.AddBezier(512,734,581,673,658,649,750,666)
  $pages.CloseFigure()
  $leaf = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $leaf.AddBezier(512,404,498,294,546,220,656,194)
  $leaf.AddBezier(656,194,664,294,615,374,512,404)
  $leaf.CloseFigure()
  $graphics.FillPath($white,$pages)
  $graphics.DrawPath($outline,$pages)
  $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
  $graphics.DrawPath($gap,$leaf)
  $graphics.DrawLine($cut,512,440,512,760)
  $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver
  $graphics.FillPath($white,$leaf)
  $graphics.DrawPath($outline,$leaf)
  $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
  $graphics.DrawLine($cut,532,374,612,255)
  $output = $bitmap
  if ($Size -ne 1024) {
    $output = [System.Drawing.Bitmap]::new($Size, $Size)
    $resize = [System.Drawing.Graphics]::FromImage($output)
    $resize.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $resize.Clear([System.Drawing.Color]::Transparent)
    $resize.DrawImage($bitmap, 0, 0, $Size, $Size)
    $resize.Dispose()
  }
  $output.Save((Join-Path $assetDirectory $Name),[System.Drawing.Imaging.ImageFormat]::Png)
  if ($output -ne $bitmap) { $output.Dispose() }
  $leaf.Dispose(); $pages.Dispose(); $cut.Dispose(); $gap.Dispose(); $outline.Dispose(); $white.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}
New-DaywriteImage 'icon.png' $false
New-DaywriteImage 'adaptive-foreground.png' $true
# Monochrome keeps the foreground geometry; the notification glyph is centered and enlarged.
New-DaywriteSilhouette 'monochrome.png' 1.0 512 1024
New-DaywriteSilhouette 'notification-icon.png' 1.5 464 96
