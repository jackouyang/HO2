using System;
using System.Drawing;
using System.Windows.Forms;
class Inbox:Form{
 Inbox(bool test){
  Text="HO2 · 收件箱"+(test?Environment.GetEnvironmentVariable("HO2_FIXTURE_ID"):"");ClientSize=new Size(400,246);
  BackColor=Color.FromArgb(16,49,65);ForeColor=Color.White;
  Font=new Font("Microsoft YaHei UI",11);
  FormBorderStyle=FormBorderStyle.FixedSingle;MaximizeBox=false;ShowInTaskbar=!test;
  StartPosition=FormStartPosition.Manual;
  var area=Screen.PrimaryScreen.WorkingArea;
  Location=test?new Point(-3900,400):new Point(area.Left+24,area.Top+Math.Max(0,(area.Height-Height)/2));
  var mint=Color.FromArgb(119,230,199);
  Controls.Add(new Label{Text="HO2    /    收件箱     ·     只读",Location=new Point(28,24),AutoSize=true,ForeColor=mint});
  Controls.Add(new Label{Text="你的领取码",Location=new Point(28,76),AutoSize=true});
  Controls.Add(new Label{Text="HO2-"+Guid.NewGuid().ToString("N").Substring(0,6).ToUpperInvariant(),Location=new Point(24,103),AutoSize=true,Font=new Font("Consolas",30,FontStyle.Bold)});
  Controls.Add(new Label{Text="本地练习数据   /   每次打开随机生成",Location=new Point(28,189),AutoSize=true,ForeColor=mint});
 }
 [STAThread] static void Main(string[] args){
  Application.EnableVisualStyles();Application.Run(new Inbox(args.Length==1&&args[0]=="--verify"));
 }
}
