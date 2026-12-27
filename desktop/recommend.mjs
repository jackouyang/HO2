import {fit} from './fit.mjs'
// Known single-file Q4_K_M sizes. Refresh the remote LFS metadata before download.
export const shortlist=[
 ['unsloth/Qwen3-1.7B-GGUF',1107409472,'轻量对话'],
 ['Qwen/Qwen3-4B-GGUF',2497280256,'快速整理'],
 ['Qwen/Qwen3-8B-GGUF',5027783488,'日常问答'],
 ['Qwen/Qwen3-14B-GGUF',9001752960,'文献分析'],
 ['Qwen/Qwen3-30B-A3B-GGUF',18556685824,'通用推理 · 混合专家'],
 ['bartowski/Qwen2.5-Coder-7B-Instruct-GGUF',4683074336,'代码编辑'],
 ...[4,8,14].map((n,i)=>['mradermacher/Huihui-Qwen3-'+n+'B-abliterated-v2-GGUF',[2497277120,5027780352,9001749792][i],'社区版 · Uncensored',true])
]
export function recommend(hw,freeDisk=Infinity){
 const rank={gpu:0,metal:0,hybrid:1,cpu:2,insufficient:3}
 return shortlist.map(([repo,bytes,use,community=false])=>{
  const now=fit(bytes,hw)
  const idle=fit(bytes,{...hw,gpuFree:hw.gpuTotal,ramFree:hw.ramTotal})
  return {repo,bytes,use,community,now,idle,disk:freeDisk>bytes+512*1024**2}
 }).filter(m=>m.idle.mode!=='insufficient').sort((a,b)=>Number(b.disk)-Number(a.disk)||rank[a.idle.mode]-rank[b.idle.mode]||rank[a.now.mode]-rank[b.now.mode]||b.bytes-a.bytes)
}
