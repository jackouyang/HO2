$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot
if ($root -notlike 'F:\*') {throw 'This build uses F: only.'}
$work = Join-Path $root '.qset-local\build'
$bin = Join-Path $PSScriptRoot 'bin'
foreach ($p in @($work,$bin)){[void](New-Item -ItemType Directory -Path $p -Force)}
$env:TEMP=$work
$env:TMP=$work
& "$PSScriptRoot\driver.ps1"
$zip=Join-Path $work 'webview.zip'
if(!(Test-Path $zip)){
 Invoke-WebRequest -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg" -OutFile $zip
}
if((Get-FileHash $zip).Hash -ne 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74'){throw 'Invalid dependency SHA256'}
$wv=Join-Path $work 'wv'
Expand-Archive -LiteralPath $zip -DestinationPath $wv -Force
foreach($file in @("Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.WinForms.dll")){
 Copy-Item -LiteralPath "$wv\lib\net462\$file" -Destination $bin -Force
}
Copy-Item -LiteralPath "$wv\runtimes\win-x64\native\WebView2Loader.dll" -Destination $bin -Force
foreach ($n in @("LICENSE","NOTICE")){Copy-Item -LiteralPath "$wv\$n.txt" -Destination "$bin\WebView2-$n.txt" -Force}
$browser=Join-Path $bin 'playwright-core'
if(!(Test-Path "$browser/index.mjs")){
 $source=Join-Path $root 'node_modules/playwright-core'
 if(!(Test-Path "$source/index.mjs")){throw 'Run npm ci --ignore-scripts first.'}
 Copy-Item -LiteralPath $source -Destination $browser -Recurse
}
if((Get-Content "$browser/package.json" -Raw|ConvertFrom-Json).version -ne '1.55.1'){throw 'Unexpected browser driver version'}
$node=(Get-Command node.exe).Source
[IO.File]::WriteAllText("$bin\node-path.txt",$node)
& node "$PSScriptRoot\icon.mjs"
if($LASTEXITCODE){throw 'Icon failed'}
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /utf8output /optimize+ /codepage:65001 "/out:$root\HO2 Agent.exe" "/win32icon:$bin\app.ico" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll /reference:System.dll /reference:System.Core.dll "/reference:$bin\Microsoft.Web.WebView2.Core.dll" "/reference:$bin\Microsoft.Web.WebView2.WinForms.dll" "$PSScriptRoot\Host.cs"
if($LASTEXITCODE){throw 'Compile failed'}

# Compatibility entry for existing qset-agent links and shortcuts.
Copy-Item -LiteralPath "$root\HO2 Agent.exe" -Destination "$root\Q-set Agent.exe" -Force
