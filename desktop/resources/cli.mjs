import {ResourceManager} from './manager.mjs'
import {lease} from '../mission.mjs'
const [action,path,option]=process.argv.slice(2)
if(!['status','sync'].includes(action)||!path||![undefined,'--offline','--online'].includes(option))throw Error('status|sync F:\\project [--online|--offline]')
const manager=new ResourceManager()
const release=action==='sync'?lease(manager.check(path)):null
try{
 const result=release?await manager.sync(path,{online:option==='--online'}):manager.status(path)
 console.log(JSON.stringify(result,null,2))
 if(result.warnings.length)process.exitCode=2
}finally{release?.()}
