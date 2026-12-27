const {test}=require('node:test')
const assert=require('node:assert/strict')
const {merge}=require('./ledger.js')
test('each nonblank line needs exactly 3 fields, count short and extra lines as errors',()=>{
 const result=merge([],'a,b\nx,y,5,6\nz,N,0')
 assert.deepEqual(result,{rows:[{id:'z',name:'N',amount:0}],duplicates:0,errors:2})
})
test('decimal cents and Unicode keep their names and order after a repeat',()=>{
 const input=' 甲 , 归档 , 0.01\r\n乙,设计,20.90\r\n甲,后来的,200'
 const a=merge([],input)
 assert.deepEqual(a.rows,[{id:'甲',name:'归档',amount:0.01},{id:'乙',name:'设计',amount:20.9}])
 assert.deepEqual(merge(a.rows,input),{rows:a.rows,duplicates:3,errors:0})
})
