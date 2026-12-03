import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {uygulama} from '/opt/kurgu/dist/app.js';
const app=uygulama(),root='veri/b3-kanit';
await mkdir(root,{recursive:true});
const example='sozlesme/ornekler/calistirma/2026-12-04-1';
const req=JSON.parse(await readFile(example+'/istekler/kurgu.json','utf8'));
for(const name of [...req.parcalar.map(p=>p.dosya),req.ses_dosyasi,'ses/anlatim.json']){
 const target=req.calistirma_klasoru+'/'+name;
 await mkdir(target.slice(0,target.lastIndexOf('/')),{recursive:true});
 await writeFile(target,await readFile(example+'/'+name));
}
process.env.AYARLAR_DOSYASI='/app/veri/ayarlar.test.json';
try{await readFile(process.env.AYARLAR_DOSYASI);}
catch{await writeFile(process.env.AYARLAR_DOSYASI,await readFile('sozlesme/ornekler/ayarlar.json'));}
const health=await app.inject('/saglik');
await writeFile(root+'/saglik.json',health.body);
console.log('health',health.statusCode);
const post=await app.inject({method:'POST',url:'/isler',payload:req});
await writeFile(root+'/post.json',post.body);
console.log('post',post.statusCode,post.json());assert.equal(post.statusCode,202);
const id=post.json().is_id;let final,states=[],last=-1;
for(let i=0;i<5000;i++){
 final=(await app.inject('/isler/'+id)).json();
 if(final.ilerleme!==last){states.push(final);last=final.ilerleme;}
 if(['tamamlandi','hata'].includes(final.durum))break;
 await new Promise(r=>setTimeout(r,100));
}
await writeFile(root+'/resmi-final.json',JSON.stringify(final,null,2));
await writeFile(root+'/resmi-durumlar.json',JSON.stringify(states,null,2));
console.log(JSON.stringify(final,null,2));
await app.close();assert.equal(final.durum,'tamamlandi');
