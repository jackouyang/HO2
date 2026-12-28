import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {hash,ensure} from './workspace.mjs'
import {importPaper} from './scholar.mjs'

const strip=x=>String(x||'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim()
export const normalize=x=>strip(x).normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const validDOI=/^10\.\d{4,9}\/[-._;()/:a-z0-9]+$/i
async function request(url,signal){
 for(let i=0;i<2;i++){
  const res=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(14000)]),headers:{'user-agent':'HO2-Research/1.5',accept:'application/json'},redirect:'error'})
  if(!res.ok){
   await res.body?.cancel()
   if(res.status===429){
    const value=res.headers.get('retry-after')
    const seconds=Number(value)||((Date.parse(value)-Date.now())/1000)||60
    throw Object.assign(Error('HTTP 429'),{retry:Math.max(1,seconds)*1000})
   }
   if(!i&&[502,503].includes(res.status)){await wait(1400,undefined,{signal});continue}
   throw Error('HTTP '+res.status)
  }
  const parts=[]
  let size=0
  for await(const b of res.body){size+=b.length;ensure(size<6*1024*1024,'metadata size');parts.push(b)}
  return JSON.parse(Buffer.concat(parts).toString())
 }
}

export async function crossrefSearch(q,from,signal,get=request){
 const url=new URL('https://api.crossref.org/works')
 url.search=new URLSearchParams({'query.bibliographic':q,rows:80,filter:'has-full-text:true,has-license:true'+(from?',from-pub-date:'+from+'-01-01':''),
  select:'DOI,title,published,link,license,type,update-to,is-referenced-by-count'})
 const rows=[]
 for(const p of (await get(url,signal)).message.items){
  const doi=p.DOI?.toLowerCase(),title=strip(p.title?.[0]),year=p.published?.['date-parts']?.[0]?.[0]
  if(!validDOI.test(doi)||!title||from&&!(year>=from)||p['update-to']?.length||/^(?:withdrawn|retracted)\b/i.test(title))continue
  if(!p.license?.some(l=>/^https?:\/\/creativecommons\.org\/(?:licenses|publicdomain)\//i.test(l.URL)&&(!l.start||l.start.timestamp<=Date.now())))continue
  const links=[...new Set((p.link||[]).filter(l=>l['content-type']==='application/pdf'||/\/pdf(?:[/?#]|$)|\.pdf(?:[?#]|$)/i.test(l.URL)).map(l=>l.URL).filter(s=>s?.startsWith('https://')&&s.length<4096))]
  if(!links.length)continue
  rows.push({doi,id:hash(doi),title:title.slice(0,450),year,type:p.type,cites:p['is-referenced-by-count'],provider:'Crossref',links:links.slice(0,2),query:q,record:'https://doi.org/'+doi})
  if(rows.length>=16)break
 }
 return rows
}
let unavailableUntil=0
export async function discover(q,from,signal,get=request){
 if(get===request&&Date.now()<unavailableUntil)return crossrefSearch(q,from,signal,get)
 const u=new URL('https://api.openalex.org/works')
 u.search=new URLSearchParams({search:q,per_page:16,filter:'is_oa:true,is_retracted:false'+(from?',from_publication_date:'+from+'-01-01':''),
   select:'id,doi,title,publication_year,open_access,locations,type,cited_by_count,is_retracted'})
 let data
 try{data=await get(u,signal)}
 catch(e){
  signal.throwIfAborted()
  if(e.retry&&get===request)unavailableUntil=Date.now()+e.retry
  return crossrefSearch(q,from,signal,get)
 }
 const rows=[]
 for(const p of data.results){
  const doi=p.doi?.toLowerCase().replace(/^https:\/\/doi.org\//,'')
  if(!p.title||!validDOI.test(doi)||p.is_retracted||!p.open_access?.is_oa||from&&!(p.publication_year>=from))continue
  const links=[...new Set([...(p.locations||[]).filter(l=>l.is_oa).map(l=>l.pdf_url),p.open_access.oa_url].filter(l=>l?.startsWith('https://')&&l.length<4096))]
  if(!links.length)continue
  rows.push({doi,id:hash(doi),title:strip(p.title).slice(0,450),year:p.publication_year,type:p.type,cites:p.cited_by_count,links:links.slice(0,2),query:q,record:p.id})
 }
 return rows
}

export async function registry(p,signal,get=request){
 const key=p.doi.split('/').map(encodeURIComponent).join('/')
 let result
 try{
  const d=(await get('https://api.crossref.org/works/'+key,signal)).message
  result={doi:d.DOI,title:d.title?.[0],authors:(d.author||[]).map(a=>a.name||(/^\p{Script=Han}+$/u.test(a.family)&&/^\p{Script=Han}+$/u.test(a.given)?a.family+a.given:[a.given,a.family].filter(Boolean).join(' '))),registry:'Crossref',venue:d['container-title']?.[0],year:d.published?.['date-parts']?.[0]?.[0]}
  result.citation={type:d.type,pages:strip(d.page),volume:strip(d.volume),number:strip(d.issue),publisher:strip(d.publisher)}
 }catch(e){
  signal.throwIfAborted()
  const d=(await get('https://api.datacite.org/dois/'+key,signal)).data.attributes
  result={doi:d.doi,title:d.titles?.[0]?.title,authors:(d.creators||[]).map(a=>a.name),registry:'DataCite',venue:d.publisher,year:d.publicationYear}
 }
 ensure(result.doi?.toLowerCase()===p.doi&&normalize(result.title)===normalize(p.title),'DOI or registry title mismatch')
 return {...result,doi:p.doi,title:strip(result.title),venue:strip(result.venue),authors:result.authors.map(strip).filter(Boolean)}
}

export function identify(p,pages,reg){
 const cover=normalize(pages.slice(0,3).join(' '))
 const words=strip(p.title).normalize('NFKD').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)||[]
 const overlap=words.filter(w=>cover.includes(w)).length/Math.max(words.length,1)
 const doi=cover.includes(normalize(p.doi))
 ensure(cover.includes(normalize(p.title))||words.length>=4&&overlap>=.86&&(doi||overlap===1),'PDF title mismatch')
 // Thesis front matter lists committee members. Trust only registry creators
 // whose names appear before the committee or supervision block.
 const byline=normalize(pages.slice(0,2).join(' ').split(/committee|supervis(?:ed|or)|advisor|abstract|摘要/i)[0])
 const authors=reg.authors.filter(name=>{
  const parts=name.replace(/,/g,' ').trim().split(/\s+/).map(normalize).filter(t=>t.length>1)
  // Some publishers expand a middle name that is absent from the PDF.
  // In that case require adjacent given and family names in the actual byline.
  return parts.length>0&&(parts.every(t=>byline.includes(t))||
   parts.length===3&&parts[0].length>1&&parts[2].length>1&&byline.includes(parts[0]+parts[2]))
 })
 return {authors:authors.join('; '),omitted:reg.authors.length-authors.length,doiOnCover:doi,titleOverlap:overlap}
}

export function download(url,signal){
 return new Promise((resolve,reject)=>{
  const p=spawn(process.platform==='win32'?'python':'python3',['-I','-B',join(import.meta.dirname,'paper_fetch.py')],{stdio:'pipe',windowsHide:true,timeout:22000,signal})
  const parts=[]
  let n=0,err=''
  p.on('error',reject);p.stdin.on('error',()=>{})
  p.stderr.on('data',x=>err=(err+x).slice(-160))
  p.stdout.on('data',x=>{n+=x.length;if(n>8388608)p.kill();else parts.push(x)})
  p.on('close',code=>code===0?resolve(Buffer.concat(parts)):reject(Error(err.trim()||'transfer timeout')))
  p.stdin.end(url)
 })
}

export async function obtain(p,folder,signal){
 let last
 for(const url of p.links){
  signal.throwIfAborted()
  let bytes
  try{bytes=await download(url,signal)}
  catch(e){last=e;continue}
  signal.throwIfAborted()
  const pdf=await importPaper({name:p.id+'.pdf',base64:bytes.toString('base64')})
  ensure(pdf.pages.length<=120&&pdf.pages.join('').length>1700,'page limit or insufficient text')
  signal.throwIfAborted()
  const reg=await registry(p,signal)
  const identity=identify(p,pdf.pages,reg)
  const file=p.id+'.pdf'
  writeFileSync(join(folder,file),bytes)
 return {id:p.id,doi:p.doi,provider:p.provider||'OpenAlex',registry:reg.registry,title:reg.title,year:reg.year||p.year,venue:reg.venue,
   ...identity,citation:reg.citation,kind:'pdf',pages:pdf.pages,url:'https://doi.org/'+p.doi,record:p.record,query:p.query,file,sha256:hash(bytes)}
 }
 throw last||Error('no open link')
}
