import {readdirSync,existsSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {scan,textFile,safe} from '../workspace.mjs'
const create=/做|制作|开发|实现|创建|新建|搭建|构建|生成|写一?个|\b(?:make|build|create|develop|implement|write)\b/i
const never=/只读|仅查看|只检查|仅分析|只分析|先分析|不要(?:修改|更改|写|做)|[?？]|如何|怎么|为什么|解释|讨论|\b(?:read.only|explain|how|why|discuss)\b/i
// Using Three.js alone does not make a page a game; ordinary pages stay with the project flow.
const game=/游戏|射击|\bfps\b|\bgames?\b|3d\s*(?:场景|scene)/i
const native=/unity|unreal|godot|虚幻|pygame|c\+\+|\brust\b|小程序|安卓|\bios\b|控制台|命令行/i
export function briefs(root){
 return readdirSync(root).filter(n=>/\.(?:md|txt)$/i.test(n)&&!/^(?:AGENTS|CLAUDE|LICENSE|CHANGELOG|README)/i.test(n)&&statSync(join(root,n)).size<65536).slice(0,8)
}
// Forge starts a new browser game or 3D page. It must never replace work that already exists.
export function forgeIntent(question,root){
 if(typeof question!=='string'||!create.test(question)||never.test(question)||native.test(question)||existsSync(join(root,'ho2.product.json')))return null
 const named=briefs(root).filter(n=>question.includes(n)||question.includes(n.replace(/\.\w+$/,'')))
 const use=named.length?named:/需求文档|说明文档|目录.{0,6}文档|提示词|\.md|markdown/i.test(question)?briefs(root).slice(0,1):[]
 const brief=use.map(n=>textFile(safe(root,n))).join('\n\n')
 if(!game.test(question+'\n'+brief.slice(0,4000)))return null
 let bytes=0
 try{for(const n of scan(root,{namesOnly:true}).names)if(/\.(?:[cm]?[jt]sx?|vue|svelte)$/i.test(n)&&!/^(?:lib|vendor)\//.test(n))bytes+=statSync(join(root,n)).size}catch{return null}
 if(bytes>60000)return null
 return {briefs:use}
}
