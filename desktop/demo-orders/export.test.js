const {test}=require('node:test'), assert=require('node:assert/strict')
const {encodeRows}=require('./export.js')
test('CSV 包含表头，普通值按源列顺序输出',()=>{
 const out=encodeRows([{a:'1',b:'林'}]).replace(/^\uFEFF/,'').trimEnd().replaceAll('\r\n','\n')
 assert.equal(out,'a,b\n1,林')
})
