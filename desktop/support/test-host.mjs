import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Run plain scripts in a short-lived process with no I/O APIs in the context.
// No host objects or callbacks cross the context boundary.
const bootstrap = String.raw`
const vm = require('node:vm')
const context = vm.createContext(Object.create(null), {
  codeGeneration: {strings:false, wasm:false}, microtaskMode:'afterEvaluate'
})
const run = script => vm.runInContext(script, context, {timeout:1500})
try {
  run(setup)
  run(solution)
  run(suite)
  console.log(run('JSON.stringify(report)'))
} catch (error) {
  console.log(JSON.stringify({error:String(error).slice(0,500)}))
}
`
const setup = String.raw`
const report = {pass:[], fail:[]}
let assertions = 0
function equal(a,b) {
  assertions++
  function same(x,y) {
    if (x === y) return true
    if (!x || !y || typeof x !== 'object' || typeof y !== 'object') return false
    if (Array.isArray(x) !== Array.isArray(y)) return false
    return Object.keys(x).length === Object.keys(y).length &&
      Object.keys(x).every(k => Object.hasOwn(y,k) && same(x[k],y[k]))
  }
  if (!same(a,b)) throw Error('expected '+JSON.stringify(b)+', got '+JSON.stringify(a))
}
function test(name, fn) {
  const before = assertions
  try {
    if (report.pass.includes(name)) throw Error('duplicate name')
    fn()
    if (assertions === before) throw Error('no assertion')
    report.pass.push(name)
  } catch(error) { report.fail.push({name,error:String(error).slice(0,500)}) }
}
`
export function evaluate(solution, suite) {
  const input = 'const [setup,solution,suite]=' + JSON.stringify([setup, solution, suite]) + '\n' + bootstrap
  const child = spawnSync(process.execPath, ['--permission','--input-type=commonjs','-'], {
    input, encoding:'utf8', timeout:4000, maxBuffer:65536, windowsHide:true,
    env:{ SystemRoot:process.env.SystemRoot, TEMP:process.cwd(), TMP:process.cwd() }
  })
  if (child.status !== 0) return {error:child.error?.message ?? 'test process failed'}
  return JSON.parse(child.stdout)
}

export function visibleTests(cwd) {
  const read = file => readFileSync(join(cwd, file), 'utf8')
  const solution = read('startup.js')
  const results = {public:evaluate(solution, read('public.js'))}
  try { results.own = evaluate(solution, read('tests.js')) }
  catch (e) { if (e.code !== 'ENOENT') throw e; results.own = {error:'tests.js missing'} }
  return results
}
