import {beforeAll,afterAll,test,expect} from 'vitest';
import {mkdir,readFile,writeFile,copyFile,symlink,rm,readdir} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {availableParallelism} from 'node:os';
import {uygulama} from '../dist/app.js';
import {Semalar} from '../dist/core.js';
import {render} from '../dist/render.js';
const exec=promisify(execFile),semalar=new Semalar(),app=uygulama();
const root='veri/b2-kanit',run='veri/calistirmalar/b2-test';
const official='sozlesme/ornekler/calistirma/2026-12-04-1';
let req:any,originalSettings:string;
const simple=`export default function({THREE,canvas,genislik,yukseklik}) {
const r=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
r.setSize(genislik,yukseklik,false);const s=new THREE.Scene();s.background=new THREE.Color(0x123456);
const c=new THREE.PerspectiveCamera(50,genislik/yukseklik,.1,20);c.position.z=5;
const m=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshNormalMaterial());s.add(m);
return {renderAt(t){m.rotation.z=t;r.render(s,c);}};}`;
async function save(name:string,value:any){await writeFile(root+'/'+name,JSON.stringify(value,null,2));}
async function job(body:any,name?:string){
 const post=await app.inject({method:'POST',url:'/isler',payload:body});expect(post.statusCode).toBe(202);
 const id=post.json().is_id;semalar.kontrol('is-baslatildi',post.json());
 const states:any[]=[];let current:any;const start=Date.now();let last=-1;
 do{
  const status=await app.inject('/isler/'+id);expect(status.statusCode).toBe(200);current=status.json();
  semalar.kontrol('is-durumu',current);
  if(current.ilerleme!==last){states.push(current);last=current.ilerleme;}
  if(['hata','tamamlandi'].includes(current.durum))break;
  await new Promise(r=>setTimeout(r,50));
 }while(Date.now()-start<200000);
 if(name){await save(name+'-post.json',post.json());await save(name+'-states.json',states);await save(name+'-final.json',current);}
 return {current,states};
}
async function scene(code:string,file='scene.js'){
 await writeFile(run+'/'+file,code);
 return {...req,calistirma_klasoru:run,sahne_kodu_dosyasi:file,cikti_dosyasi:'out.mp4',genislik:64,yukseklik:96,fps:24,sure:1};
}
beforeAll(async()=>{
 await mkdir(root,{recursive:true});await mkdir(run,{recursive:true});
 req=JSON.parse(await readFile(official+'/istekler/sahne-2.json','utf8'));
 await mkdir(req.calistirma_klasoru+'/sahneler',{recursive:true});
 await writeFile(req.calistirma_klasoru+'/sahneler/sahne-2.js',await readFile(official+'/sahneler/sahne-2.js'));
 process.env.AYARLAR_DOSYASI='/app/veri/ayarlar.test.json';
 originalSettings=await readFile(process.env.AYARLAR_DOSYASI,'utf8').catch(async()=>{
  const data=await readFile('sozlesme/ornekler/ayarlar.json','utf8');await writeFile(process.env.AYARLAR_DOSYASI!,data);return data;});
 process.env.RENDER_BACKEND='software';
 await app.ready();
});
afterAll(async()=>{if(originalSettings)await writeFile(process.env.AYARLAR_DOSYASI!,originalSettings);await app.close();});
test('sağlık, mod yok ve ayarların yeniden okunması',async()=>{
 const r=await app.inject('/saglik');expect(r.statusCode).toBe(200);expect(r.json().mod).toBe('yok');semalar.kontrol('saglik',r.json());await save('saglik.json',r.json());
 await writeFile(process.env.AYARLAR_DOSYASI!,'{}');expect((await app.inject('/saglik')).statusCode).toBe(503);
 await writeFile(process.env.AYARLAR_DOSYASI!,originalSettings);expect((await app.inject('/saglik')).statusCode).toBe(200);
});
test.each([{fps:10},{genislik:'1080'},{fazla:true},{sure:0},{fps:null}])('geçersiz gövde 422 ve iş açılmıyor: %j',async bad=>{
 const r=await app.inject({method:'POST',url:'/isler',payload:{...req,...bad}});
 expect(r.statusCode).toBe(422);expect(r.json().kod).toBe('GECERSIZ_ISTEK');
});
test('bozuk JSON 422 ve bilinmeyen kimlik 404',async()=>{
 expect((await app.inject({method:'POST',url:'/isler',headers:{'content-type':'application/json'},payload:'{'})).statusCode).toBe(422);
 const r=await app.inject('/isler/yok');expect(r.statusCode).toBe(404);expect(r.json().kod).toBe('IS_BULUNAMADI');
 await save('404.json',r.json());
});
test.each(['../escape.mp4','/tmp/escape.mp4','C:\\escape.mp4','sahneler/../../escape.mp4','veri/baska/out.mp4'])('çıktı yolu reddi ve başarılı sonraki iş: %s',async path=>{
 const body=await scene(simple);const result=await job({...body,cikti_dosyasi:path});
 expect(result.current.durum).toBe('hata');
 expect(['GECERSIZ_YOL','RENDER_SINIRI']).toContain(result.current.hata.kod);
 expect((await job(body)).current.durum).toBe('tamamlandi');
},30000);
test('girdi traversal ve sembolik bağlantı korunması',async()=>{
 const body=await scene(simple);
 for(const file of ['../scene.js','/etc/passwd','veri/baska.js']){
  expect((await job({...body,sahne_kodu_dosyasi:file})).current.hata.kod).toBe('GECERSIZ_YOL');
 }
 await symlink('/etc/passwd',run+'/link.js').catch(()=>{});
 expect((await job({...body,sahne_kodu_dosyasi:'link.js'})).current.hata.kod).toBe('GECERSIZ_YOL');
 await symlink('/tmp',run+'/escape-dir').catch(()=>{});
 expect((await job({...body,cikti_dosyasi:'escape-dir/out.mp4'})).current.hata.kod).toBe('DOSYA_YAZILAMADI');
 expect((await job(body)).current.durum).toBe('tamamlandi');
},30000);
test.each([
 ['eksik-dosya','', 'SAHNE_BULUNAMADI'],
 ['export-yok','const x=1;', 'SAHNE_EXPORT_YOK'],
 ['fonksiyon-yok','export default 5;', 'SAHNE_EXPORT_YOK'],
 ['render-yok','export default function(){return {};}', 'RENDERAT_YOK'],
 ['baslatma-hatasi','export default function(){throw Error("fail");}', 'SAHNE_CALISMA_HATASI'],
 ['render-hatasi','export default function(){return {renderAt(){throw Error("fail");}};}', 'SAHNE_CALISMA_HATASI'],
 ['init-loop','export default function(){while(true){}}', 'RENDER_ZAMAN_ASIMI'],
 ['render-loop','export default function(){return {renderAt(){while(true){}}};}', 'RENDER_ZAMAN_ASIMI'],
 ['import','import x from "https://example.com/x";export default ()=>({});','SAHNE_IMPORT_YASAK'],
 ['dynamic-import','export default function(){return {renderAt(){import("file:///etc/passwd");}};}', 'SAHNE_IMPORT_YASAK'],
 ['syntax','export default function(','SAHNE_SOZDIZIMI']
])('hata ve kurtarma gerçek Chromium: %s',async(name,code,error)=>{
 let body=await scene(code);if(name==='eksik-dosya')body={...body,sahne_kodu_dosyasi:'missing.js'};
 const failed=await job(body,'hata-'+name);expect(failed.current.hata?.kod).toBe(error);
 // Three.js ajanı düzeltebilsin diye hata metni ve kod satırı gelir; yığın izi ve adres gelmez.
 if(error==='SAHNE_CALISMA_HATASI')expect(failed.current.hata.mesaj).toMatch(/: Error: fail \(kod satırı 1\)$/);
 if(error==='SAHNE_SOZDIZIMI')expect(failed.current.hata.mesaj).toMatch(/Unexpected token \(1:\d+\)/);
 expect(failed.current.hata.mesaj).not.toMatch(/blob:|render\.invalid|\n/);
 expect(failed.current.durum).toBe('hata');
 if(name.endsWith('loop')){
  await new Promise(r=>setTimeout(r,200));
  const chrome=[];
  for(const pid of (await readdir('/proc')).filter(p=>/^\d+$/.test(p))){
   const cmd=await readFile('/proc/'+pid+'/cmdline','utf8').catch(()=>'');
   if(cmd.includes('chrome-headless-shell'))chrome.push(pid);
  }
  await save(name+'-yetim-kontrol.json',{kalan_chromium_pidleri:chrome});
  expect(chrome).toEqual([]);
 }
 const next=await job(await scene(simple));expect(next.current.durum).toBe('tamamlandi');
},40000);
test('FFmpeg ve Chromium başlatma hatasından sonra kurtarma',async()=>{
 const body=await scene(simple);
 for(const [env,code] of [['FFMPEG_BIN','FFMPEG_HATASI'],['CHROMIUM_EXECUTABLE','TARAYICI_HATASI']]){
  process.env[env]='/missing-binary';
  try{expect((await job(body,'hata-'+env)).current.hata?.kod).toBe(code);}finally{delete process.env[env];}
  expect((await job(body)).current.durum).toBe('tamamlandi');
 }
},40000);
test('ağ, host dosyası, worker, eval ve modül yükleme izolasyonu',async()=>{
 const code=`export default function({canvas}) {
const ctx=canvas.getContext('2d');let bad=false;
fetch('https://example.com/').then(()=>bad=true).catch(()=>{});
fetch('file:///etc/passwd').then(()=>bad=true).catch(()=>{});
try{const worker=new Worker(URL.createObjectURL(new Blob(['postMessage(1)'])));worker.onmessage=()=>bad=true;worker.onerror=e=>e.preventDefault();}catch{}
try{new Function('return 1')();bad=true;}catch{}
return {renderAt(){if(bad)throw Error('isolation failed');ctx.fillStyle='#234567';ctx.fillRect(0,0,64,96);}};
}`;
 expect((await job(await scene(code),'izolasyon')).current.durum).toBe('tamamlandi');
});
test('EK eklentileri: parlama, son işlem, stüdyo ortamı ve yuvarlak kutu; donanim bildirilir',async()=>{
 const code=`export default function({THREE,EK,donanim,canvas,genislik,yukseklik}) {
if(!['gpu','software'].includes(donanim))throw Error('donanim yok: '+donanim);
if(!Object.isFrozen(EK))throw Error('EK değiştirilebilir');
const r=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
r.setSize(genislik,yukseklik,false);r.toneMapping=THREE.ACESFilmicToneMapping;
const s=new THREE.Scene();s.background=new THREE.Color(0x070b14);
const pm=new THREE.PMREMGenerator(r);s.environment=pm.fromScene(new EK.RoomEnvironment(),0.04).texture;
const c=new THREE.PerspectiveCamera(42,genislik/yukseklik,.1,20);c.position.z=5;
const m=new THREE.Mesh(new EK.RoundedBoxGeometry(1,1,1,3,0.15),new THREE.MeshStandardMaterial({color:0x3366ff,emissive:0x2244ff,emissiveIntensity:2}));s.add(m);
const rt=new THREE.WebGLRenderTarget(genislik,yukseklik,{type:THREE.HalfFloatType,samples:4});
const k=new EK.EffectComposer(r,rt);k.addPass(new EK.RenderPass(s,c));
k.addPass(new EK.UnrealBloomPass(new THREE.Vector2(genislik/2,yukseklik/2),1.2,0.4,0.6));k.addPass(new EK.OutputPass());
return {renderAt(t){m.rotation.y=t;k.render(1/24);}};}`;
 const {current}=await job(await scene(code),'ek-eklentiler');
 expect(current.durum).toBe('tamamlandi');
 // Parlak nesne merkezde, köşe karanlık arka plan (64x96 gri ham kare).
 const {stdout}=await exec('ffmpeg',['-v','error','-ss','0.5','-i',run+'/out.mp4','-frames:v','1','-f','rawvideo','-pix_fmt','gray','-'],
  {encoding:'buffer'}) as any;
 const merkez=stdout[48*64+32],kose=stdout[64+1];
 expect(merkez).toBeGreaterThan(kose+60);
});
test('önizleme: istenen anlar yan yana tek JPEG, geçersiz istek ve sahne hatası 422',async()=>{
 const body={...(await scene(simple)),cikti_dosyasi:'onizleme/sahne-1.jpg',zamanlar:[0,0.5,0.95]};
 const r=await app.inject({method:'POST',url:'/onizleme',payload:body});
 expect(r.statusCode).toBe(200);
 expect(r.json()).toMatchObject({dosya:'onizleme/sahne-1.jpg',zamanlar:[0,0.5,0.95],donanim:'software'});
 const jpg=await readFile(run+'/onizleme/sahne-1.jpg');
 expect(jpg.subarray(0,2).toString('hex')).toBe('ffd8');
 const {stdout}=await exec('ffprobe',['-v','error','-show_entries','stream=width,height','-of','csv=p=0',run+'/onizleme/sahne-1.jpg']);
 expect(stdout.trim()).toBe('1096,540');
 for(const bad of [{zamanlar:[]},{zamanlar:[1]},{zamanlar:[0,0,0,0,0,0,0]},{cikti_dosyasi:'onizleme/a.png'},{zamanlar:['0']}]){
  expect((await app.inject({method:'POST',url:'/onizleme',payload:{...body,...bad}})).statusCode).toBe(422);
 }
 const hatali=simple.replace('return {renderAt(t){','return {renderAt(t){if(t>0.4)throw Error("bozuk");');
 const h=await app.inject({method:'POST',url:'/onizleme',payload:{...(await scene(hatali,'hatali.js')),cikti_dosyasi:'onizleme/h.jpg',zamanlar:[0,0.5]}});
 expect(h.statusCode).toBe(422);
 expect(h.json()).toMatchObject({kod:'SAHNE_CALISMA_HATASI',mesaj:expect.stringContaining('renderAt(0.50)')});
});
test('FIFO bekleme, HTTP yanıtı ve artan gerçek ilerleme',async()=>{
 const body=await scene(simple);
 const a=(await app.inject({method:'POST',url:'/isler',payload:body})).json();
 const b=(await app.inject({method:'POST',url:'/isler',payload:{...body,cikti_dosyasi:'two.mp4'}})).json();
 expect((await app.inject('/isler/'+b.is_id)).json().durum).toBe('bekliyor');
 const states:any[]=[];let first:any,second:any;
 do{
  first=(await app.inject('/isler/'+a.is_id)).json();second=(await app.inject('/isler/'+b.is_id)).json();states.push([first,second]);
  expect((await app.inject('/saglik')).statusCode).toBe(200);
  if(first.durum==='calisiyor')expect(second.durum).toBe('bekliyor');
  await new Promise(r=>setTimeout(r,30));
 }while(!['hata','tamamlandi'].includes(second.durum));
 expect(first.durum).toBe('tamamlandi');expect(second.durum).toBe('tamamlandi');
 const progress=states.map(x=>x[0].ilerleme);
 expect(new Set(progress).size).toBeGreaterThan(3);
 expect(progress.every((n,i)=>i===0||n>=progress[i-1])).toBe(true);
 await save('fifo.json',states);
},30000);
test('GPU seçimi gerçek hata ve auto yazılım fallback bildirimi',async()=>{
 const body=await scene(simple);process.env.RENDER_BACKEND='gpu';
 let gpu:any;
 try{gpu=(await job(body,'gpu')).current;}finally{process.env.RENDER_BACKEND='auto';}
 // Bu koşul ortamın donanımına bağlıdır; gerçek yanıt aynen kanıta yazılır.
 expect(['tamamlandi','hata']).toContain(gpu.durum);
 if(gpu.durum==='hata')expect(gpu.hata.kod).toBe('TARAYICI_HATASI');
 try{
  expect((await job(body,'auto')).current.durum).toBe('tamamlandi');
  // Çizici bilgisi kontrollü test çağrısından gelir; servis kanıt klasörü yazmaz.
  const actual=(await render(body,simple,()=>{})).diagnostic;expect(actual.istenen).toBe('auto');
  if(gpu.durum==='hata'){expect(actual.etkin).toBe('software');expect(actual.fallback).toBeTruthy();}
  await save('backend-sonucu.json',actual);
 }finally{process.env.RENDER_BACKEND='software';}
},40000);
test('resmî sahne iki render: metadata, süre, SSIM, birebir framemd5',async()=>{
 const a=await job(req,'resmi-1');expect(a.current.durum).toBe('tamamlandi');
 expect(a.states.some(s=>s.durum==='calisiyor')).toBe(true);
 semalar.kontrol('video-sonucu',a.current.sonuc);await save('video-sonucu.json',a.current.sonuc);
 const target=req.calistirma_klasoru+'/'+req.cikti_dosyasi;
 await copyFile(target,root+'/resmi-1.mp4');
 const b=await job(req,'resmi-2');expect(b.current.durum).toBe('tamamlandi');
 await copyFile(target,root+'/resmi-2.mp4');
 const {stdout}=await exec('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',target]);
 const probe=JSON.parse(stdout);await save('ffprobe.json',probe);
 const v=probe.streams.find((s:any)=>s.codec_type==='video');
 expect([v.width,v.height,v.codec_name,v.pix_fmt,v.avg_frame_rate,Number(v.nb_read_frames)]).toEqual([1080,1920,'h264','yuv420p','30/1',150]);
 expect(Math.abs(Number(probe.format.duration)-5)).toBeLessThanOrEqual(1/30);
 expect(a.current.sonuc.uretim_suresi_sn).toBeLessThanOrEqual(120);
 const hashes:string[]=[];
 for(const n of [1,2]){
  const {stdout}=await exec('ffmpeg',['-v','error','-i',root+'/resmi-'+n+'.mp4','-f','framemd5','-'],{maxBuffer:1048576});
  hashes.push(stdout);await writeFile(root+'/resmi-'+n+'.framemd5',stdout);
 }
 expect(hashes[0]).toBe(hashes[1]);
 const {stderr}=await exec('ffmpeg',['-i',root+'/resmi-1.mp4','-i',official+'/sahneler/sahne-2.mp4','-lavfi','ssim=stats_file='+root+'/ssim-kareler.txt','-f','null','-'],{maxBuffer:1048576});
 await writeFile(root+'/ssim.log',stderr);
 const ssim=Number(stderr.match(/All:([\d.]+)/)?.[1]);await save('ssim.json',{ortalama:ssim});
 expect(ssim).toBeGreaterThanOrEqual(0.90);
 for(const [i,time] of [0,.5,1,1.5].entries()){
  await exec('ffmpeg',['-v','error','-ss',String(time),'-i',root+'/resmi-1.mp4','-frames:v','1','-y',root+'/kare-'+i+'.png']);
 }
},300000);
test('Date.now ve performance.now başlangıçta ve karelerde tam deterministik',async()=>{
 const code=simple.replace('const r=new','const start=Date.now()+performance.now();const r=new')
  .replace('m.rotation.z=t','m.rotation.z=(Date.now()-1700000000000+performance.now()+start%1000)/1000');
 const body=await scene(code);let first='';
 for(const n of [1,2]){
  expect((await job(body,'saat-'+n)).current.durum).toBe('tamamlandi');
  await copyFile(run+'/out.mp4',root+'/saat-'+n+'.mp4');
  const {stdout}=await exec('ffmpeg',['-v','error','-i',run+'/out.mp4','-f','framemd5','-']);
  await writeFile(root+'/saat-'+n+'.framemd5',stdout);
  if(n===1)first=stdout;else expect(stdout).toBe(first);
 }
});
test('tam resmî sözleşme ve kaydedilen API/sonuç dosyaları',async()=>{
 const checks:any[]=[];
 for(const [schema,file] of [['saglik','saglik.json'],['video-sonucu','video-sonucu.json'],['is-baslatildi','resmi-1-post.json'],['is-durumu','resmi-1-final.json']]){
  const {stdout}=await exec('/opt/validator/bin/python',['sozlesme/dogrula.py',schema,root+'/'+file]);
  checks.push({schema,file,exit:0,stdout});
 }
 const {stdout}=await exec('/opt/validator/bin/python',['sozlesme/dogrula.py'],{maxBuffer:1048576});
 checks.push({schema:'TUM',exit:0,stdout});await save('sema-dogrulama.json',checks);
});

test.each([{genislik:65},{genislik:100000},{sure:0.1}])('kaynak ve tam kare sınırı: %j',async extra=>{
 const body=await scene(simple);
 expect((await job({...body,...extra})).current.hata?.kod).toBe('RENDER_SINIRI');
 expect((await job(body)).current.durum).toBe('tamamlandi');
});

// Paralel çizim: kareler birden çok tarayıcıda çizilip tek kodlayıcıya sırayla verilir; video tek çizicidekiyle bit bit aynıdır.
const paralelOlabilir=availableParallelism()>=4;
// Küçük test karesi çok hızlı çizilir; ek tarayıcı açılmadan ilk çizici bitirmesin diye kareye sabit bir iş eklenir (pikseli değiştirmez).
const yavas=(code:string)=>code.replace('return {renderAt(t){','return {renderAt(t){let x=0;for(let k=0;k<4e7;k++)x+=k%7;');
async function ikiYol(code:string,extra:any={}){
 code=yavas(code);
 const body={...(await scene(code)),sure:2,...extra};
 const tek=await render(body,code,()=>{},{...process.env,RENDER_ISCI:'1'});
 const cok=await render(body,code,()=>{},{...process.env,RENDER_ISCI:'4'});
 return {tek,cok};
}
test('paralel çizim tek çizicidekiyle bit bit aynı videoyu verir',async()=>{
 const {tek,cok}=await ikiYol(simple);
 expect(tek.diagnostic.isci).toBe(1);
 if(paralelOlabilir)expect(cok.diagnostic.isci).toBeGreaterThan(1);
 expect(cok.diagnostic.sirali_tekrar).toBe(false);
 expect(createHash('sha256').update(cok.bytes).digest('hex')).toBe(createHash('sha256').update(tek.bytes).digest('hex'));
 expect(cok.meta.kare).toBe(48);
 await save('paralel.json',{tek:tek.diagnostic,cok:cok.diagnostic});
},60000);
test.each([
 ['durum biriktiren',simple.replace('return {renderAt(t){m.rotation.z=t;','let a=0;return {renderAt(t){a+=0.05;m.rotation.z=a;')],
 ['her karede Math.random',simple.replace('return {renderAt(t){m.rotation.z=t;','return {renderAt(t){m.rotation.z=t+Math.random();')]
])('sözleşmeye uymayan sahne (%s) fark edilir, tek çiziciyle baştan çizilir',async(_ad,code)=>{
 expect(code).not.toBe(simple);
 const {tek,cok}=await ikiYol(code);
 if(paralelOlabilir)expect(cok.diagnostic.sirali_tekrar).toBe(true);
 expect(cok.diagnostic.isci).toBe(1);
 expect(createHash('sha256').update(cok.bytes).digest('hex')).toBe(createHash('sha256').update(tek.bytes).digest('hex'));
},90000);
test('paralel çizimde geç gelen sahne hatası tek çizicideki hatayla aynı',async()=>{
 const code=yavas(simple.replace('return {renderAt(t){','return {renderAt(t){if(t>=1.5)throw Error("geç");'));
 const body={...(await scene(code)),sure:2};
 const hata=async(isci:string)=>render(body,code,()=>{},{...process.env,RENDER_ISCI:isci}).then(()=>null,(e:any)=>({kod:e.kod,mesaj:e.message}));
 const tek=await hata('1'),cok=await hata('4');
 expect(tek).toMatchObject({kod:'SAHNE_CALISMA_HATASI',mesaj:expect.stringContaining('renderAt(1.50)')});
 expect(cok).toEqual(tek);
},90000);
test('geçersiz RENDER_ISCI anlaşılır hata verir',async()=>{
 const body=await scene(simple);
 for(const deger of ['0','9','iki','1.5']){
  await expect(render(body,simple,()=>{},{...process.env,RENDER_ISCI:deger})).rejects.toMatchObject({kod:'CIZIM_AYARI'});
 }
});
