// Q4 draft adapted to the actual stage strings reported over Studio's IPC channel.
export function stageLabel(stage=''){
 if(/existing|process-check/i.test(stage))return '检查现有进程和模型文件'
 if(/tokenizer/i.test(stage))return '加载分词器'
 if(/vision/i.test(stage))return '加载视觉组件'
 if(/expert/i.test(stage))return '准备专家与缓存'
 if(/identity|listening/i.test(stage))return '核对服务和模型'
 return '加载模型'
}
export function profileLabel(x){
 const parts=[x.model.replace(/-A\d+B/g,'').replace(/-GSQ-RCO/,'')]
 const p=x.preset||''
 if(p.includes('dflash'))parts.push('DFlash2')
 else if(p.includes('mtp'))parts.push(p.includes('ngram')?'MTP + NGram':'MTP')
 else if(p)parts.push(p)
 if(x.context)parts.push(x.context%1048576===0?x.context/1048576+'M':Math.round(x.context/1024)+'K')
 if(x.vision)parts.push('视觉')
 return parts.join(' · ')
}
