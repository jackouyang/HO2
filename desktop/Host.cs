using System;
using System.Text;
using System.IO;
using System.IO.Pipes;
using System.Security.Principal;
using System.Security.AccessControl;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Diagnostics;
using System.Threading;
using System.Drawing;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
[assembly: AssemblyTitle("HO2 Agent")]
[assembly: AssemblyVersion("1.6.0.0")]
class Boot {
 public static string Root=AppDomain.CurrentDomain.BaseDirectory, Bin=Path.Combine(Root,"desktop","bin"),Data;
 public static bool Verify;
 public static Guid OpenThread;
 public static string Channel;
 public static readonly SecurityIdentifier Owner=WindowsIdentity.GetCurrent().User;
 public static bool ParseLink(string url,out Guid id){
  id=Guid.Empty;
  const string prefix="qset-agent://thread/";
  if(url==null||!url.StartsWith(prefix,StringComparison.OrdinalIgnoreCase))return false;
  string key=url.Substring(prefix.Length);
  if(key.EndsWith("/"))key=key.Substring(0,key.Length-1);
  return key.Length==36&&Guid.TryParseExact(key,"D",out id)&&id!=Guid.Empty;
 }
 [DllImport("kernel32.dll")] static extern bool SetDllDirectory(string path);
 [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int cmd);
 [STAThread] static void Main(string[] args){
  if(!Root.StartsWith(@"F:\",StringComparison.OrdinalIgnoreCase)){MessageBox.Show("请从 F 盘启动。");return;}
  Verify=args.Length>0&&args[0]=="--verify";
  int offset=Verify?1:0;
  if(args.Length>offset&&args[offset]=="--open-thread"){
   if(args.Length!=offset+2||!ParseLink(args[offset+1],out OpenThread))return;
  }
  if(!Verify&&String.Equals(Path.GetFileName(Application.ExecutablePath),"Q-set Agent.exe",StringComparison.OrdinalIgnoreCase)){
   var main=Path.Combine(Root,"HO2 Agent.exe");
   if(File.Exists(main)){
    var launch=new ProcessStartInfo(main){WorkingDirectory=Root,UseShellExecute=false};
    if(OpenThread!=Guid.Empty)launch.Arguments="--open-thread qset-agent://thread/"+OpenThread.ToString("D");
    Process.Start(launch);
    return;
   }
  }
  Channel="QsetAgent-"+Owner.Value+"-"+Process.GetCurrentProcess().SessionId+"-"+Verify;
  Data=Path.Combine(Root,".qset-local",Verify?(OpenThread!=Guid.Empty?"validation-links":Array.IndexOf(args,"--library-e2e")>=0?"validation-library-"+Guid.NewGuid().ToString("N"):Array.IndexOf(args,"--resources-e2e")>=0?"validation-v11":Array.IndexOf(args,"--real-e2e")>=0?"validation-v10":Array.IndexOf(args,"--cross-e2e")>=0?"validation-v09":Array.IndexOf(args,"--computer-e2e")>=0?"validation-v08":"validation-v07"):"user");
  Directory.CreateDirectory(Data);
  Environment.SetEnvironmentVariable("TEMP",Data);
  Environment.SetEnvironmentVariable("TMP",Data);
  SetDllDirectory(Bin);
  AppDomain.CurrentDomain.AssemblyResolve+=(s,e)=>{
   string n=new AssemblyName(e.Name).Name;
   return n.StartsWith("Microsoft.Web.WebView2.")?Assembly.LoadFrom(Path.Combine(Bin,n+".dll")):null;
  };
  try {SetProcessDpiAwarenessContext(new IntPtr(-4));} catch {}
  bool fresh;
  using(var m=new Mutex(true,@"Local\QsetAgent_01_"+Verify,out fresh)){
   if(!fresh){
    if(OpenThread!=Guid.Empty){
     try{
      using(var pipe=new NamedPipeClientStream(".",Channel,PipeDirection.Out,PipeOptions.None,TokenImpersonationLevel.Identification)){
       pipe.Connect(3500);pipe.Write(OpenThread.ToByteArray(),0,16);
      }
     }catch(Exception){if(!Verify)MessageBox.Show("当前工作台未响应，请稍后再试。");}
    }else if(!Verify){
     foreach(var p in Process.GetProcessesByName("HO2 Agent"))if(p.Id!=Process.GetCurrentProcess().Id&&p.MainWindowHandle!=IntPtr.Zero){ShowWindow(p.MainWindowHandle,9);SetForegroundWindow(p.MainWindowHandle);break;}
    }
    return;
   }
   Application.EnableVisualStyles();
   Application.SetCompatibleTextRenderingDefault(false);
   Application.ThreadException+=(s,e)=>Fail(e.Exception);
   try{Run();}catch(Exception e){Fail(e);}
  }
 }
 static void Run(){Application.Run(new Window());}
 public static void Fail(Exception e){
  File.WriteAllText(Path.Combine(Data,"host-error.txt"),e.ToString());
  if(!Verify)MessageBox.Show(e.Message,"HO2 Agent");
  Application.Exit();
 }
}
class Window:Form {
 [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr a,string name);
 [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job,int type,IntPtr p,int len);
 [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr proc);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
 readonly JavaScriptSerializer js=new JavaScriptSerializer{MaxJsonLength=16777216};
 readonly WebView2 view=new WebView2{Dock=DockStyle.Fill,DefaultBackgroundColor=Color.FromArgb(249,250,250)};
 Process engine;
 IntPtr job;
 bool closing;
 Guid pendingThread=Boot.OpenThread;
 bool linksReady;
 void DispatchLink(){
  if(!linksReady||pendingThread==Guid.Empty||closing)return;
  if(!Boot.Verify){
   if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
   Activate();
  }
  view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new { @event="open-thread",url="qset-agent://thread/"+pendingThread.ToString("D") }));
  pendingThread=Guid.Empty;
 }
 void Listen(){
  var acl=new PipeSecurity();
  acl.SetAccessRuleProtection(true,false);
  acl.AddAccessRule(new PipeAccessRule(Boot.Owner,PipeAccessRights.FullControl,AccessControlType.Allow));
  while(!closing){
   try{
    using(var pipe=new NamedPipeServerStream(Boot.Channel,PipeDirection.In,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,1024,1024,acl)){
     pipe.WaitForConnection();
     byte[] bytes=new byte[16];
     int used=0;
     while(used<16){
      var read=pipe.ReadAsync(bytes,used,16-used);
      if(!read.Wait(2000)||read.Result==0)break;
      used+=read.Result;
     }
     if(used==16&&!closing)BeginInvoke((Action)(()=>{pendingThread=new Guid(bytes);DispatchLink();}));
    }
   }catch(Exception){if(!closing)Thread.Sleep(500);}
  }
 }
 string data=Boot.Data;
 // Let WebView2 perform the user's edit command on the actual selection.
 // The host never needs clipboard read access. Sidebar menus use preventDefault.
 void TextMenu(object sender,CoreWebView2ContextMenuRequestedEventArgs e){
  var target=e.ContextMenuTarget;
  var items=e.MenuItems;
  for(int i=items.Count-1;i>=0;i--){
   string name=items[i].Name;
   bool keep=target.HasSelection&&name=="copy";
   if(target.IsEditable)
    keep=keep||name=="undo"||name=="redo"||name=="cut"||name=="paste"||name=="selectAll";
   if(!keep)items.RemoveAt(i);
  }
  e.Handled=items.Count==0;
  if(Boot.Verify&&menuProbe!=null){
   var choices=new System.Collections.Generic.List<string>();
   foreach(var item in items)if(item.IsEnabled)choices.Add(item.Name);
   e.Handled=true;
   menuProbe.TrySetResult(new {text=target.SelectionText,choices=choices});
  }
 }
 System.Threading.Tasks.TaskCompletionSource<object> menuProbe;
 bool verifyEngineering=Array.IndexOf(Environment.GetCommandLineArgs(),"--engineering-e2e")>=0;
 public Window(){
  Text="HO2 Agent";Icon=new Icon(Path.Combine(Boot.Bin,"app.ico"));
  StartPosition=FormStartPosition.CenterScreen;
  var area=Screen.PrimaryScreen.WorkingArea;
  Size=new Size(Math.Min(area.Width,1380),Math.Min(area.Height,910));
  MinimumSize=new Size(860,580);
  if(Boot.Verify){ShowInTaskbar=false;StartPosition=FormStartPosition.Manual;Location=new Point(-4500,0);ClientSize=new Size(1320,840);}
  Controls.Add(view);
  Shown+=async(s,e)=>{
   try{
    new Thread(Listen){IsBackground=true}.Start();
    var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(data,"WebView"),new CoreWebView2EnvironmentOptions("--disable-background-networking --disable-features=msEdgeSidebarV2"));
    await view.EnsureCoreWebView2Async(env);
    var core=view.CoreWebView2;
    core.Settings.AreDevToolsEnabled=false;
    core.Settings.AreDefaultContextMenusEnabled=true;
    core.ContextMenuRequested+=TextMenu;
    core.Settings.AreHostObjectsAllowed=false;
    core.Settings.IsStatusBarEnabled=false;
    core.Settings.IsBuiltInErrorPageEnabled=false;
    core.SetVirtualHostNameToFolderMapping("app.qset.local",Path.Combine(Boot.Root,"desktop","ui"),CoreWebView2HostResourceAccessKind.Deny);
    core.NavigationStarting+=(sender,a)=>{if(!a.Uri.StartsWith("https://app.qset.local/"))a.Cancel=true;};
    core.NewWindowRequested+=(sender,a)=>a.Handled=true;
    core.PermissionRequested+=(sender,a)=>a.State=CoreWebView2PermissionState.Deny;
    core.DownloadStarting+=(sender,a)=>a.Cancel=true;
    core.WebMessageReceived+=OnMessage;
    if(Boot.Verify)await core.AddScriptToExecuteOnDocumentCreatedAsync("window.doLocal="+(Array.IndexOf(Environment.GetCommandLineArgs(),"--local-e2e")>=0?"true":"false")+";"+File.ReadAllText(Path.Combine(Boot.Root,"desktop","test",Boot.OpenThread!=Guid.Empty?"link-native.js":Array.IndexOf(Environment.GetCommandLineArgs(),"--core-e2e")>=0?"core-native.js":Array.IndexOf(Environment.GetCommandLineArgs(),"--evolution-e2e")>=0?"evolution-native.js":Array.IndexOf(Environment.GetCommandLineArgs(),"--mission-e2e")>=0?"mission-native.js":Array.IndexOf(Environment.GetCommandLineArgs(),"--interaction-e2e")>=0?"interaction-native.js":Array.IndexOf(Environment.GetCommandLineArgs(),"--resources-e2e")>=0?"resources-native.js":Array.IndexOf(Environment.GetCommandLineArgs(),"--real-e2e")>=0?"real-native.js":Array.IndexOf(Environment.GetCommandLineArgs(),"--cross-e2e")>=0?"cross-native.js":Array.IndexOf(Environment.GetCommandLineArgs(),"--computer-e2e")>=0?"computer-native.js":Array.IndexOf(Environment.GetCommandLineArgs(),"--library-e2e")>=0?"library-native.js":verifyEngineering?"engineering-native.js":"native.js")));
    core.Navigate("https://app.qset.local/index.html");
    StartEngine();
   }catch(Exception ex){Boot.Fail(ex);}
  };
  FormClosing+=async(s,e)=>{
    if(closing||Boot.Verify||engine==null||engine.HasExited)return;
    e.Cancel=true;
    if(exiting)return;
    exiting=true;
    try {
      await view.CoreWebView2.ExecuteScriptAsync("window.flushDraft && window.flushDraft()");
      await System.Threading.Tasks.Task.Delay(85);
      engine.StandardInput.Close();
      await System.Threading.Tasks.Task.Run(()=>engine.WaitForExit(6500));
    }catch{}
    closing=true;
    Close();
  };
  FormClosed+=(s,e)=>{closing=true;if(job!=IntPtr.Zero)CloseHandle(job);view.Dispose();};
 }
 bool exiting;
 void StartEngine(){
  job=CreateJobObject(IntPtr.Zero,null);
  IntPtr block=Marshal.AllocHGlobal(144);
  bool ok;
  try{
   Marshal.Copy(new byte[144],0,block,144);Marshal.WriteInt32(block,16,0x2000);
   ok=SetInformationJobObject(job,9,block,144);
  }finally{Marshal.FreeHGlobal(block);}
  if(!ok)throw new Exception("无法创建隔离进程组");
  var p=new ProcessStartInfo(File.ReadAllText(Path.Combine(Boot.Bin,"node-path.txt")),"desktop/main.mjs"){
   WorkingDirectory=Boot.Root,UseShellExecute=false,RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,CreateNoWindow=true,
   StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8};
  p.EnvironmentVariables["QSET_DATA"]=data;
  engine=Process.Start(p);
  if(!AssignProcessToJobObject(job,engine.Handle)){engine.Kill();throw new Exception("无法绑定后台进程");}
  engine.OutputDataReceived+=(s,e)=>{
    if(e.Data==null||closing)return;
    try{BeginInvoke((Action)(()=>{if(closing)return;view.CoreWebView2.PostWebMessageAsJson(e.Data);}));}catch{}
  };
  engine.ErrorDataReceived+=(s,e)=>{if(e.Data!=null&&!closing)File.AppendAllText(Path.Combine(data,"engine-error.txt"),e.Data+Environment.NewLine);};
  engine.Exited+=(s,e)=>{if(!closing&&!exiting)try{BeginInvoke((Action)(()=>{if(!closing&&!exiting)Boot.Fail(new Exception("后台进程退出，请检查本地日志。"));}));}catch{}};
  engine.EnableRaisingEvents=true;
  engine.BeginOutputReadLine();engine.BeginErrorReadLine();
 }
 async void OnMessage(object sender,CoreWebView2WebMessageReceivedEventArgs e){
  if(!e.Source.StartsWith("https://app.qset.local/")||closing)return;
  try{
   string text=e.WebMessageAsJson;
   var msg=js.Deserialize<System.Collections.Generic.Dictionary<string,object>>(text);
   string op=(string)msg["op"];
   if(Boot.Verify&&op=="probeTextMenu"){
    var pos=(System.Collections.Generic.Dictionary<string,object>)msg["args"];
    var probe=menuProbe=new System.Threading.Tasks.TaskCompletionSource<object>(System.Threading.Tasks.TaskCreationOptions.RunContinuationsAsynchronously);
    try{
     foreach(string type in new[]{"mousePressed","mouseReleased"}){
      var mouse=new {type=type,button="right",clickCount=1,x=pos["x"],y=pos["y"]};
      await view.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",js.Serialize(mouse));
     }
     await System.Threading.Tasks.Task.WhenAny(probe.Task,System.Threading.Tasks.Task.Delay(2500));
     view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],result=probe.Task.IsCompleted?probe.Task.Result:null}));
    }finally{menuProbe=null;}
    return;
   }
   if(op=="linksReady"){
    linksReady=true;
    view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],result=true}));
    DispatchLink();return;
   }
   if(op=="saveTranscript"||op=="openStudio"){
    try{
     string result="";
     if(op=="openStudio"){
      var path=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Q-set Studio","strata-studio.exe");
      if(!File.Exists(path))throw new Exception("未找到已安装的 Q-set Studio。");
      var running=Process.GetProcessesByName("strata-studio");
      if(running.Length>0){
       var h=running[0].MainWindowHandle;
       if(h==IntPtr.Zero)throw new Exception("Studio 已在运行，请从任务栏打开。");
       Boot.ShowWindow(h,9);Boot.SetForegroundWindow(h);
      }else Process.Start(new ProcessStartInfo(path){UseShellExecute=true});
     }else{
      var payload=(System.Collections.Generic.Dictionary<string,object>)msg["args"];
      string ext,label;
      switch((string)payload["format"]){
       case "markdown":ext="md";label="Markdown";break;
       case "json":ext="json";label="JSON";break;
       case "latex":ext="tex";label="LaTeX";break;
       case "pdf":ext="pdf";label="PDF";break;
       default:throw new Exception("不支持的文件格式");
      }
      using(var dlg=new SaveFileDialog{InitialDirectory=Boot.Root,DefaultExt=ext,AddExtension=true,OverwritePrompt=true,RestoreDirectory=true,FileName=Path.GetFileName((string)payload["stem"])+"."+ext,Filter=label+"|*."+ext}){
       if(Boot.Verify)result=Path.Combine(data,"test-export."+ext);
       else if(dlg.ShowDialog(this)==DialogResult.OK)result=Path.GetFullPath(dlg.FileName);
       if(result.Length!=0){
        if(!result.StartsWith(@"F:\",StringComparison.OrdinalIgnoreCase)||!result.EndsWith("."+ext,StringComparison.OrdinalIgnoreCase))throw new Exception("请保存到 F 盘，保留原文件扩展名。");
        string staging=Path.Combine(Path.GetDirectoryName(result),".qset-"+Guid.NewGuid().ToString("N")+"."+ext);
        try{
         if(ext=="pdf"){
          var core=view.CoreWebView2;
          var print=core.Environment.CreatePrintSettings();
          print.ShouldPrintBackgrounds=true;print.ShouldPrintHeaderAndFooter=false;
          print.PageWidth=210d/25.4;print.PageHeight=297d/25.4;
          if(!await core.PrintToPdfAsync(staging,print))throw new IOException("PDF 生成失败");
         }else File.WriteAllText(staging,(string)payload["text"],new UTF8Encoding(false));
         if(File.Exists(result))File.Replace(staging,result,null);
         else File.Move(staging,result);
        }finally{if(File.Exists(staging))File.Delete(staging);}
       }
      }
     }
     view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],result=result}));
    }catch(Exception problem){view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],error=problem.Message}));}
    return;
   }
   if(op=="officeFile"||op=="productFile"){
    try{
    var payload=(System.Collections.Generic.Dictionary<string,object>)msg["args"];
    Guid runId;
    var name=op=="productFile"?"index.html":payload["file"] as string;
    if(!Guid.TryParse((string)payload["run"],out runId)||(op!="productFile"&&name!="Brief.docx"&&name!="Table.xlsx"))
     throw new Exception("无效交付文件");
    string path=Path.Combine(data,"runs",runId.ToString(),"delivery",name);
    if(!File.Exists(path)||(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)
     throw new Exception("交付文件不可用");
    if(op=="productFile"){
     if((new DirectoryInfo(Path.GetDirectoryName(path)).Attributes&FileAttributes.ReparsePoint)!=0)throw new Exception("无效成品目录");
     using(var sha=System.Security.Cryptography.SHA256.Create())
     using(var file=File.OpenRead(path)){
      string digest=BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant();
      if(digest!=(payload["sha256"] as string))throw new Exception("成品文件已变化，请重新验收");
     }
    }
    if(!Boot.Verify)Process.Start(new ProcessStartInfo(path){UseShellExecute=true});
    view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],result=true}));
    }catch(Exception problem){view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],error=problem.Message}));}
    return;
   }
   if(op=="delivery"){
    var payload=(System.Collections.Generic.Dictionary<string,object>)msg["args"];
    Guid runId;
    if(Guid.TryParse((string)payload["run"],out runId)){
      string folder=Path.Combine(data,"runs",runId.ToString(),"delivery");
      if(Directory.Exists(folder))Process.Start(new ProcessStartInfo(folder){UseShellExecute=true});
    }
    view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],result=true}));return;
   }
   if(op=="openPaper"){
    try{
     var payload=(System.Collections.Generic.Dictionary<string,object>)msg["args"];
     Uri url;
     if(!Uri.TryCreate(payload["url"] as string,UriKind.Absolute,out url)||url.Scheme!="https"||!url.IsDefaultPort||url.UserInfo.Length!=0||
        !(url.Host=="doi.org"&&url.AbsolutePath.StartsWith("/10.")||url.Host=="openalex.org"&&url.AbsolutePath.StartsWith("/W")||url.Host=="europepmc.org"&&url.AbsolutePath.StartsWith("/article/")))
      throw new Exception("不支持此论文地址");
     if(!Boot.Verify)Process.Start(new ProcessStartInfo(url.AbsoluteUri){UseShellExecute=true});
     view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],result=true}));
    }catch(Exception problem){view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],error=problem.Message}));}
    return;
   }
   if(op=="copy"){
    try{
     var payload=(System.Collections.Generic.Dictionary<string,object>)msg["args"];
     string content=(string)payload["text"];
     if(Boot.Verify)File.WriteAllText(Path.Combine(data,content.StartsWith("qset-agent://")?"test-link.txt":content.StartsWith("# ")?"test-markdown.txt":"test-path.txt"),content,new UTF8Encoding(false));
     else Clipboard.SetText(content);
     view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],result=true}));
    }catch(Exception problem){view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],error=problem.Message}));}
    return;
   }
   if(op=="pickModel"){
    using(var picker=new OpenFileDialog{Title="选择已在 Studio 验证的 GGUF 模型（分片请选择第一片）",Filter="GGUF 模型|*.gguf",CheckFileExists=true,RestoreDirectory=true}){
     string result=picker.ShowDialog(this)==DialogResult.OK?picker.FileName:"";
     view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],result=result}));
    }
    return;
   }
   if(op=="pick"){
    using(var picker=new FolderBrowserDialog{Description="选择 F 盘上的项目文件夹",SelectedPath=@"F:\",ShowNewFolderButton=true}){
     string result=picker.ShowDialog(this)==DialogResult.OK?picker.SelectedPath:"";
     view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],result=result}));
    }
    return;
   }
   if(Boot.Verify&&(op=="capture"||op=="captureDelivery")){
     using(var f=File.Create(Path.Combine(data,op=="captureDelivery"?"delivery.png":"preview.png")))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,f);
     view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=msg["id"],result=true}));return;
   }
   if(Boot.Verify&&op=="done"){
    File.WriteAllText(Path.Combine(data,"native.json"),text);Close();return;
   }
   byte[] bytes=Encoding.UTF8.GetBytes(text+"\n");
   engine.StandardInput.BaseStream.Write(bytes,0,bytes.Length);
   engine.StandardInput.BaseStream.Flush();
  }catch(Exception ex){Boot.Fail(ex);}
 }
}
