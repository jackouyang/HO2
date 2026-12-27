import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
const n=128,b=Buffer.alloc(22+40+n*n*4+n*n/8)
b[2]=1;b[4]=1;b[6]=b[7]=n;b[10]=1;b[12]=32;b.writeUInt32LE(b.length-22,14);b[18]=22
b[22]=40;b.writeInt32LE(n,26);b.writeInt32LE(n*2,30);b[34]=1;b[36]=32
for(let y=0;y<n;y++)for(let x=0;x<n;x++){
 const edge=Math.hypot(Math.max(0,Math.abs(x-63.5)-36),Math.max(0,Math.abs(y-63.5)-36))
 const dx=x-64,dy=y-76
 const water=(y<76?y>13&&Math.abs(dx)<40*Math.sin((y-13)*Math.PI/126):Math.hypot(dx,dy)<40)
 const crest=Math.abs(y-72-7*Math.sin(dx/12))<5
 const [r,g,v]=water&&!crest?[120,229,197]:[14,51,67]
 b.set([v,g,r,Math.round(Math.min(1,Math.max(0,28-edge))*255)],62+4*((n-1-y)*n+x))
}
writeFileSync(join(import.meta.dirname,'bin','app.ico'),b)
