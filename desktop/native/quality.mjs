// A missing assessment cannot count as evidence for release.
export function parseAudit(answer,stop){
 if(stop!=='stop'||typeof answer!=='string')return null
 try{
  const data=JSON.parse(answer.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))
  if(typeof data?.defect!=='boolean'||typeof data.evidence!=='string'||(data.defect&&!data.evidence.trim()))return null
  return data
 }catch{return null}
}
export function verified({test,review,semantic,revision}){
 return !!revision&&test?.pass===true&&test.after===revision&&review?.revision===revision&&review.ok===true&&
  review.ratings?.length===3&&review.ratings.every(n=>Number.isInteger(n)&&n>=0&&n<=5)&&
  semantic?.revision===revision&&semantic.defect===false
}
export function releaseNote(proof,receipt){
 if(!verified(proof)||receipt?.pass!==true||receipt.receipt!==proof.revision)throw Error('unverified release')
 const counts=['public','authored'].map(k=>{
  const v=receipt[k]
  if(!Array.isArray(v)||v.length!==2||!Number.isSafeInteger(v[0])||v[0]<=0||v[0]!==v[1]||
     JSON.stringify(v)!==JSON.stringify(proof.test.report[k]))throw Error('inconsistent receipt')
  return v.join('/')
 })
 const widths=proof.review.data.map(d=>d.width).filter(Number.isSafeInteger)
 const low=proof.review.ratings.some(x=>x<4)
 return '双击 index.html 打开，操作见 README.md。干净副本复测通过，基础检查 '+counts[0]+'，自编检查 '+counts[1]+
  '。已做语义复核和 '+widths.join('、')+' 像素宽度的交互预览。'+(low?'视觉自评未全部达标。':'')+
  '验证仅覆盖已测路径、视口和本机浏览器，其他设备表现待确认。'
}
