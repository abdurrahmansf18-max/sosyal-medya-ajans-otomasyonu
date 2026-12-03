// Konteynerde gerçek TCP/HTTP kabul testi; node --input-type=module - ile de çalışır.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const root=process.env.B2_KANIT_KLASORU??'veri/b2-kanit';
await mkdir(root,{recursive:true});
const save=async(name,obj)=>writeFile(root+'/'+name,JSON.stringify(obj,null,2));
const req=JSON.parse(await readFile('sozlesme/ornekler/calistirma/2026-12-04-1/istekler/sahne-2.json','utf8'));
await mkdir(req.calistirma_klasoru+'/sahneler',{recursive:true});
await writeFile(req.calistirma_klasoru+'/'+req.sahne_kodu_dosyasi,await readFile('sozlesme/ornekler/calistirma/2026-12-04-1/sahneler/sahne-2.js'));
const origin='http://127.0.0.1:8000';
let response=await fetch(origin+'/saglik');assert.equal(response.status,200);
const health=await response.json();assert.equal(health.mod,'yok');await save('http-saglik.json',health);
response=await fetch(origin+'/isler',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(req)});
assert.equal(response.status,202);const post=await response.json();await save('http-post.json',post);
let final,intermediate,progress=[],deadline=Date.now()+190000;
while(Date.now()<deadline){
 response=await fetch(origin+'/isler/'+post.is_id);assert.equal(response.status,200);
 final=await response.json();
 if(final.durum==='calisiyor'&&!intermediate){intermediate=final;await save('http-calisiyor.json',intermediate);}
 if(progress.at(-1)!==final.ilerleme)progress.push(final.ilerleme);
 if(['tamamlandi','hata'].includes(final.durum))break;
 await new Promise(r=>setTimeout(r,50));
}
await save('http-final.json',final);await save('http-progress.json',progress);
assert.equal(final.durum,'tamamlandi');assert.ok(intermediate);assert.ok(progress.length>3);
response=await fetch(origin+'/isler',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...req,fps:10})});
assert.equal(response.status,422);await save('http-422.json',await response.json());
response=await fetch(origin+'/isler/yok');assert.equal(response.status,404);await save('http-404.json',await response.json());
const file=req.calistirma_klasoru+'/'+req.cikti_dosyasi;
const raw=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',file],{encoding:'utf8'}));
await save('http-ffprobe.json',raw);
const validations=[];
for(const [schema,path] of [['saglik',root+'/http-saglik.json'],['is-baslatildi',root+'/http-post.json'],
 ['is-durumu',root+'/http-calisiyor.json'],['is-durumu',root+'/http-final.json'],
 ['video-sonucu',file+'.json']]){
 const stdout=execFileSync('/opt/validator/bin/python',['sozlesme/dogrula.py',schema,path],{encoding:'utf8'});
 validations.push({schema,path,exit:0,stdout});
}
const stdout=execFileSync('/opt/validator/bin/python',['sozlesme/dogrula.py'],{encoding:'utf8'});
validations.push({schema:'TUM',exit:0,stdout});await save('http-sema.json',validations);
const hash=async p=>createHash('sha256').update(await readFile(p)).digest('hex');
await save('sha256.json',{uretilen:await hash(file),referans:await hash('sozlesme/ornekler/calistirma/2026-12-04-1/sahneler/sahne-2.mp4')});
console.log(JSON.stringify({sonuc:final.sonuc,ilerleme_sayisi:progress.length,sema_exit:0},null,2));
