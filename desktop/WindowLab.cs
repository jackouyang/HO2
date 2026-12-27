using System;
using System.Drawing;
using System.Windows.Forms;

class Lab:Form {
 readonly Label receipt,stage;
 readonly TextBox input;
 static Color Ink=Color.FromArgb(18,49,63),Teal=Color.FromArgb(0,118,102);
 static Label Caption(string label,int x,int y,int size,Color color){
  return new Label{Text=label,Location=new Point(x,y),AutoSize=true,ForeColor=color,Font=new Font("Microsoft YaHei UI",size,FontStyle.Regular)};
 }
 Lab(bool test){
  Text="HO2 · 自助领取台"+(test?Environment.GetEnvironmentVariable("HO2_FIXTURE_ID"):"");ClientSize=new Size(475,305);
  Font=new Font("Microsoft YaHei UI",11);BackColor=Color.White;ForeColor=Ink;
  FormBorderStyle=FormBorderStyle.FixedSingle;MaximizeBox=false;
  StartPosition=FormStartPosition.Manual;
  var area=Screen.PrimaryScreen.WorkingArea;
  Location=test?new Point(-3100,40):new Point(Math.Max(area.Left,area.Right-Width-24),Math.Max(area.Top,area.Top+(area.Height-Height)/2));
  ShowInTaskbar=!test;
  input=new TextBox{AccessibleName="领取码",Location=new Point(30,130),Width=260,MaxLength=24,Font=new Font("Consolas",16)};
  var confirm=new Button{Text="核对领取码",Top=126,Left=303,Width=140,Height=40,FlatStyle=FlatStyle.Flat,ForeColor=Color.White,BackColor=Teal};
  confirm.FlatAppearance.BorderSize=0;
  stage=Caption("等待填写",30,193,10,Teal);
  receipt=Caption("尚未核对",28,218,15,Ink);
  confirm.Click+=(s,e)=>{
   if(input.Text.Trim().Length==0){stage.Text="请先输入领取码";return;}
   stage.Text="练习完成";receipt.Text="已核对 "+input.Text.Trim();
  };
  AcceptButton=confirm;
  Controls.AddRange(new Control[]{Caption("HO2    /    仅在本机练习",26,19,10,Teal),Caption("自助领取台",25,48,19,Ink),Caption("领取码",27,99,10,Ink),input,confirm,stage,receipt,Caption("仅限练习，不写文件，不发送任何数据。",27,268,9,Color.SlateGray)});
 }
 [STAThread] static void Main(string[] args){
  Application.EnableVisualStyles();Application.Run(new Lab(args.Length==1&&args[0]=="--verify"));
 }
}
