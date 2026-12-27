import {run as vertical} from './vertical.mjs'
import {run as standard} from './engine.mjs'
// Public Native entry. The workspace specifies its host capabilities.
export function run(opts){
 return opts.io?.profile?.kind==='three-game'?vertical(opts):standard(opts)
}
