$ErrorActionPreference='Stop'
$root=Split-Path (Split-Path $PSScriptRoot)
if($root -notlike 'F:\*'){throw 'F: required'}
$dir=Join-Path $root '.qset-local/validation-links'
$app=Join-Path $root 'Q-set Agent.exe'
$project=Join-Path $dir '示例项目'
[void](New-Item -ItemType Directory -Force $project)
$id1='11111111-1111-4111-8111-111111111111'
$id2='22222222-2222-4222-8222-222222222222'
$id3='33333333-3333-4333-8333-333333333333'
$meta=@{port=8080;projects=@(@{id='p1';name='示例项目';path=$project;draft='';memory=''});threads=@{}}
$meta.threads[$id1]=@{title='开发工作台导出示例'}
$meta.threads[$id3]=@{title='当前对话'}
$meta|ConvertTo-Json -Depth 8|Set-Content -LiteralPath "$dir/state.json" -Encoding utf8
foreach($id in @($id1,$id2,$id3)){
 $d=Join-Path "$dir/runs" $id
 [void](New-Item -ItemType Directory -Force $d)
 $t=@{id=$id;project='p1';status='answered';mode='chat';question='第一条问题';answer='FIRST ACTIVE';start=3;end=4;events=@();files=@();count=1}
 if($id -eq $id1){
  $t.start=1
  $t.question='ROOT TURN · 请解释计算逻辑，保留 100% 的税费明细与 A&B 项。'
  $t.answer="## 计算说明"+[Environment]::NewLine+'使用 **整数分** 保留精度，核对总金额。'+[Environment]::NewLine+'```js'+[Environment]::NewLine+'const amount = (a, b) => a * b;'+[Environment]::NewLine+'```'
  $t.attachment=@{name='项目清单_1.txt';text='项目编号 #01，预算 $100。输入 \input{evil} 和 \end{document} 均为普通文本。'}
 }
 if($id -eq $id2){
  $t.start=2;$t.replyTo=$id1
  $t.question='请补充回归测试和跨页明细。'
  $t.answer=(1..48|ForEach-Object {"第 $_ 项  复查汇总金额、舍入规则、交付清单和当前工作目录。"+[Environment]::NewLine+[Environment]::NewLine}) -join ''
  $t.answer+='FINAL TURN · 完成验收。'
 }
 $t|ConvertTo-Json -Depth 8|Set-Content -LiteralPath "$d/meta.json" -Encoding utf8
}
$start=Get-Date
$job=Start-Process -FilePath $app -WorkingDirectory $root -ArgumentList '--verify','--open-thread',"qset-agent://thread/$id3" -WindowStyle Hidden -PassThru
$sent=$false
while(!$job.HasExited -and ((Get-Date)-$start).TotalSeconds -lt 64){
 Start-Sleep -Milliseconds 150
 if(!$sent -and (Test-Path "$dir/test-link.txt") -and (Get-Item "$dir/test-link.txt").LastWriteTime -gt $start){
  $link=Get-Content "$dir/test-link.txt" -Raw
  if($link -ne "qset-agent://thread/$id1"){throw 'link must address root'}
  Start-Process -FilePath $app -WorkingDirectory $root -ArgumentList '--verify','--open-thread',$link -WindowStyle Hidden
  $sent=$true
 }
}
if(!$job.HasExited){throw 'desktop test timeout'}
if(!(Test-Path "$dir/native.json") -or (Get-Item "$dir/native.json").LastWriteTime -lt $start){throw 'no test result'}
$result=(Get-Content "$dir/native.json" -Raw|ConvertFrom-Json).args
$result|ConvertTo-Json
if(!$result.ok){throw 'Desktop verification failed'}
if((Get-Content "$dir/test-path.txt" -Raw) -ne $project){throw 'copy path'}
if((Get-FileHash "$dir/test-markdown.txt").Hash -ne (Get-FileHash "$dir/test-export.md").Hash){throw 'copy markdown'}
foreach($ext in 'md','tex'){
 $text=Get-Content "$dir/test-export.$ext" -Raw
 if($text -notmatch 'ROOT TURN' -or $text -notmatch 'FINAL TURN' -or $text -match 'FIRST ACTIVE' -or $text -notmatch '团队评审'){throw 'wrong content'}
}
$pdf=[IO.File]::ReadAllBytes("$dir/test-export.pdf")
if([Text.Encoding]::ASCII.GetString($pdf,0,5) -ne '%PDF-'){throw 'pdf failed'}
'PASS transcript files and copy results'
