// Native host adapter for synchronously installed ES plugins. A plugin may
// install directly or register one deferred initializer on the shared context.
// Consume the registration before the next plugin can overwrite it.
import {run as dispatch} from './index.mjs'
import {bootstrap,link} from './segments.mjs'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
export function registry(names){
 const init=bootstrap(names).split('export const G = {}')[0]
 return init+[
  'export const G = {}',
  'function mount(part) {',
  '  part(G, THREE)',
  '  if (!Object.hasOwn(G, "install")) return',
  '  const fn = G.install',
  '  delete G.install',
  '  if (typeof fn !== "function") throw Error("Invalid plugin registration")',
  '  if (fn.length >= 2) fn.call(G, G, THREE)',
  '  else fn.call(G, THREE)',
  '}',
  ...names.map((n,i)=>'mount(part'+i+')')
 ].join('\n')+'\n'
}
export async function run(opts){
 const {io,logs}=opts
 const adapter={...io,async invoke(root,ops,op,args={}){
  if(op==='write_file'&&args.name==='entry.js'){
   const names=[...args.content.matchAll(/^import part\d+ from '\.\/(\w+\.js)'/gm)].map(m=>m[1])
   if(names.length&&args.content===bootstrap(names)){
    const content=registry(names)
    const graph=Object.fromEntries(io.list(root).filter(n=>n.endsWith('.js')).map(n=>[n,readFileSync(join(root,n),'utf8')]))
    const check=link({...graph,'entry.js':content},readFileSync(join(root,'lib/three.module.js'),'utf8'))
    io.journal(join(logs,'construction.jsonl'),{event:'validation',label:'registry',names,...check})
    if(!check.ok)throw Error(check.error)
    args={...args,content}
   }
  }
  return io.invoke(root,ops,op,args)
 }}
 return dispatch({...opts,io:adapter})
}
