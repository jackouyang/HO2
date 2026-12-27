# Run once for the installed copy, with the current user's approval.
$ErrorActionPreference='Stop'
$exe=(Resolve-Path -LiteralPath (Join-Path (Split-Path $PSScriptRoot) 'Q-set Agent.exe')).Path
if($exe -notlike 'F:\*'){throw 'Q-set Agent must be on F:'}
if((Get-Item -LiteralPath $exe).VersionInfo.FileVersion -ne '1.4.0.0'){throw 'Install the matching desktop host first'}
$key='Software\Classes\qset-agent'
$cmd='"'+$exe+'" --open-thread "%1"'
$current=[Microsoft.Win32.Registry]::ClassesRoot.OpenSubKey('qset-agent')
if($current){
 try{
  $handler=$current.OpenSubKey('shell\open\command')
  if(!$handler -or $handler.GetValue('') -ne $cmd){throw 'qset-agent is already assigned to another installation'}
 }finally{if($handler){$handler.Dispose()};$current.Dispose()}
}
$base=[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($key)
try{
 $base.SetValue('','URL:HO2 Agent')
 $base.SetValue('URL Protocol','')
 $icon=$base.CreateSubKey('DefaultIcon')
 try{$icon.SetValue('','"'+$exe+'",0')}finally{$icon.Dispose()}
 $command=$base.CreateSubKey('shell\open\command')
 try{$command.SetValue('',$cmd)}finally{$command.Dispose()}
}finally{$base.Dispose()}
if([Microsoft.Win32.Registry]::GetValue("HKEY_CURRENT_USER\$key\shell\open\command",'','') -ne $cmd){throw 'Link handler not verified'}
Write-Output 'Registered qset-agent:// for the current user'
