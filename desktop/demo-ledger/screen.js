const byId=id=>document.getElementById(id)
let entries=[]
function show(note){
 byId('status').textContent=note
 byId('total').textContent=entries.reduce((s,r)=>s+r.amount,0).toFixed(2)
 byId('count').textContent=entries.length+' 笔'
 byId('empty').hidden=entries.length>0
 byId('rows').replaceChildren(...entries.map(r=>{
  const row=document.createElement('tr')
  for(const value of [r.id,r.name,r.amount.toFixed(2)]){
   const cell=document.createElement('td');cell.textContent=value;row.append(cell)
  }
  return row
 }))
}
byId('sample').onclick=()=>{byId('csv').value='id,name,amount\nA01,设计费,3800\nA02,样品费,125.6\nA01,设计费,3800'}
byId('apply').onclick=()=>{
 const result=merge(entries,byId('csv').value)
 const added=result.rows.length-entries.length
 entries=result.rows
 show('新增 '+added+' 笔，跳过重复 '+result.duplicates+' 笔，格式错误 '+result.errors+' 笔')
}
byId('reset').onclick=()=>{entries=[];show('等待导入')}
