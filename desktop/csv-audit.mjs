export function parseCsv(text) {
  if (Buffer.byteLength(text, 'utf8') > 1048576) throw new Error('输入超过 1MiB 限制');
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const rows = [];
  let row = [], field = '', state = 'start', i = 0;
  const len = text.length;
  for (; i < len; i++) {
    const ch = text[i];
    if (state === 'quoted') {
      if (ch === '"') state = 'closed';
      else field += ch;
      continue;
    }
    if (state === 'closed' && ch === '"') {
      field += '"'; state = 'quoted'; continue;
    }
    if (ch === ',') {
      row.push(field); field = ''; state = 'start';
      if (row.length >= 64) throw new Error('列数超过 64 列限制');
    } else if (ch === '\n') {
      row.push(field); field = '';
      if (row.length > 64) throw new Error('列数超过 64 列限制');
      rows.push(row); row = [];
      if (rows.length > 5000) throw new Error('行数超过 5000 行限制');
      state = 'start';
    } else if (ch === '\r') {
      if (text[i + 1] !== '\n') throw new Error('CR 后必须紧跟 LF');
      row.push(field); field = '';
      if (row.length > 64) throw new Error('列数超过 64 列限制');
      rows.push(row); row = [];
      if (rows.length > 5000) throw new Error('行数超过 5000 行限制');
      state = 'start'; i++;
    } else if (state === 'closed') {
      throw new Error('结束引号后有意外字符');
    } else if (state === 'start' && ch === '"') {
      state = 'quoted';
    } else if (state === 'plain' && ch === '"') {
      throw new Error('plain 状态中不允许出现引号');
    } else {
      field += ch; state = 'plain';
    }
  }
  if (state === 'quoted') throw new Error('引号未正确关闭');
  if (state !== 'start' || field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 64) throw new Error('列数超过 64 列限制');
    rows.push(row);
    if (rows.length > 5000) throw new Error('行数超过 5000 行限制');
  }
  return rows;
}

// Keep row contents out of the repair prompt and of the capability registry.
export function auditCsv(text,expected){
 let actual
 const result=(code,message)=>({code,message,rows:Math.max(0,(actual?.length||1)-1),ok:code==='ok'})
 try{actual=parseCsv(text)}catch{return result('format','CSV 引号或分隔符错误，检查双引号转义')}
 if(!expected?.[0]?.length||JSON.stringify(actual[0])!==JSON.stringify(expected[0]))return result('header','表头名称或列序不符')
 if(actual.some(row=>row.length!==expected[0].length))return result('format','列数不符，检查逗号、换行及双引号转义')
 if(actual.length<expected.length)return result('missing','缺少 '+(expected.length-actual.length)+' 行，请核对筛选后的全部分页')
 if(actual.length>expected.length)return result('extra','多出 '+(actual.length-expected.length)+' 行，请核对筛选条件')
 const counts=new Map()
 for(const row of expected.slice(1)){
  const key=JSON.stringify(row)
  counts.set(key,(counts.get(key)||0)+1)
 }
 for(const row of actual.slice(1)){
  const key=JSON.stringify(row)
  if(!counts.has(key))return result('mismatch','条数相同，字段值与数据源不符')
  if(!counts.get(key))return result('duplicate','条数相同，重复行替代了其他记录')
  counts.set(key,counts.get(key)-1)
 }
 return result('ok','全部记录逐行一致')
}
