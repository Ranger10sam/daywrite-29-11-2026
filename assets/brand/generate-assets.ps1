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
New-DaywriteImage 'icon.png' $false
New-DaywriteImage 'adaptive-foreground.png' $true
