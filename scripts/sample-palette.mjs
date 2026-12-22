// Prints median-of-5x5 colour at named coordinates; these values feed src/tokens.css provenance comments.
import sharp from 'sharp';
const hex=(r,g,b)=>'#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
const pts={
 'brand/LOGO OGHAM PNG.png':{'logo-top':[964,560],'logo-upper':[964,760],'logo-mid':[964,1000],'logo-low':[964,1250],'logo-bottom':[964,1400],'bar-hi':[800,648],'bar-edge':[900,1000],'bar-shadow':[700,705],'bg':[100,100]},
 'brand/LOGO OGHAM PNG...png':{'trans-core':[964,1000]},
 'reference/SAMPUL OGHAM JPG.jpg.jpeg':{'sky-rose':[700,60],'sky-orange':[640,150],'mountain-violet':[60,160],'forest-teal':[180,420],'cape-navy':[1230,270],'rock-purple':[1400,470]},
 'reference/OGHAM 1.jpg.jpeg':{'deep-navy':[30,700],'cliff-dark':[300,640],'rock-purple2':[1500,700]},
};
for(const [f,m] of Object.entries(pts)){
 const {data,info}=await sharp(f).removeAlpha().raw().toBuffer({resolveWithObject:true});
 for(const [n,[x,y]] of Object.entries(m)){const c=[[],[],[]];
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const i=((y+dy)*info.width+x+dx)*3;for(let k=0;k<3;k++)c[k].push(data[i+k]);}
  const med=c.map(a=>a.sort((p,q)=>p-q)[12]);console.log(f.split('/')[1].slice(0,20).padEnd(21),n.padEnd(16),`(${x},${y})`,hex(...med));}
}
