// Usage: node scripts/make-ref-bigrams.mjs <reference-app.js> <reference-index.html>
// Stores ONLY word pairs (no sentences) from the reference's user-facing strings, for the copy-distance gate.
import fs from 'node:fs';
const [,, js, html] = process.argv;
const src = fs.readFileSync(js,'utf8') + '\n' + fs.readFileSync(html,'utf8').replace(/<style[\s\S]*?<\/style>/g,'');
const strs = [...src.matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n]){6,200})\1/g)].map(m=>m[2]).filter(s=>/[A-Za-z]{3,}\s+[A-Za-z]{2,}/.test(s) && !/[{};=<>\\]/.test(s));
const STOP=new Set('a an the of to in on at is are be and or for with your you it its as by from this that'.split(' '));
const set=new Set();
for(const s of strs){const w=s.toLowerCase().replace(/[^a-z\s]/g,' ').split(/\s+/).filter(Boolean);
 for(let i=0;i<w.length-1;i++){ if(STOP.has(w[i])&&STOP.has(w[i+1])) continue; set.add(w[i]+' '+w[i+1]); }}
fs.writeFileSync('scripts/ref-bigrams.json', JSON.stringify([...set].sort(),null,0));
console.log('bigrams', set.size, 'from strings', strs.length);
