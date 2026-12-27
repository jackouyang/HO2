import {test} from 'node:test'
import assert from 'node:assert/strict'
import {approval,risk} from '../risk.mjs'
import {Computer} from '../computer.mjs'

// Local Q4 proposed these bilingual cases. Include lookalikes and false positives.
test('important operations still require approval',()=>{
 for(const name of ['删除','移除','Delete','Remove','清空','清除','Purge','Drop','Erase','抹除','Discard file','发送','发布','提交','Send','Publish','Submit','Post','Share','Broadcast','推送','转发','上传','Upload','Deploy','Push','Reply','Comment','回复','评论','群发','邮件','Email','Mail','支付','付款','转账','购买','Pay','Payment','Purchase','Buy','Checkout','Order','Transfer','Remit','充值','Donate','打赏','汇款','付费','Subscribe','Billing','下单','结算','授权','更改权限','ＳＥＮＤ','提\u200b交','D&elete','Sign In','执行','Install','Password','close','确认','保存']){
  assert(risk('click',name,'desk'),name)
 }
 for(const name of ['Order code','核对领取码','Search','姓名','领取码'])assert(!risk('set',name,'Desk'),name)
 for(const app of ['WindowsTerminal','pwsh','cmd','powershell'])assert(risk('set','title',app))
 for(const kind of ['point','enter'])assert(risk(kind,'preview','Desk'))
})
const src={app:'Inbox',title:'Source'},dst={app:'Desk',title:'Destination'}
const code='HO2-399'
const field={id:1,role:'Edit',name:'Order code',value:'',actions:['set']}
const source={stamp:'a',items:[{id:1,name:code,value:'',role:'Text',actions:['click']}]}
const runPlan={kind:'set',window:2,id:1,text:code}
test('three policies, original content, unknown edits and generated text',()=>{
 const arg={plan:runPlan,item:field,target:dst,state:source,states:[source],goal:'transfer'}
 const free=(mode,extra)=>!approval(mode,{...arg,...extra})
 assert(!free('ask'));assert(!free('unknown'));assert(free('smart'));assert(free('auto'))
 for(const mode of ['smart','auto']){
  assert(!free(mode,{item:{...field,value:'previous'}}))
  assert(!free(mode,{plan:{...runPlan,text:'model invention'}}))
  assert(!free(mode,{state:{limited:true}}))
  assert(!free(mode,{plan:{kind:'click'},goal:'发送',item:{name:'发送'}}))
 }
 const click={plan:{kind:'click'},goal:'点击「核对总额」',item:{name:'核对总额'}}
 assert(!free('smart',click));assert(free('auto',click));assert(!free('auto',{...click,goal:'do it'}))
})
test('selection is bounded, explicit and one use',async()=>{
 const c=new Computer({driver:async()=>[src,dst]})
 const [a,b]=await c.list()
 const read={key:a.key,readOnly:true},write={key:b.key,readOnly:false}
 for(const set of [[],[read,read],[a],[{...read,key:'fake'}],Array(5).fill(read)])assert.throws(()=>c.scope(set))
 assert.equal(c.scope([read,write])[0].readOnly,true)
 assert.throws(()=>c.scope([read]))
})
for(const scenario of ['smart','read-only','missing-window','bad-window','deny','sensitive','stale-source','different-field','forged-evidence','ask','cancel']){
 test('multi-window '+scenario,async()=>{
  let writes=0,calls=0,confirm=0,reads=0
  const ctrl=new AbortController()
  const t={id:'job',question:'Transfer order code',approval:['deny','ask','stale-source'].includes(scenario)?'ask':'smart',count:0}
  const c=new Computer({
   note:()=>{},
   driver:async a=>{
    if(a.op==='act'){assert.equal(a.target,dst);writes++;return}
    if(a.target===src){
     reads++
     return {...source,sensitive:scenario==='sensitive',stamp:scenario==='stale-source'&&reads>1?'b':'a'}
    }
    return {stamp:writes?'b':'a',items:[{...field,value:writes&&scenario!=='different-field'?code:''}]}
   },
   ask:async(_,body)=>{
    calls++
    const data=JSON.parse(body.messages.at(-1).content)
    assert.deepEqual(data.windows[0].items[0].actions,[])
    if(scenario==='cancel')ctrl.abort()
    const p=writes?{kind:'done',window:scenario==='forged-evidence'?1:2,text:'ok',evidence:code}:scenario==='read-only'?{kind:'click',id:1,window:1}:{...runPlan,window:scenario==='missing-window'?undefined:scenario==='bad-window'?3:2}
    return {content:JSON.stringify(p)}
   },
   send:m=>{if(m.step){confirm++;c.decide({...m,allow:scenario!=='deny'})}}
  })
  await c.run(t,[{target:src,readOnly:true},{target:dst,readOnly:false}],{},false,ctrl.signal)
  assert.equal(writes,['smart','ask','different-field','forged-evidence'].includes(scenario)?1:0,t.error)
  assert.equal(t.status,['smart','ask','forged-evidence'].includes(scenario)?'answered':['deny','cancel'].includes(scenario)?'cancelled':'failed')
  assert.equal(confirm,['deny','ask','stale-source'].includes(scenario)?1:0)
  if(scenario==='sensitive')assert.equal(calls,0)
  if(scenario==='forged-evidence')assert.equal(t.evidence,'')
  if(scenario==='smart'){assert.equal(t.automatic,1);assert.equal(t.evidence,code)}
 })
}
