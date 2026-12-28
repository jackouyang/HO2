import test from 'node:test'
import assert from 'node:assert/strict'
import {aclRecord,affinity,orderPool,planScope,isNLP,diversify} from '../discipline.mjs'
import {bibliography,bibtex,publicationHTML,supportingPage} from '../publication.mjs'
import {identify} from '../paper-access.mjs'
import {localNumbers,reviewSections,repeatedSource} from '../review-writing.mjs'
import {checkParagraph,priorCitation} from '../fulltext.mjs'
const scope={focus:[['machine translation'],['LLM']],title:'Language technology',nlp:true,facets:[{name:'Quality',terms:'accuracy'},{name:'Cost',terms:'memory'},{name:'Risks',terms:'bias'}]}
const mk=id=>({id,name:'Model '+id,claim:'A comparison found a limited benefit.',text:'A comparison found a limited benefit. Accuracy was 87%.',page:2,doi:'10.1234/x_'+id,file:'a'.repeat(64)+'.pdf',year:2026,authors:'J. Doe; E. Jones'})
const items=[mk(2),mk(4),mk(7)]
test('additional text matches are unique, and a missing middle name preserves an adjacent byline',()=>{
 const claim='The authors recommend extensive hyperparameter tuning.'
 assert.equal(supportingPage({page:1,claim},['Unrelated',claim]).page,2)
 assert.equal(supportingPage({page:1,claim},[claim,claim]),undefined)
 const paper={title:'An experiment on recall',doi:'10.1234/abc'}
 assert.equal(identify(paper,[paper.title+' Anna Baker, Carol Johnson. Abstract'],{authors:['Anna Jane Baker','Anna Beth Johnson']}).authors,'Anna Jane Baker')
})
test('separate prior-work claims from original findings, reject copied runs of source text',()=>{
 const anchor='the change in performance was small'
 assert(priorCitation({anchor,text:'Prior work reports that '+anchor+' (Smith and Jones, 2024). We disagree.'}))
 assert(!priorCitation({anchor,text:'Prior work [2] disagrees. Our tests show that '+anchor+'.'}))
 const sentence='A different baseline can alter the apparent advantage of the best performing model across tasks.'
 assert(repeatedSource(sentence+' [2]',[{text:sentence}]))
 assert(!repeatedSource('Baseline choice matters [2].',[{text:sentence}]))
})
test('one early slot for each relevant facet with no duplicate entries',()=>{
 const papers=['accuracy','accuracy','memory','bias'].map((x,i)=>({title:'Machine translation with LLMs '+x,id:i}))
 assert.deepEqual(diversify(papers,scope).map(p=>p.id),[0,2,3,1])
})
test('publisher preserves conference and journal record types, issue and page range',()=>{
 const rows=items.map((i,k)=>({...i,venue:'Journal',citation:{type:k?'journal-article':'proceedings-article',pages:'11-35',number:'2'}}))
 const out=bibtex(rows)
 assert(out.includes('@article{ho2ref4'))
 assert(out.includes('@inproceedings{ho2ref2'))
 assert(out.includes('pages = {11--35}'))
 assert(out.includes('number = {2}'))
})
const example='@inproceedings{abc,\n title = "An {NLP} Study",\n year = "2026",\n url = "https://aclanthology.org/2026.acl-long.123/",\n doi = "10.18653/v1/2026.acl-long.123"\n}'
test('ACL records require matching host, year and a DOI',()=>{
 const p=aclRecord(example,2025)
 assert.equal(p.title,'An NLP Study')
 assert.equal(p.links[0],'https://aclanthology.org/2026.acl-long.123.pdf')
 assert(!aclRecord(example,2027))
 assert(!aclRecord(example.replace('aclanthology.org','example.org')))
 assert(!aclRecord(example.replace('10.18653','bad')))
})
test('scope routing with malformed outputs, core term and synonyms',async()=>{
 assert(!await planScope('languages',async()=>'not json'))
 assert(isNLP('LLM evaluation'))
 assert(!isNLP('solar panels'))
 const plan=await planScope('language models',async()=>JSON.stringify(scope))
 assert.deepEqual(affinity('Machine translation for large language models',plan).hits,[true,true])
 const rows=['Economics','LLM markets','Machine translation using GPT','Machine translation with LLMs','Machine translation for BERT'].map((title,id)=>({id,title}))
 assert.deepEqual(orderPool(rows,plan,[1,0]).map(p=>p.id),[2,3,4])
})
test('numbers must be supported by a citation in the same sentence with the same units',()=>{
 const data=[items[0],{...items[1],text:'Accuracy was 92%.'}]
 assert(localNumbers('Accuracy was 87% [2].',data))
 assert(!localNumbers('Accuracy was 87% [4]. Another paper agreed [2].',data))
 assert(!localNumbers('Accuracy increased 87 percentage points [2].',data))
})
test('exclude uncited rows, keep stable numbers and prevent HTML or bibliography injection',()=>{
 const report={screening:{},title:'<img src=x>',topic:'<script>alert(1)</script>',answer:'A finding [4]. Another [2].',audit:{ids:[4,2],notes:[]},queries:[],sources:{items:items.map(i=>({...i,name:'art & % { } </style><script>alert(1)</script>'})),retrieval:{}},meter:{}}
 const rows=bibliography(report)
 assert.deepEqual(rows.map(i=>i.id),[2,4])
 const b=bibtex(rows)
 assert.equal(b.match(/@misc/g).length,2)
 assert(b.includes('Doe and E. Jones'))
 assert(b.includes('x\\_2'))
 const html=publicationHTML(report)
 assert(!html.includes('<script>'))
 assert(html.includes('href="#ref4"'))
 assert(!html.includes('id="ref7"'))
 assert.throws(()=>bibliography({...report,answer:'[10]'}))
})
test('section checks flag evidence gaps, repair unsupported figures, preserve checked IDs',async()=>{
 const args={topic:'technology',scope,skill:{},profile:{context:4096},small:true,step:()=>{},items,check:checkParagraph}
 const r=await reviewSections({...args,ask:async key=>{
  if(key==='assign')return '[[2],[4],[]]'
  if(key==='write-0-0')return 'The study claimed a very substantial gain of 99% accuracy [2].'
  if(key.startsWith('judge'))return 'PASS'
  if(key.endsWith('abstract'))return 'The comparisons reported only limited effects [2] [4].'
  return 'The comparison found limited benefits in its evaluation ['+(key.includes('1-0')?4:2)+'].'
 }})
 assert.deepEqual(r.gaps,['Risks'])
 assert.equal(r.decisions[0].action,'corrected')
 assert(!r.answer.includes('99%'))
 assert(!r.answer.includes('[7]'))
 assert.equal(r.sections.length,2)
})
