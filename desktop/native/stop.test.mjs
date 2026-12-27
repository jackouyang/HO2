import test from 'node:test'
import assert from 'node:assert/strict'
import {decide,valueOfTrying,dominates} from './stop.mjs'
const a={remaining:{calls:10,ms:5000},step:{calls:2,ms:1000},reserve:{calls:1,ms:1000},limit:4,hard:true,ratings:[4,4,4]}
const go=x=>decide({...a,...x}).action
test('stop at target, not at exhaustion',()=>assert.equal(go({}),'deliver'))
test('no release of failed product',()=>{
 for(const x of [{cycle:true},{stale:3},{limit:0},{actionable:false}])assert.equal(go({...x,hard:false}),'blocked')
 assert.equal(go({hard:false,stale:2}),'redirect')
})
test('economics, reserve and rollback',()=>{
 assert.equal(go({ratings:[2,2,3]}),'polish')
 assert.equal(go({ratings:[2,2,3],remaining:{calls:2,ms:5000}}),'deliver')
 assert.equal(go({ratings:[3,4,4],risk:2}),'deliver')
 assert.ok(dominates([4,4],[4,3]))
 assert.ok(!dominates([3,5],[4,4]))
 assert.ok(valueOfTrying(2,5,.3)>valueOfTrying(1,5,.3))
 assert.throws(()=>go({step:{bad:1}}))
})
