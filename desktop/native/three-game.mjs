import {run as build} from './playable-v2.mjs'
import {contact} from './contact.mjs'
import {join} from 'node:path'
// Additional adjudication for a glancing hit. Keep the strict release ledger
// intact. This cannot certify builds, override a refusal or change a product.
export async function recheck({io,root,logs,signal},trial,destination=logs){
 if(!trial?.r?.collision||trial.r.collision.ok||trial.r.collision.crossed||trial.r.collision.nearest>=.8)return
 const revision=io.stamp(root)
 if(revision!==trial.candidate)throw Error('different build')
 const r=await contact(io.open,root,join(destination,'contact'),trial.r.collision,signal)
 if(io.stamp(root)!==revision)throw Error('changed during test')
 const result={revision,trial:trial.id,normal:r.verdict,gap:r.frames?.at(-1)?.gap,reverse:r.reverse,error:r.error}
 io.journal(join(destination,'adjudication.jsonl'),result)
 return result
}
export async function run(opts){
 await build(opts)
 if(opts.signal.aborted||Date.now()-opts.start>399000)return
 const events=opts.io.rows(join(opts.logs,'decisions.jsonl'))
 const final=events.findLast(t=>t.event==='play'&&t.id.endsWith('-final'))
 return recheck(opts,final)
}
