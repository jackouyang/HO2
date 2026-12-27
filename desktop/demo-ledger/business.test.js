const {merge}=require('./ledger.js')
const rows=merge(merge([],'A,V,2\nB,Y,4').rows,'B,X,11\nB,Y,4').rows
console.log('QSET_RESULT '+JSON.stringify({duplicateRows:rows.length-new Set(rows.map(x=>x.id)).size}))
