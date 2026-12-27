import os from 'node:os'
const GiB=1024**3
export function consumer(hw={},preset='auto'){
 const mac=(hw.platform??process.platform)==='darwin'&&(hw.arch??process.arch)==='arm64'
 const ram=(hw.ramTotal??os.totalmem())/GiB
 const gpu=(hw.gpuTotal??0)/GiB
 const auto=mac&&ram<=18?'m16':gpu>0&&gpu<=8.5?'v8':gpu>0&&gpu<=12.5?'v12':ram<=18?'v8':'balanced'
 const id=['v8','v12','m16','balanced'].includes(preset)?preset:auto
 const policy={
  v8:['8 GB GPU',4096,640,1850,4,2,48,5,128,64],
  v12:['12 GB GPU',8192,1000,3600,6,3,80,8,256,128],
  m16:['Apple 16 GB',4096,720,2000,4,2,48,5,128,64],
  balanced:['标准',8192,1250,4700,8,4,128,10,384,128]
 }[id]
 const [label,context,output,evidence,batch,threads,indexBatch,papers,promptBatch,microBatch]=policy
 return {id,label,context,output,evidence,batch,threads,indexBatch,papers,promptBatch,microBatch,unified:id==='m16',parallel:1}
}
export function limitPolicy(profile,capacity){
 if(!Number.isFinite(capacity)||capacity<=0)return profile
 const context=Math.min(profile.context,capacity)
 return {...profile,context,output:Math.min(profile.output,Math.floor(context*.2)),evidence:Math.min(profile.evidence,Math.max(0,Math.floor(context*.48)))}
}
