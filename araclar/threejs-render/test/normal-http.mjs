// Sıfırdan geçici çalışma dizininde gerçek servis; kanıtı yalnız bu test kaydeder.
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const dir=await mkdtemp(join(tmpdir(),'b2-http-'));
const schema=process.env.SOZLESME_KLASORU??'/app/sozlesme';
const req=JSON.parse(await readFile(schema+'/ornekler/calistirma/2026-12-04-1/istekler/sahne-2.json','utf8'));
await mkdir(join(dir,'veri/calistirmalar/test'),{recursive:true});
await writeFile(join(dir,'ayarlar.json'),await readFile(schema+'/ornekler/ayarlar.json'));
const child=spawn(process.execPath,['/opt/threejs-render/dist/index.js'],{cwd:dir,env:{...process.env,AYARLAR_DOSYASI:join(dir,'ayarlar.json'),RENDER_BACKEND:'software'},stdio:'ignore'});
const origin='http://127.0.0.1:8000',rows=[];
try{
 for(let i=0;;i++){
  try{if((await fetch(origin+'/saglik')).ok)break;}catch{}
  assert.ok(i<100,'HTTP servis başlamadı');await new Promise(r=>setTimeout(r,50));
 }
 const scenes=[['basari',`export default ({canvas})=>({renderAt(){const c=canvas.getContext('2d');c.fillRect(0,0,64,96);}});`,'tamamlandi'],
  ['hata',`export default ()=>({});`,'hata'],
  ['timeout',`export default ()=>({renderAt(){while(true){}}});`,'hata'],
  ['kurtarma',`export default ({canvas})=>({renderAt(){canvas.getContext('2d').fillRect(0,0,64,96);}});`,'tamamlandi']];
 for(const [name,code,expected] of scenes){
  await writeFile(join(dir,'veri/calistirmalar/test/scene.js'),code);
  const start=performance.now();
  const post=await fetch(origin+'/isler',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...req,calistirma_klasoru:'veri/calistirmalar/test',sahne_kodu_dosyasi:'scene.js',cikti_dosyasi:'out.mp4',genislik:64,yukseklik:96,sure:0.1,fps:30})});
  assert.equal(post.status,202);const {is_id}=await post.json();let job;
  for(let i=0;i<1000;i++){
   job=await (await fetch(origin+'/isler/'+is_id)).json();
   if(['tamamlandi','hata'].includes(job.durum))break;
   await new Promise(r=>setTimeout(r,20));
  }
  assert.equal(job.durum,expected);
  if(name==='timeout')assert.equal(job.hata.kod,'RENDER_ZAMAN_ASIMI');
  assert.ok(!(await readdir(join(dir,'veri'))).includes('b2-kanit'));
  rows.push({name,durum:job.durum,kod:job.hata?.kod,sure_sn:(performance.now()-start)/1000,b2_kanit_var:false});
 }
 console.log(JSON.stringify({rows,sonuc:'GEÇTİ'}));
}finally{
 child.kill('SIGTERM');await once(child,'exit');await rm(dir,{recursive:true,force:true});
}
