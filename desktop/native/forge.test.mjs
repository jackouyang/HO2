import test from 'node:test'
import assert from 'node:assert/strict'
import {wrapModule,entrySource,installed,readEdits,applyEdits,parse,gather,cost,pool,htmlSource,looping} from './forge.mjs'
import {validChecks} from './observe.mjs'
const run=src=>{const G={};new Function('G','THREE',wrapModule(src).replace(/^export default /,'')+'\ninstall(G,THREE)')(G,{});return G}
test('a module runs whether the model returns a body or a complete function',()=>{
 for(const s of ['G.x=1','function install(G,THREE){\nG.x=1\n}','// note\nfunction install(G, THREE) {\n G.x=1\n}\n','export default function install(G,THREE){\nG.x=1\n}','const install=(G,THREE)=>{G.x=1}','function install(G,THREE){G.x=1}\ninstall(G,THREE)','import * as THREE from "three"\nG.x=1','/* c */\nexport default function install(G,THREE){\nG.x=1\n}','function install(G,THREE){G.x=1}\nexport default install;'])assert.equal(run(s).x,1,s)
})
test('entry lists modules in order and rejects unsafe names',()=>{
 assert.deepEqual(installed(entrySource(['00_core.js','main.js'])),['00_core.js','main.js'])
 assert.throws(()=>entrySource(['../x.js']))
})
test('edits need one unambiguous place and never touch the entry',()=>{
 const src={'a.js':'one\n  two\nthree\ntwo2','entry.js':'x'}
 const raw='原因\n=== a.js\n<<<<<<< SEARCH\none\ntwo\n=======\none\n$& kept\n>>>>>>> REPLACE\n=== entry.js\n<<<<<<< SEARCH\nx\n=======\ny\n>>>>>>> REPLACE'
 const r=applyEdits(src,readEdits(raw))
 assert.equal(r.next['a.js'],'one\n$& kept\nthree\ntwo2');assert.equal(r.next['entry.js'],'x');assert.equal(r.errors.length,1)
 assert.equal(applyEdits({'a.js':'k\nk'},[{file:'a.js',find:'k',replace:'z'}]).touched.length,0)
})
test('issues are weighted so that a missing game outranks a console message',()=>{
 const bad=gather({blocked:'x',errors:[],checks:[]}),small=gather({speed:{drawn:200,p95:17},errors:[{kind:'swallowed',text:'t',at:'',count:1}],checks:[{name:'a',ok:true}],coverage:{'a.js':{ran:.6,idle:[]}}})
 assert(cost(bad)>cost(small));assert.equal(small.length,1)
 assert.equal(cost(gather({speed:{drawn:200},checks:[{name:'a',ok:false,runs:3,fails:1}]})),2.7)
 assert.equal(gather({speed:{drawn:200},coverage:{'b.js':{ran:.01,idle:['f']}}})[0].key,'idle:b.js')
})
test('JSON and HTML answers are normalised, checks are validated',()=>{
 assert.deepEqual(parse('text\n```json\n[{"a":1}]\n```'),[{a:1}])
 assert.match(htmlSource('<html><body><script>x()</script></body></html>'),/entry\.js/);assert.doesNotMatch(htmlSource('<html><body><script>x()</script></body></html>'),/x\(\)/)
 assert(validChecks([{name:'a',steps:[['wait',1]],expect:'true'}]));assert(!validChecks([{name:'a',steps:[['shell','x']],expect:'true'}]))
})
test('two measurements of one build are pooled by rounds',()=>{
 const m=(ok,fails)=>({tag:'t',r:{speed:{drawn:200},checks:[{name:'a',ok,runs:3,fails}]}})
 const p=pool(m(true,0),m(false,2));assert.deepEqual([p.r.checks[0].runs,p.r.checks[0].fails,p.cost],[6,2,2.7])
})
test('repetition is recognised, ordinary code is not',()=>{
 const line=i=>'  const part'+i+' = new THREE.Mesh(geometry'+i+', material); part'+i+'.position.set('+i*.37+', 1, '+i*2+');\n'
 const code=Array.from({length:400},(_,i)=>line(i)).join('')
 assert.equal(looping(code),false);assert.equal(looping(code+'所以我需要重新检查一下武器的位置是否正确。'.repeat(500)),true)
})
