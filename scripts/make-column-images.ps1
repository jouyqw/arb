# 칼럼마다 머리 이미지를 만든다.
#
# 2026-12-08 칼럼 182편에 본문 이미지가 한 장도 없었다. assets/columns 에 세 장만
# 있고 나머지는 글만 있다. 목록에서도 글이 전부 똑같아 보인다.
#
# 바탕은 assets/portfolio 의 실사급 렌더를 업종별로 깐다. 글자만 있는 카드를
# 182장 찍으면 그게 더 어색하다. 업종이 다르면 그림도 달라진다.
#
# 반드시 pwsh 로 돌린다. 구버전 powershell(5.1)은 UTF-8 을 CP949 로 읽어 깨진다.
#   pwsh -NoProfile -File scripts/make-column-images.ps1 -All
#   pwsh -NoProfile -File scripts/make-column-images.ps1 -Slug x -Title "제목" -Bg clinic

param(
  [string]$Slug = "",
  [string]$Title = "",
  [string]$Bg = "law-office",
  [switch]$All,
  [switch]$Force
)

Add-Type -AssemblyName System.Drawing
$ROOT = Split-Path $PSScriptRoot -Parent
$OUT  = Join-Path $ROOT "assets\columns"
New-Item -ItemType Directory -Force $OUT | Out-Null

function Split-Lines([string]$text, $g, $font, [int]$maxWidth) {
  $lines = @(); $cur = ""
  foreach ($w in ($text -split '\s+')) {
    $try = if ($cur) { "$cur $w" } else { $w }
    if ($g.MeasureString($try, $font).Width -le $maxWidth) { $cur = $try; continue }
    if ($cur) { $lines += $cur; $cur = "" }
    $piece = ""
    foreach ($ch in $w.ToCharArray()) {
      $t2 = $piece + $ch
      if ($g.MeasureString($t2, $font).Width -le $maxWidth) { $piece = $t2 }
      else { $lines += $piece; $piece = [string]$ch }
    }
    $cur = $piece
  }
  if ($cur) { $lines += $cur }
  return $lines
}

function New-ColumnImage([string]$slug, [string]$title, [string]$bg) {
  # 배경 이름 → 경로. 상담 사진은 webp 라 ffmpeg 로 png 로 바꿔 두고 쓴다.
  $map = @{
    "consult"      = "assets/_src/consultation.png";
    "city"         = "assets/hero/city-source.png";
    "clinic"       = "assets/portfolio/clinic-3d.png";
    "law-office"   = "assets/portfolio/law-office-3d.png";
    "tax-office"   = "assetsportfolio	ax-office-3d.png";
    "interior"     = "assets/portfolio/interior-3d.png";
    "funeral-hall" = "assetsportfoliouneral-hall-3d.png";
    "residence"    = "assetsportfolioesidence-3d.png"
  }
  $rel = $map[$bg]; if (-not $rel) { $rel = $map["consult"] }
  $bgPath = Join-Path $ROOT $rel
  if (-not (Test-Path $bgPath)) { $bgPath = Join-Path $ROOT $map["consult"] }
  # 상담 사진은 원본이 1600x900 이라 그대로 쓴다. 렌더만 가장자리를 잘라낸다.
  $cropRect = if ($bg -eq "consult") { New-Object System.Drawing.Rectangle(0,0,1600,900) } else { New-Object System.Drawing.Rectangle(150,70,1380,780) }

  $W = 1200; $H = 675
  $src = [System.Drawing.Image]::FromFile($bgPath)
  $bmp = New-Object System.Drawing.Bitmap($W, $H)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'HighQualityBicubic'
  $g.TextRenderingHint = 'ClearTypeGridFit'

  # 원본 PNG 가장자리에 투명·너덜한 부분이 있다. 그대로 그리면 검게 번진다.
  # 바탕을 먼저 깔고, 안쪽만 잘라서 쓴다.
  $base = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 11, 20, 34))
  $g.FillRectangle($base, 0, 0, $W, $H)
    $g.DrawImage($src, (New-Object System.Drawing.Rectangle(0,0,$W,$H)), $cropRect, [System.Drawing.GraphicsUnit]::Pixel)

  # 왼쪽 어두운 판. 글자가 읽히게.
  $rect = New-Object System.Drawing.Rectangle(0, 0, 820, $H)
  $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $rect,
    [System.Drawing.Color]::FromArgb(238, 11, 20, 34),
    [System.Drawing.Color]::FromArgb(0, 11, 20, 34),
    [System.Drawing.Drawing2D.LinearGradientMode]::Horizontal)
  $g.FillRectangle($grad, $rect)
  $veil = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(48, 11, 20, 34))
  $g.FillRectangle($veil, 0, 0, $W, $H)

  # 포인트 바
  $accent = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 56, 132, 255))
  $g.FillRectangle($accent, 72, 118, 84, 6)

  $white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
  $grey  = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(210, 222, 230, 242))

  $size = 50
  do {
    $font = New-Object System.Drawing.Font("Malgun Gothic", $size, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $lines = Split-Lines $title $g $font 640
    if ($lines.Count -le 4) { break }
    $font.Dispose(); $size -= 4
  } while ($size -ge 30)

  $y = 168
  foreach ($l in $lines) { $g.DrawString($l, $font, $white, 72, $y); $y += [int]($size * 1.4) }

  $small = New-Object System.Drawing.Font("Malgun Gothic", 22, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $g.DrawString("아비컴퍼니", $small, $grey, 72, 560)

  $enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
  $p = New-Object System.Drawing.Imaging.EncoderParameters(1)
  $p.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, 82)
  $dst = Join-Path $OUT "$slug.jpg"
  $bmp.Save($dst, $enc, $p)
  $font.Dispose(); $small.Dispose(); $g.Dispose(); $bmp.Dispose(); $src.Dispose()
  return $dst
}

# 카테고리·키워드로 배경을 고른다
function Pick-Bg([string]$text) {
  if ($text -match '치과|병원|의원|피부과|한의원|성형|medical|clinic|dental|hospital') { return 'clinic' }
  if ($text -match '세무|회계|tax') { return 'tax-office' }
  if ($text -match '법무|변호사|법률|law') { return 'law-office' }
  if ($text -match '인테리어|시공|interior') { return 'interior' }
  if ($text -match '장례|상조|funeral') { return 'funeral-hall' }
  if ($text -match '부동산|아파트|분양|주택|residence|apartment') { return 'residence' }
  return 'law-office'
}

if ($All) {
  $raw = Get-Content (Join-Path $ROOT "data\columns.json") -Raw -Encoding UTF8 | ConvertFrom-Json
  $cols = if ($raw.columns) { $raw.columns } else { $raw }
  $n = 0; $skip = 0
  foreach ($c in $cols) {
    if (-not $c.slug -or -not $c.title) { continue }
    $dst = Join-Path $OUT "$($c.slug).jpg"
    if ((Test-Path $dst) -and -not $Force) { $skip++; continue }
    $bg = Pick-Bg "$($c.category) $($c.title) $($c.slug)"
    New-ColumnImage $c.slug $c.title $bg | Out-Null
    $n++
  }
  Write-Output "$n new / $skip skipped / $($cols.Count) total"
} elseif ($Slug -and $Title) {
  Write-Output (New-ColumnImage $Slug $Title $Bg)
} else {
  Write-Output "usage: -All  or  -Slug x -Title y [-Bg clinic]"
}
