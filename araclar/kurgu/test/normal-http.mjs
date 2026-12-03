// Ayrı geçici dizinde gerçek HTTP: üretim servisi kanıt klasörü yazamaz.
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
const dir=await mkdtemp(join(tmpdir(),'b3-http-')),run='veri/calistirmalar/test';
await mkdir(join(dir,run),{recursive:true});
execFileSync('python3',['/opt/kurgu/test/kanit.py','fixtures',join(dir,run)]);
const schema=process.env.SOZLESME_KLASORU??'/app/sozlesme';
await writeFile(join(dir,'ayarlar.json'),await readFile(schema+'/ornekler/ayarlar.json'));
const child=spawn(process.execPath,['/opt/kurgu/dist/index.js'],{cwd:dir,env:{...process.env,AYARLAR_DOSYASI:join(dir,'ayarlar.json')},stdio:'ignore'});
const url='http://127.0.0.1:8000',rows=[];
try{
 for(let i=0;;i++){
  try{if((await fetch(url+'/saglik')).ok)break;}catch{}
  assert.ok(i<100);await new Promise(r=>setTimeout(r,50));
 }
 for(const missing of [false,true]){
  const req={calistirma_klasoru:run,genislik:1080,yukseklik:1920,fps:30,
   parcalar:[{sahne_no:1,dosya:missing?'missing.png':'red.png',tur:'gorsel',sure:3}],
   ses_dosyasi:'ses-3.wav',altyazi:{kelimeler:[]},cikti_dosyasi:'out.mp4'};
  const post=await fetch(url+'/isler',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(req)});
  assert.equal(post.status,202);const {is_id}=await post.json();let job;
  for(let i=0;i<1000;i++){
   job=await (await fetch(url+'/isler/'+is_id)).json();
   if(['tamamlandi','hata'].includes(job.durum))break;
   await new Promise(r=>setTimeout(r,20));
  }
  assert.equal(job.durum,missing?'hata':'tamamlandi');
  if(missing)assert.equal(job.hata.kod,'DOSYA_BULUNAMADI');
  assert.ok(!(await readdir(join(dir,'veri'))).includes('b3-kanit'));
  rows.push({durum:job.durum,kod:job.hata?.kod,b3_kanit_var:false});
 }
 console.log(JSON.stringify({rows,sonuc:'GEÇTİ'}));
}finally{child.kill('SIGTERM');await once(child,'exit');await rm(dir,{recursive:true,force:true});}
