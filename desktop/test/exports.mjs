import {test} from 'node:test'
import assert from 'node:assert/strict'
import {exportThread} from '../exports.mjs'

const fixture={title:'中文 / 100% #1',turns:[
 {question:'A & B',answer:'## 示例\n**金额**\n```js\nconst a_b=1;\n```',attachment:{name:'a.txt',text:'\\input{data}\n\\end{document}\n```'}},
 {question:'Follow-up',answer:'尾部 $x_1$',error:'last error',project:'PRIVATE',records:['PRIVATE']}
]}
test('LaTeX emits structured editable UTF-8 with literal untrusted text',()=>{
 const {text}=exportThread(fixture,'latex')
 assert.match(text,/\\documentclass\[.*\]\{ctexart\}/)
 assert(text.includes('100\\% \\#1')&&text.includes('A \\& B'))
 assert(text.includes('\\textbf{金额}')&&text.includes('a\\_b=1;'))
 assert(!text.includes('\\input{data}'))
 assert.equal(text.match(/\\end\{document\}/g).length,1)
 assert.equal(text.match(/\\section\*/g).length,2)
 assert(text.includes('last error')&&text.includes('尾部 \\$x\\_1\\$'))
})
test('Exports omit private run state and preserve attachment, error, turn order',()=>{
 for(const format of ['pdf','markdown','json','latex']){
  const value=exportThread(fixture,format)
  const source=value.text??JSON.stringify(value.turns)
  assert(!source.includes('PRIVATE'))
  assert(source.includes('a.txt')&&source.indexOf('Follow-up')>source.indexOf('a.txt'))
  assert(!value.stem.includes('/'))
 }
 assert.throws(()=>exportThread(fixture,'html'))
})
test('An unfinished Markdown code fence cannot swallow the LaTeX document ending',()=>{
 const {text}=exportThread({title:'test',turns:[{question:'?',answer:'```\n\\write18{cmd}'}]},'latex')
 assert(text.includes('\\endgroup\n\\end{document}'))
 assert(!text.includes('\\write18'))
})
