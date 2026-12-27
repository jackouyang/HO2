using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Automation;

// One request per process so a stalled accessibility provider cannot freeze the workbench.
class WindowDriver {
 delegate bool EnumProc(IntPtr hwnd,IntPtr lparam);
 [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc fn,IntPtr p);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
 [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h,int kind);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out int pid);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h,StringBuilder b,int n);
 [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
 [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr p);
 [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h,out Box r);
 [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
 [DllImport("user32.dll")] static extern bool ScreenToClient(IntPtr h,ref Point p);
 [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h,out Box r);
 [DllImport("user32.dll")] static extern IntPtr ChildWindowFromPointEx(IntPtr h,Point p,uint flags);
 [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h,uint msg,IntPtr w,IntPtr l,uint flags,uint ms,out IntPtr result);
 struct Box {public int Left,Top,Right,Bottom;}
 public class Target {public long hwnd; public int pid; public string born,title,app;}
 public class Request {public string op,kind,text,stamp,frame;public Target target;public int id,x,y;public bool image;}
 class Item {public int id;public string role,name,value,key,digest;public List<string> actions=new List<string>();public int[] bounds;}
 static JavaScriptSerializer js=new JavaScriptSerializer{MaxJsonLength=4000000};
 static List<AutomationElement> elements=new List<AutomationElement>();
 static List<Item> items=new List<Item>();
 static bool sensitive,limited;
 static Box box;
 static int steps;
 static Target Identify(IntPtr h){
  int pid;
  if(!IsWindowVisible(h)||IsIconic(h)||!IsWindowEnabled(h)||GetAncestor(h,2)!=h||GetWindowThreadProcessId(h,out pid)==0)return null;
  var b=new StringBuilder(512);
  if(GetWindowText(h,b,512)==0)return null;
  using(var p=Process.GetProcessById(pid)){
   string name=p.ProcessName;
   if(p.SessionId!=Process.GetCurrentProcess().SessionId||String.Equals(name,"HO2 Agent",StringComparison.OrdinalIgnoreCase)||String.Equals(name,"Q-set Agent",StringComparison.OrdinalIgnoreCase)||String.Equals(name,"CredentialUIBroker",StringComparison.OrdinalIgnoreCase))return null;
   return new Target{hwnd=h.ToInt64(),pid=pid,born=p.StartTime.ToUniversalTime().Ticks.ToString(),title=b.ToString(),app=name};
  }
 }
 static readonly List<string> contentIds=new List<string>();
 static string Clip(string s){
  if(s==null||s.Length<=180)return s??"";
  // Bound the model input, but bind approval to the complete original text.
  using(var hash=System.Security.Cryptography.SHA256.Create()){
   contentIds.Add(Convert.ToBase64String(hash.ComputeHash(Encoding.Unicode.GetBytes(s))));
  }
  return s.Substring(0,179)+"…";
 }
 static void Walk(AutomationElement a,int depth){
  if(++steps>200||depth>14||items.Count>=90){limited=true;return;}
  var c=a.Current;
  if(c.IsPassword){sensitive=true;return;}
  if(depth!=0&&c.IsOffscreen){
   // A test window can lie entirely outside the virtual display. Only include
   // its visible native child windows, never collapsed virtual controls.
   var childWindow=new IntPtr(c.NativeWindowHandle);
   if(box.Right>GetSystemMetrics(76)&&box.Bottom>GetSystemMetrics(77)
      &&box.Left<GetSystemMetrics(76)+GetSystemMetrics(78)&&box.Top<GetSystemMetrics(77)+GetSystemMetrics(79))return;
   if(childWindow==IntPtr.Zero||!IsWindowVisible(childWindow))return;
  }
  string role=c.ControlType.ProgrammaticName.Replace("ControlType.","");
  var r=c.BoundingRectangle;
  var item=new Item{id=items.Count,role=role,name=Clip(c.Name),value="",key=String.Join(".",a.GetRuntimeId()),
    bounds=new int[]{(int)r.X-box.Left,(int)r.Y-box.Top,(int)r.Width,(int)r.Height}};
  object obj;
  if(a.TryGetCurrentPattern(ValuePattern.Pattern,out obj)){
   var v=((ValuePattern)obj).Current;
   var full=v.Value;
   item.value=Clip(full);
   if(full!=null&&full.Length>180)item.digest=contentIds[contentIds.Count-1];
   if(c.IsEnabled&&!v.IsReadOnly&&role=="Edit"){
    item.actions.Add("set");
    if(c.NativeWindowHandle!=0)item.actions.Add("enter");
   }
  }
  if(c.IsEnabled){
   if(a.TryGetCurrentPattern(InvokePattern.Pattern,out obj))item.actions.Add("click");
   if(a.TryGetCurrentPattern(TogglePattern.Pattern,out obj)){item.actions.Add("toggle");item.value=((TogglePattern)obj).Current.ToggleState.ToString();}
   if(a.TryGetCurrentPattern(SelectionItemPattern.Pattern,out obj)){item.actions.Add("select");item.value=((SelectionItemPattern)obj).Current.IsSelected?"selected":"";}
   if(a.TryGetCurrentPattern(ScrollPattern.Pattern,out obj)&&((ScrollPattern)obj).Current.VerticallyScrollable){
    item.actions.Add("down");item.actions.Add("up");
    item.value=((ScrollPattern)obj).Current.VerticalScrollPercent.ToString("F1");
   }
   if(a.TryGetCurrentPattern(ExpandCollapsePattern.Pattern,out obj)){
    var state=((ExpandCollapsePattern)obj).Current.ExpandCollapseState;
    if(state==ExpandCollapseState.Collapsed||state==ExpandCollapseState.Expanded){
     item.actions.Add(state==ExpandCollapseState.Collapsed?"expand":"collapse");item.value=state.ToString();
    }
   }
  }
  if(item.actions.Count>0||item.name!=""||item.value!=""){items.Add(item);elements.Add(a);}
  var walker=TreeWalker.ControlViewWalker;
  for(var child=walker.GetFirstChild(a);child!=null&&!limited;child=walker.GetNextSibling(child))Walk(child,depth+1);
 }
 static string Snapshot(IntPtr h){
  int w=box.Right-box.Left,height=box.Bottom-box.Top;
  if(w<2||height<2||w>7680||height>4320||(long)w*height>17000000)throw new Exception("窗口尺寸不支持截图");
  using(var b=new Bitmap(w,height)){
   using(var g=Graphics.FromImage(b)){
    var dc=g.GetHdc();
    try{if(!PrintWindow(h,dc,2))throw new Exception("此窗口不支持单独截图");}finally{g.ReleaseHdc(dc);}
   }
   double scale=Math.Min(1.0,Math.Min(1100.0/w,800.0/height));
   using(var small=new Bitmap(b,new Size(Math.Max(1,(int)(scale*w)),Math.Max(1,(int)(scale*height)))))
   using(var stream=new MemoryStream()){
    small.Save(stream,ImageFormat.Jpeg);
    return "data:image/jpeg;base64,"+Convert.ToBase64String(stream.ToArray());
   }
  }
 }
 static void Check(IntPtr h,Target expected){
  if(js.Serialize(Identify(h))!=js.Serialize(expected))throw new Exception("目标窗口已切换、关闭、最小化或被对话框阻挡。请重新选择。");
 }
 // Address messages to the actual child, never the global keyboard or pointer.
 static void Deliver(IntPtr h,Request q,uint message,int w,int l){
  int pid;
  IntPtr result;
  if(h==IntPtr.Zero||GetAncestor(h,2).ToInt64()!=q.target.hwnd||GetWindowThreadProcessId(h,out pid)==0||
     pid!=q.target.pid||!IsWindowEnabled(h)||!IsWindowVisible(h)||
     SendMessageTimeout(h,message,new IntPtr(w),new IntPtr(l),2,600,out result)==IntPtr.Zero)
   throw new Exception("目标控件不可用，已停止。请检查应用状态。");
 }
 static void PointClick(IntPtr hwnd,Request q){
  if(limited||q.x<0||q.x>=1000||q.y<0||q.y>=1000||String.IsNullOrEmpty(q.frame)||q.frame!=Snapshot(hwnd))
   throw new Exception("画面已变化或无法验证，已取消点击。");
  Check(hwnd,q.target);
  var screen=new Point(box.Left+(box.Right-box.Left)*q.x/1000,box.Top+(box.Bottom-box.Top)*q.y/1000);
  var handle=hwnd;
  for(int i=0;i<16;i++){
   var local=screen;
   Box client;
   if(!ScreenToClient(handle,ref local)||!GetClientRect(handle,out client)||local.X<0||local.Y<0||local.X>=client.Right||local.Y>=client.Bottom)
    throw new Exception("点击位置超出窗口客户区");
   var child=ChildWindowFromPointEx(handle,local,7);
   if(child==handle){
    int lp=local.X|(local.Y<<16);
    Deliver(handle,q,0x201,1,lp);
    Deliver(handle,q,0x202,0,lp);
    return;
   }
   if(child==IntPtr.Zero)break;
   handle=child;
  }
  throw new Exception("没有可点击的窗口控件");
 }
 static object Run(Request q){
  if(q.op=="list"){
   var rows=new List<Target>();
   EnumWindows((h,p)=>{try{var t=Identify(h);if(t!=null)rows.Add(t);}catch{}return rows.Count<90;},IntPtr.Zero);
   return rows;
  }
  var hwnd=new IntPtr(q.target.hwnd);
  Check(hwnd,q.target);
  if(!GetWindowRect(hwnd,out box))throw new Exception("无法读取窗口边界");
  Walk(AutomationElement.FromHandle(hwnd),0);
  Check(hwnd,q.target);
  string stamp=js.Serialize(new {items,contentIds});
  if(q.op=="observe"){
   string image=q.image&&!sensitive&&!limited?Snapshot(hwnd):null;
   return new {items,stamp,image,sensitive,limited,width=box.Right-box.Left,height=box.Bottom-box.Top};
  }
  if(sensitive||q.op!="act"||stamp!=q.stamp)
   throw new Exception("窗口内容已变化，操作未执行。请重新观察。");
  if(q.kind=="point"){PointClick(hwnd,q);return true;}
  if(q.id<0||q.id>=items.Count||!items[q.id].actions.Contains(q.kind))
   throw new Exception("窗口内容已变化，操作未执行。请重新观察。");
  var e=elements[q.id];
  if(e.Current.IsPassword||!e.Current.IsEnabled)throw new Exception("不可操作此控件");
  switch(q.kind){
   case "enter":
    var handle=new IntPtr(e.Current.NativeWindowHandle);
    Deliver(handle,q,0x100,13,1);
    Deliver(handle,q,0x101,13,unchecked((int)0xc0000001));
    break;
   case "click": ((InvokePattern)e.GetCurrentPattern(InvokePattern.Pattern)).Invoke();break;
   case "toggle":
    // Classic Button providers may require foreground focus for Toggle().
    // Choose one route before dispatching. Never retry a potentially delivered click.
    var info=e.Current;
    if(info.NativeWindowHandle!=0&&info.ControlType==ControlType.CheckBox&&
       String.Equals(info.ClassName,"Button",StringComparison.OrdinalIgnoreCase))
     Deliver(new IntPtr(info.NativeWindowHandle),q,0x00F5,0,0);
    else ((TogglePattern)e.GetCurrentPattern(TogglePattern.Pattern)).Toggle();
    break;
   case "select": ((SelectionItemPattern)e.GetCurrentPattern(SelectionItemPattern.Pattern)).Select();break;
   case "set":
    if(q.text==null||q.text.Length>1000||q.text.IndexOf('\0')>=0)throw new Exception("无效文本");
    ((ValuePattern)e.GetCurrentPattern(ValuePattern.Pattern)).SetValue(q.text);break;
   case "up": case "down": ((ScrollPattern)e.GetCurrentPattern(ScrollPattern.Pattern)).Scroll(ScrollAmount.NoAmount,q.kind=="up"?ScrollAmount.LargeDecrement:ScrollAmount.LargeIncrement);break;
   case "expand": ((ExpandCollapsePattern)e.GetCurrentPattern(ExpandCollapsePattern.Pattern)).Expand();break;
   case "collapse": ((ExpandCollapsePattern)e.GetCurrentPattern(ExpandCollapsePattern.Pattern)).Collapse();break;
   default:throw new Exception("不支持此动作");
  }
  return true;
 }
 [MTAThread] static void Main(){
  Console.OutputEncoding=new UTF8Encoding(false);
  Console.InputEncoding=new UTF8Encoding(false);
  try{
   SetProcessDpiAwarenessContext(new IntPtr(-4));
   var q=js.Deserialize<Request>(Console.In.ReadToEnd());
   Console.Write(js.Serialize(new {result=Run(q)}));
  }catch(Exception e){Console.Write(js.Serialize(new {error=e.Message}));}
 }
}
