using System;
using System.Drawing;
using System.Windows.Forms;
class Ticket:Form {
 protected override bool ShowWithoutActivation {get{return true;}}
 Ticket(){
  Text="HO2 Window Lab "+System.Diagnostics.Process.GetCurrentProcess().Id;
  StartPosition=FormStartPosition.Manual;Location=new Point(-3400,60);ShowInTaskbar=false;
  ClientSize=new Size(500,225);BackColor=Color.White;
  Font=new Font("Segoe UI",12);
  var heading=new Label{Text="Dispatch desk",Left=24,Top=20,AutoSize=true,ForeColor=Color.Teal};
  var input=new TextBox{Name="code",AccessibleName="Order code",Top=68,Left=24,Width=292};
  var button=new Button{Text="Confirm",Top=65,Left=335,Width=135,Height=38};
  var status=new Label{Text="Pending",Top=134,Left=24,AutoSize=true};
  button.Click+=(s,e)=>{status.Text="Confirmed "+input.Text;};
  input.KeyDown+=(s,e)=>{if(e.KeyCode==Keys.Enter)status.Text="Entered "+input.Text;};
  Controls.AddRange(new Control[]{heading,input,button,status});
  var end=new Timer{Interval=120000};end.Tick+=(s,e)=>Close();end.Start();
 }
 [STAThread] static void Main(){Application.EnableVisualStyles();Application.Run(new Ticket());}
}
