import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {forgeIntent} from '../product/forge-intent.mjs'
import {library} from '../product/forge.mjs'
import {hash} from '../workspace.mjs'
const base=join(import.meta.dirname,'../../.qset-local/tmp');mkdirSync(base,{recursive:true})
const project=files=>{const d=mkdtempSync(join(base,'forge-'));for(const [k,v] of Object.entries(files)){mkdirSync(join(d,k,'..'),{recursive:true});writeFileSync(join(d,k),v)}return d}
test('new browser games go to Forge, including a folder with only a brief',t=>{
 const empty=project({}),brief=project({'FPS-prompt.md':'做一个 Three.js 第一人称射击游戏','index.html':'<body></body>'}),big=project({'js/main.js':'x'.repeat(70000)}),recipe=project({'ho2.product.json':'{}'})
 t.after(()=>{for(const d of [empty,brief,big,recipe])rmSync(d,{recursive:true,force:true})})
 assert(forgeIntent('做一个 FPS 游戏',empty))
 assert.deepEqual(forgeIntent('按 FPS-prompt.md 开发',brief),{briefs:['FPS-prompt.md']})
 for(const q of ['如何做一个 FPS 游戏？','修复登录页面','解释这个游戏','用 Unity 做一个射击游戏','做一个订单管理网页','用 Three.js 开发产品展示页面','只分析，不要修改游戏'])assert.equal(forgeIntent(q,empty),null,q)
 assert.equal(forgeIntent('给游戏开发一个新关卡',big),null)
 assert.equal(forgeIntent('做一个游戏',recipe),null)
})
test('the bundled library is the pinned r170 build',t=>{
 const d=project({});t.after(()=>rmSync(d,{recursive:true,force:true}))
 assert.equal(hash(library(d)),'08fd7545d13d2c7fb65ab691530a802dafefd638596501854f267d0fb13c39e7')
})
