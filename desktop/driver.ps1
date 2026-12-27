$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
if($root -notlike 'F:\*'){throw 'F: required'}
$env:TEMP=$env:TMP=Join-Path $root '.qset-local\build'
[void](New-Item -ItemType Directory -Force -Path $env:TEMP)
$fx="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
& "$fx\csc.exe" /nologo /target:exe /platform:x64 /nowarn:0649 /optimize+ /codepage:65001 "/out:$PSScriptRoot\bin\WindowDriver.exe" /reference:System.Drawing.dll /reference:System.Web.Extensions.dll "/reference:$fx\WPF\UIAutomationClient.dll" "/reference:$fx\WPF\UIAutomationTypes.dll" "/reference:$fx\WPF\WindowsBase.dll" "$PSScriptRoot\WindowDriver.cs"
if($LASTEXITCODE){throw 'Window driver build failed'}
& "$fx\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$PSScriptRoot\bin\WindowLab.exe" /reference:System.Drawing.dll /reference:System.Windows.Forms.dll "$PSScriptRoot\WindowLab.cs"
if($LASTEXITCODE){throw 'Window lab build failed'}
& "$fx\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$PSScriptRoot\test\WindowFixture.exe" /reference:System.Drawing.dll /reference:System.Windows.Forms.dll "$PSScriptRoot\test\WindowFixture.cs"
if($LASTEXITCODE){throw 'Window fixture build failed'}

& "$fx\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$PSScriptRoot\bin\WindowInbox.exe" /reference:System.Drawing.dll /reference:System.Windows.Forms.dll "$PSScriptRoot\WindowInbox.cs"
if($LASTEXITCODE){throw 'Window inbox build failed'}

& "$fx\csc.exe" /nologo /target:exe /platform:x64 /nowarn:0649 /optimize+ /codepage:65001 "/out:$PSScriptRoot\bin\OfficeDriver.exe" /reference:Microsoft.CSharp.dll /reference:System.Web.Extensions.dll "$PSScriptRoot\OfficeDriver.cs"
if($LASTEXITCODE){throw "Office driver build failed"}
