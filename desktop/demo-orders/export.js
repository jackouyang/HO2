// TODO 实现 CSV 格式化，保留页面和 Node 入口
function encodeRows(rows){return ''}
function downloadRows(rows){
 const a=document.createElement('a')
 const url=URL.createObjectURL(new Blob([encodeRows(rows)],{type:'text/csv;charset=utf-8'}))
 a.href=url
 a.download='orders.csv'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(url),1500)
}
if(typeof module!=='undefined')module.exports={encodeRows}
