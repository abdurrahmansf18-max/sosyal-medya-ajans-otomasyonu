// Gerçek HTTP/TCP kabulü. Betiği servis konteynerinde node --input-type=module - ile çalıştırın.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {ciktiKontrol} from '/opt/kurgu/dist/media.js';
import {zamanPlani,metinPlani} from '/opt/kurgu/dist/timeline.js';
const root=process.env.B3_KANIT_KLASORU??'veri/b3-kanit',sample='sozlesme/ornekler/calistirma/2026-12-04-1';
await mkdir(root,{recursive:true});
const req=JSON.parse(await readFile(sample+'/istekler/kurgu.json','utf8'));
if(process.env.B3_CALISTIRMA_KLASORU)req.calistirma_klasoru=process.env.B3_CALISTIRMA_KLASORU;
const hashes=[];
const hash=data=>createHash('sha256').update(data).digest('hex');
for(const name of [...req.parcalar.map(p=>p.dosya),req.ses_dosyasi,'ses/anlatim.json']){
 const target=req.calistirma_klasoru+'/'+name,data=await readFile(sample+'/'+name);
 await mkdir(target.slice(0,target.lastIndexOf('/')),{recursive:true});
 await writeFile(target,data);
 hashes.push({dosya:name,orijinal:hash(data),kopya:hash(await readFile(target))});
}
const save=async(name,data)=>writeFile(root+'/'+name,JSON.stringify(data,null,2));
let response=await fetch('http://localhost:8000/saglik');assert.equal(response.status,200);
await save('http-saglik.json',await response.json());
response=await fetch('http://localhost:8000/isler',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(req)});
assert.equal(response.status,202);const post=await response.json();await save('http-post.json',post);
let final,intermediate,progress=[],deadline=Date.now()+330000;
do{
 response=await fetch('http://localhost:8000/isler/'+post.is_id);assert.equal(response.status,200);
 final=await response.json();
 if(final.durum==='calisiyor'&&!intermediate){intermediate=final;await save('http-calisiyor.json',final);}
 if(progress.at(-1)!==final.ilerleme)progress.push(final.ilerleme);
 if(['tamamlandi','hata'].includes(final.durum))break;
 await new Promise(r=>setTimeout(r,50));
}while(Date.now()<deadline);
await save('http-final.json',final);await save('http-progress.json',progress);
assert.equal(final.durum,'tamamlandi');assert.ok(Number.isFinite(Date.parse(final.bitis)));assert.ok(intermediate);assert.ok(progress.length>3);
for(const [url,body,status,name] of [['/isler',{...req,genislik:720},422,'422'],['/isler/yok',null,404,'404']]){
 const res=await fetch('http://localhost:8000'+url,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{});
 assert.equal(res.status,status);await save('http-'+name+'.json',await res.json());
}
const file=req.calistirma_klasoru+'/'+req.cikti_dosyasi;
const checked=await ciktiKontrol(file,490,16.32);
await save('ffprobe.json',checked.raw);await save('faststart.json',checked.boxes);
await save('cfr.json',{kare:checked.pts.length,ilk:checked.pts[0],son:checked.pts.at(-1),fps:30});
const plan=zamanPlani(req,16.32),events=metinPlani(req,plan.toplam_kare);
await save('zaman-plani.json',plan);await save('metin-plani.json',events);
for(const [t,word] of [[1.6,'milimetrenin'],[7.5,'dört'],[14.3,'güçlü']])
 assert.ok(events.some(e=>e.tur==='altyazi'&&e.ilk<=t*30&&t*30<e.son&&e.metin.includes(word)));
assert.ok(events.filter(e=>e.tur==='altyazi').every(e=>e.kelimeler.length<=3));
for(const [t,text] of [[2,'Milimetrenin onda biri!'],[7,'Oran: dörde bir']])
 assert.ok(events.some(e=>e.tur==='ekran'&&e.ilk<=t*30&&t*30<e.son&&e.metin===text));
assert.ok(!events.some(e=>e.tur==='ekran'&&e.ilk<=330&&330<e.son));
await writeFile(root+'/son-video.mp4',await readFile(file));
await writeFile(root+'/son-video.json',await readFile(file.replace(/\.mp4$/,'.json')));
await save('kaynak-sha256.json',hashes);
await save('video-sha256.json',{uretilen:hash(await readFile(file)),referans:hash(await readFile(sample+'/son-video.mp4'))});
const checks=[];
for(const [schema,path] of [['saglik',root+'/http-saglik.json'],['is-baslatildi',root+'/http-post.json'],
 ['is-durumu',root+'/http-calisiyor.json'],['is-durumu',root+'/http-final.json'],['son-video',root+'/son-video.json']]){
 const stdout=execFileSync('/opt/validator/bin/python',['sozlesme/dogrula.py',schema,path],{encoding:'utf8'});
 checks.push({schema,path,exit:0,stdout});
}
const stdout=execFileSync('/opt/validator/bin/python',['sozlesme/dogrula.py'],{encoding:'utf8'});
checks.push({schema:'TUM',exit:0,stdout});await save('http-sema.json',checks);
console.log(JSON.stringify({sonuc:final.sonuc,is_id:post.is_id,uretim_sn:(Date.parse(final.bitis)-Date.parse(final.baslangic))/1000,
 ilerleme_sayisi:progress.length,sema_exit:0},null,2));
