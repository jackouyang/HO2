import {isBuiltin} from 'node:module'
// Q4 draft, adapted to tokenize strings before looking for imports.
// Only for discovery. Never download a name inferred by this scanner.
export const packageName=name=>typeof name==='string'&&name.length<=214&&/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name)&&!name.split('/').some(s=>/^(?:con|aux|prn|nul|com\d|lpt\d|node_modules|constructor|prototype)(?:\.|$)|\.$/i.test(s))
export function detectImports(text){
 const token=/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\.|[^\x60\\])*\x60|[\w$]+|[^\s]/g
 const tokens=(text.match(token)||[]).filter(t=>!t.startsWith('//')&&!t.startsWith('/*'))
 const out=new Set()
 for(let i=0;i<tokens.length;i++){
  const v=tokens[i]
  if(!/^['"]/.test(v))continue
  const p=tokens[i-1],pp=tokens[i-2]
  if(p!=='from'&&p!=='import'&&!(p==='('&&(pp==='import'||pp==='require')&&tokens[i-3]!=='.'))continue
  const spec=v.slice(1,-1),name=spec.split('/').slice(0,spec.startsWith('@')?2:1).join('/')
  if(packageName(name)&&!isBuiltin(spec)&&!isBuiltin(name))out.add(name)
 }
 return [...out].sort()
}
