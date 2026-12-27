# Independent Office Open XML check for the three-city end-to-end case. No Office automation.
$ErrorActionPreference='Stop'
$root=Split-Path (Split-Path $PSScriptRoot)
if($root -notlike 'F:\*'){throw 'F: required'}
$d=Join-Path $root '.qset-local/validation-v10'
$run=(Get-Content -LiteralPath "$d/native.json" -Raw|ConvertFrom-Json).args
if(!$run.ok -or !$run.id){throw 'No successful run'}
$files="$d/runs/$([guid]$run.id)/delivery"
function Read-OfficePart([string]$file,[string]$part){
 $archive=[IO.Compression.ZipFile]::OpenRead("$files/$file")
 try{
  $reader=[IO.StreamReader]::new($archive.GetEntry($part).Open())
  try{return [xml]$reader.ReadToEnd()}finally{$reader.Dispose()}
 }finally{$archive.Dispose()}
}
$strings=(Read-OfficePart Table.xlsx 'xl/sharedStrings.xml').sst.si | ForEach-Object {$_.InnerText}
$sheet=Read-OfficePart Table.xlsx 'xl/worksheets/sheet1.xml'
$body=(Read-OfficePart Brief.docx 'word/document.xml').document.body
$cells=@{}
foreach($c in $sheet.worksheet.sheetData.row.c){
 if(!$c.r){continue}
 $cells[$c.r]=if($c.t -eq 's'){$strings[[int]$c.v]}else{$c.v}
}
if($cells.A2 -ne '上海' -or $cells.B2 -ne 128 -or $cells.A3 -ne '北京' -or $cells.B3 -ne 96 -or $cells.A4 -ne '广州' -or $cells.B4 -ne 75 -or $cells.B6 -ne 299){throw 'Spreadsheet rows mismatch'}
if(($sheet.worksheet.sheetData.row.c|Where-Object r -eq 'B6').f -ne 'SUM(B2:B4)'){throw 'Excel formula mismatch'}
if($body.InnerText -match '300' -or $body.InnerText -notmatch '299' -or $body.tbl.tr.Count -ne 4){throw 'Word report mismatch'}
for($i=2;$i -le 4;$i++){
 if($body.tbl.tr[$i-1].InnerText -ne ($cells["A$i"]+$cells["B$i"])){throw 'Different tables'}
}
[pscustomobject]@{cells=$cells;word=$body.InnerText;formula='SUM(B2:B4)';ok=$true}|ConvertTo-Json
