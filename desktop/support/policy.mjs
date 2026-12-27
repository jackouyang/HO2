// Pure, forward-only policy. No files, model identity, future events or scores.
export const advice = {
  denied:'连续两次被拒。停止同类尝试，核对已授权路径和工具，不扩大权限。',
  reads:'相同读取连续窗口内出现三次。复用结果，定位缺失信息或改用最小复现。',
  stuck:'连续三轮得到相同失败。保存可运行版本，缩小到一项失败，换假设再改。',
  conflict:'多次补丁不匹配。重新读取目标片段，按当前版本生成最小补丁。',
  reserve:'只剩三次请求。冻结扩展任务，保存差异，优先复测与交接。',
  tokens:'输出被截断。核对实际落盘文件，拆分为短步骤，禁止直接重放写操作。',
  limit:'请求预算已耗尽。保留现场和检查点，先核对最后一次写入及测试。',
  interrupted:'会话异常结束。核对未确认的工具结果后再继续。',
  noChange:'要求修改却未确认写入。重新核对任务与可写范围。',
  stale:'上次测试之后又有写入。保留现场，对当前版本重新验证。',
  untested:'当前版本没有有效测试证据。运行对应测试再评估。',
  red:'当前版本测试未通过。保留失败用例，先复现再修复。',
  review:'提交独立验收。可见测试不能单独证明任务完成。'
}
export class Monitor {
  constructor({limit=30,change=true,repeat=3,errors=2}={}){
    this.repeat=repeat
    this.errors=errors
    this.limit=limit
    this.change=change
    this.step=0
    this.revision=0
    this.alerts=[]
    this.reads=[]
    this.denied=this.conflicts=this.same=0
  }
  signal(code){
    if(!this.alerts.some(a=>a.code===code))this.alerts.push({step:this.step,code,revision:this.revision})
  }
  // One observation per completed tool, in order. Content is represented by digests only.
  observe(o){
    if(this.closed) throw Error('closed')
    if(o.kind==='request'){
      if(o.step!==this.step+1||o.step>this.limit)throw Error('bad step')
      this.step=o.step
      if(this.limit-this.step===3)this.signal('reserve')
      return
    }
    if(!this.step)throw Error('missing request')
    this.denied=o.kind==='denied'?this.denied+1:0
    if(this.denied===this.errors)this.signal('denied')
    if(o.kind==='conflict'&&++this.conflicts===this.errors)this.signal('conflict')
    if(o.kind==='read'){
      this.reads=[...this.reads.slice(-5),o.key]
      if(this.reads.filter(k=>k===o.key).length>=this.repeat)this.signal('reads')
    }
    if(o.kind==='write'){
      this.revision++
      this.reads=[]
      this.conflicts=0
    }
    if(o.kind==='test'){
      this.reads=[]
      this.same=o.status==='red'&&o.key&&this.last?.key===o.key&&this.last.status==='red'?this.same+1:1
      this.last={step:this.step,revision:this.revision,status:o.status,key:o.key}
      if(this.same>=this.repeat)this.signal('stuck')
    }
  }
  finish(stop){
    if(this.closed)throw Error('closed')
    this.closed=true
    if(stop!=='completed')this.signal(stop==='max-tokens'?'tokens':stop==='cap'?'limit':'interrupted')
    const state=!this.change?'review':!this.revision?'noChange':!this.last?'untested':
      this.last.revision!==this.revision?'stale':this.last.status==='green'?'review':
      this.last.status==='red'?'red':'untested'
    this.signal(state)
    return {step:this.step,stop,state,revision:this.revision,last:this.last,alerts:this.alerts}
  }
}
// An external verifier can attest only the exact snapshot it inspected.
// Stop reason is independent of artifact acceptance.
export function gate(run, receipt){
  if(run.state!=='review')return 'repair'
  if(!run.digest||receipt?.digest!==run.digest||typeof receipt.ok!=='boolean')return 'pending'
  return receipt.ok?'accepted':'blindReview'
}
