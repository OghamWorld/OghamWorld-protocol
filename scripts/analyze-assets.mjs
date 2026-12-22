// Reads every file in brand/ and reference/: container header, alpha histogram, dominant pixels.
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
const hex=(r,g,b)=>'#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join('');
for (const dir of ['brand','reference']) for (const f of fs.readdirSync(dir)) {
  const p=path.join(dir,f), buf=fs.readFileSync(p);
  const isPng=buf.slice(1,4).toString()==='PNG';
  let head=isPng?`PNG IHDR colortype=${buf[25]} bitdepth=${buf[24]}`:`JPEG(no alpha) magic=${buf[0].toString(16)}${buf[1].toString(16)}`;
  const {data,info}=await sharp(buf).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const ah=new Array(4).fill(0), q={}; let black=0, n=info.width*info.height;
  for(let i=0;i<data.length;i+=4){const a=data[i+3]; ah[a===255?3:a===0?0:a<128?1:2]++;
    if(a===0&&data[i]===0&&data[i+1]===0&&data[i+2]===0) black++;
    if(a>0){const k=hex(data[i]&0xf8,data[i+1]&0xf8,data[i+2]&0xf8); q[k]=(q[k]||0)+1;}}
  const top=Object.entries(q).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([k,v])=>`${k}:${(100*v/n).toFixed(1)}%`).join(' ');
  console.log(`${p}\n  ${info.width}x${info.height} ${head}\n  alpha[0|1-127|128-254|255]=${ah.join('|')} pureBlackTransparent=${black}\n  dominant(5bit-quantised) ${top}`);
}
