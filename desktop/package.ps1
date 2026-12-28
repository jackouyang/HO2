$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
if($root -notlike 'F:\*'){throw 'F: required'}
$work=Join-Path $root '.qset-local\pack'
$release=Join-Path $root 'releases'
$stage=Join-Path $work ([Guid]::NewGuid().ToString('N'))
foreach($name in @($stage,$release)){[void](New-Item -Path $name -ItemType Directory -Force)}
$env:TMP=$work
$env:TEMP=$work
$zip=Join-Path $release 'HO2-Agent-1.6.0-win-x64.zip'
$files=@('HO2 Agent.exe','Q-set Agent.exe','README.md','V1.4-Research.md','V1.5-Full-Text.md','V1.6-Publishing.md')
foreach($f in $files){
 $dest=Join-Path $stage $f
 [void](New-Item -ItemType Directory -Path (Split-Path $dest) -Force)
 Copy-Item -LiteralPath (Join-Path $root $f) -Destination $dest
}
[void](New-Item -ItemType Directory -Path "$stage\desktop")
foreach($item in (Get-ChildItem -LiteralPath $PSScriptRoot)){
 if($item.Name -in @('acceptance','__pycache__')){continue}
 Copy-Item -LiteralPath $item.FullName -Destination "$stage\desktop" -Recurse
}
[IO.File]::WriteAllText("$stage\desktop\bin\node-path.txt",'node.exe')
Copy-Item -LiteralPath "$PSScriptRoot\README.zh.md" -Destination "$stage\快速上手.md"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$tmp="$stage.zip"
[IO.Compression.ZipFile]::CreateFromDirectory($stage,$tmp,[IO.Compression.CompressionLevel]::Optimal,$false,[Text.Encoding]::UTF8)
Move-Item -LiteralPath $tmp -Destination $zip -Force
$sha=[Security.Cryptography.SHA256]::Create()
try{([BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($zip)))).Replace('-','') | Set-Content "$zip.sha256" -Encoding ascii}
finally{$sha.Dispose()}
Get-Item $zip | Select-Object FullName,Length
