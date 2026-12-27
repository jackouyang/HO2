using System;
using System.IO;
using System.Text;
using System.Globalization;
using System.Diagnostics;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;

// One task per STA process. Only create fresh documents. No attachment to a running object table.
class OfficeDriver {
 public class Sheet {public string[] columns;public object[][] rows;public string op;public int column;}
 public class Order {public string title,body;public bool word;public Sheet sheet;}
 static JavaScriptSerializer json=new JavaScriptSerializer();
 static string root=Environment.CurrentDirectory;
 static string xlsx=Path.Combine(root,"Table.xlsx"),docx=Path.Combine(root,"Brief.docx");
 static string result="";
 static void Check(){
  if(File.Exists(Path.Combine(root,"cancel")))throw new Exception("已停止操作");
 }
 static void Log(string msg){
  Console.WriteLine(json.Serialize(new {progress=msg}));
 }
 static void Close(dynamic obj){
  if(obj==null)return;
  try{obj.Close(false);}catch{}
 }
 static void Release(dynamic app,bool own){
  if(app==null)return;
  try{if(own)app.Quit();}catch{}
  try{Marshal.FinalReleaseComObject(app);}catch{}
 }
 static void Text(dynamic cell,string value){
  cell.NumberFormat="@";
  cell.Value2=value;
  if((bool)cell.HasFormula)throw new Exception("非预期公式");
 }
 static void Spreadsheet(Order order){
  dynamic excel=null,book=null,check=null;
  bool own=false;
  try{
   Check();
   excel=Activator.CreateInstance(Type.GetTypeFromProgID("Excel.Application",true));
   if((bool)excel.Visible||(int)excel.Workbooks.Count!=0)throw new Exception("未获得独立 Excel 实例");
   own=true;
   excel.AutomationSecurity=3;excel.DisplayAlerts=false;excel.EnableEvents=false;
   Log("Excel 已启动 · 新建独立工作簿");
   book=excel.Workbooks.Add(-4167);
   dynamic page=book.Worksheets[1];
   page.Name="Data";
   var s=order.sheet;
   int n=s.rows.Length,k=s.columns.Length;
   for(int j=0;j<k;j++)Text(page.Cells[1,j+1],s.columns[j]);
   for(int i=0;i<n;i++){
    Check();
    for(int j=0;j<k;j++){
     object value=s.rows[i][j];
     dynamic cell=page.Cells[i+2,j+1];
     if(value is string)Text(cell,(string)value);
     else cell.Value2=Convert.ToDouble(value,CultureInfo.InvariantCulture);
    }
   }
   dynamic table=page.ListObjects.Add(1,page.Range[page.Cells[1,1],page.Cells[n+1,k]],Type.Missing,1);
   table.TableStyle="TableStyleMedium4";
   page.Rows[1].RowHeight=24;
   dynamic header=page.Range[page.Cells[1,1],page.Cells[1,k]];
   header.Interior.Color=0x433112;header.Font.Color=0xFFFFFF;header.Font.Bold=true;
   int c=s.column+1;
   string label="";
   if(s.op!="none"){
    if(s.op=="sum")label="合计";
    else if(s.op=="average")label="平均值";
    else if(s.op=="min")label="最小值";
    else if(s.op=="max")label="最大值";
    else throw new Exception("不支持该运算");
    string col=((char)(64+c)).ToString();
    dynamic total=page.Cells[n+3,c];
    total.Formula="="+s.op.ToUpperInvariant()+"("+col+"2:"+col+(n+1)+")";
    Text(page.Cells[n+3,c==1?2:1],label);
    excel.Calculate();
    total.Font.Bold=true;total.Interior.Color=0xDCF4C8;
   }
   page.UsedRange.Columns.AutoFit();
   for(int i=1;i<=k;i++)page.Columns[i].ColumnWidth=Math.Max(15,Math.Min(52,(double)page.Columns[i].ColumnWidth+3));
   Check();
   book.SaveAs(xlsx,51);book.Close(false);book=null;
   check=excel.Workbooks.Open(xlsx,0,true);
   dynamic saved=check.Worksheets[1];
   for(int i=0;i<n;i++)for(int j=0;j<k;j++){
    object actual=saved.Cells[i+2,j+1].Value2,expected=s.rows[i][j];
    bool same=expected is string ? (string)expected==Convert.ToString(actual,CultureInfo.InvariantCulture) :
     actual!=null && Convert.ToDouble(expected)==Convert.ToDouble(actual);
    if(!same)throw new Exception("Excel 回读与输入不一致");
   }
   if(s.op!="none"){
    dynamic total=saved.Cells[n+3,c];
    if(!(bool)total.HasFormula||!(total.Value2 is double))throw new Exception("未读到有效公式结果");
    result=s.columns[c-1]+" · "+label+" "+((double)total.Value2).ToString("G15",CultureInfo.InvariantCulture);
   }else result="已核对 "+n+" 行、"+k+" 列";
   Log("Excel 已重新打开并核对数据 · "+result);
  }finally{Close(check);Close(book);Release(excel,own);}
 }
 static void Document(Order order){
  dynamic word=null,doc=null,check=null;
  bool own=false;
  try{
   Check();
   word=Activator.CreateInstance(Type.GetTypeFromProgID("Word.Application",true));
   if((bool)word.Visible||(int)word.Documents.Count!=0)throw new Exception("未获得独立 Word 实例");
   own=true;
   word.AutomationSecurity=3;word.DisplayAlerts=0;
   Log("Word 已启动 · 新建独立文档");
   doc=word.Documents.Add();
   string body=order.body.Replace("\r\n","\n").Replace('\n','\r');
   string expected=order.title+"\r"+(result==""?"":result+"\r")+body;
   doc.Content.Text=expected;
   dynamic title=doc.Paragraphs[1].Range;
   title.Font.Size=22;title.Font.Bold=1;title.Font.Color=0x433112;
   title.ParagraphFormat.SpaceAfter=14;
   if(result!=""){
    dynamic second=doc.Paragraphs[2].Range;
    second.Font.Size=15;second.Font.Bold=1;second.Font.Color=0x627000;
   }
   var s=order.sheet;
   int count=s==null?0:Math.Min(20,s.rows.Length);
   if(s!=null){
    string caption=count<s.rows.Length?"明细（前 20 行，完整数据见 Excel）":"数据明细";
    doc.Content.InsertAfter("\r"+caption+"\r");
    int start=doc.Content.End-1;
    dynamic table=doc.Tables.Add(doc.Range(start,start),count+1,s.columns.Length);
    table.AutoFitBehavior(2);
    table.Range.Font.Size=10;
    table.Range.Font.Bold=0;
    table.Range.Font.Color=0x433112;
    table.Range.ParagraphFormat.SpaceAfter=5;
    table.Range.ParagraphFormat.SpaceBefore=5;
    for(int i=0;i<=count;i++){
     Check();
     dynamic row=table.Rows[i+1];
     row.Shading.BackgroundPatternColor=i==0?0x433112:i%2==0?0xEFF8EB:0xFFFFFF;
     for(int j=0;j<s.columns.Length;j++){
      dynamic cell=table.Cell(i+1,j+1);
      cell.Range.Text=i==0?s.columns[j]:Convert.ToString(s.rows[i-1][j],CultureInfo.InvariantCulture).Replace('\n',' ');
     }
    }
    table.Rows[1].Range.Font.Color=0xFFFFFF;
    table.Rows[1].Range.Font.Bold=1;
   }
   Check();
   doc.SaveAs2(docx,16,Type.Missing,Type.Missing,false);
   doc.Close(0);doc=null;
   check=word.Documents.Open(docx,false,true,false);
   string actual=check.Content.Text;
   if(!actual.StartsWith(expected+"\r",StringComparison.Ordinal))throw new Exception("Word 文档回读与预期不一致");
   if(s!=null){
    dynamic table=check.Tables[1];
    for(int i=0;i<count;i++)for(int j=0;j<s.columns.Length;j++){
     string value=table.Cell(i+2,j+1).Range.Text;
     if(value.TrimEnd('\r','\a')!=Convert.ToString(s.rows[i][j],CultureInfo.InvariantCulture).Replace('\n',' '))
      throw new Exception("Word 表格回读不一致");
    }
   }
   Log("Word 已重新打开并核对全文");
  }finally{Close(check);Close(doc);Release(word,own);}
 }
 [STAThread] static void Main(){
  Console.InputEncoding=Console.OutputEncoding=new UTF8Encoding(false);
  try{
   if(!root.StartsWith(@"F:\",StringComparison.OrdinalIgnoreCase)||!Path.GetFileName(root).StartsWith("office-")||File.Exists(xlsx)||File.Exists(docx))
    throw new Exception("需要全新的 F 盘工作目录");
   var order=json.Deserialize<Order>(Console.In.ReadToEnd());
   if(order.sheet!=null)Spreadsheet(order);
   if(order.word)Document(order);
   Check();
   Console.WriteLine(json.Serialize(new {ok=true,result}));
  }catch(Exception e){Console.WriteLine(json.Serialize(new {error=e.Message}));}
 }
}
