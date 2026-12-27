import {test as suite} from 'node:test'
import assert from 'node:assert/strict'
import {evaluate} from '../support/test-host.mjs'
import {readFileSync} from 'node:fs'
suite('Q4 · threads',()=>{const out=evaluate(readFileSync(new URL('../threads.mjs',import.meta.url),'utf8').split('\nexport {')[0],readFileSync(new URL('q4/threads.qtest.js',import.meta.url),'utf8'));assert(!out.error,out.error);assert.deepEqual(out.fail,[]);assert(out.pass.length>=6);console.log('threads',out.pass.length)})
suite('Q4 · references',()=>{const out=evaluate(readFileSync(new URL('../references.mjs',import.meta.url),'utf8').split('\nexport {')[0],readFileSync(new URL('q4/references.qtest.js',import.meta.url),'utf8'));assert(!out.error,out.error);assert.deepEqual(out.fail,[]);assert(out.pass.length>=6);console.log('references',out.pass.length)})
suite('Q4 · transcript',()=>{const out=evaluate(readFileSync(new URL('../transcript.mjs',import.meta.url),'utf8').split('\nexport {')[0],readFileSync(new URL('q4/transcript.qtest.js',import.meta.url),'utf8'));assert(!out.error,out.error);assert.deepEqual(out.fail,[]);assert(out.pass.length>=6);console.log('transcript',out.pass.length)})
suite('Q4 · stream-events',()=>{const out=evaluate(readFileSync(new URL('../stream-events.mjs',import.meta.url),'utf8').split('\nexport {')[0],readFileSync(new URL('q4/stream-events.qtest.js',import.meta.url),'utf8'));assert(!out.error,out.error);assert.deepEqual(out.fail,[]);assert(out.pass.length>=6);console.log('stream-events',out.pass.length)})

for(const name of ['quality','stack','escalation','retrospective','board']){
 suite('Q4 · '+name,()=>{
  const code=readFileSync(new URL(name==='board'?'q4/board.js':'../'+name+'.mjs',import.meta.url),'utf8').split(/\r?\nexport \{/)[0]
  const out=evaluate(code,readFileSync(new URL('q4/'+name+'.qtest.js',import.meta.url),'utf8'))
  assert(!out.error,out.error)
  assert.deepEqual(out.fail,[])
  assert(out.pass.length>=6)
  console.log(name,out.pass.length)
 })
}
