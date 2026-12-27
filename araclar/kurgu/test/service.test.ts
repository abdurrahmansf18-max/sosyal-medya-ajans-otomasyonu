import {beforeAll,afterAll,test,expect} from 'vitest';
import {mkdir,readFile,writeFile,readdir,symlink,unlink,rm,stat} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {uygulama} from '../dist/app.js';
import {Semalar} from '../dist/core.js';
import {zamanPlani,metinPlani,anlatimaHizala} from '../dist/timeline.js';
import {probe,ciktiKontrol} from '../dist/media.js';

const exec=promisify(execFile),app=uygulama(),semalar=new Semalar();
const root='veri/b3-kanit',run='veri/calistirmalar/b3-test';
const helper='/opt/kurgu/test/kanit.py';
let official:any,original:string,settings:string;
async function save(name:string,obj:any){await writeFile(root+'/'+name,JSON.stringify(obj,null,2));}
function small(extra:any={}){
  return {calistirma_klasoru:run,genislik:1080,yukseklik:1920,fps:30,
    parcalar:[{sahne_no:1,dosya:'red.png',tur:'gorsel',sure:3,efekt:'yok',gecis:'yok'}],
    ses_dosyasi:'ses-3.wav',altyazi:{kelimeler:[],en_fazla_kelime:3},
    ekran_yazilari:[],cikti_dosyasi:'out.mp4',...extra};
}
async function job(req:any,name?:string){
  const p=await app.inject({method:'POST',url:'/isler',payload:req});
  expect(p.statusCode).toBe(202);semalar.kontrol('is-baslatildi',p.json());
  const id=p.json().is_id,states:any[]=[];let final:any,last=-1;
  const deadline=Date.now()+330000;
  do {
    const r=await app.inject('/isler/'+id);expect(r.statusCode).toBe(200);
    final=r.json();semalar.kontrol('is-durumu',final);
    if(final.ilerleme!==last){states.push(final);last=final.ilerleme;}
    if(['hata','tamamlandi'].includes(final.durum))break;
    await new Promise(r=>setTimeout(r,20));
  }while(Date.now()<deadline);
  expect(Number.isFinite(Date.parse(final.bitis))).toBe(true);
  if(name){await save(name+'-post.json',p.json());await save(name+'-durumlar.json',states);await save(name+'-final.json',final);}
  return {final,states};
}
async function success(req=small()){
  const r=await job(req);
  expect(r.final.durum).toBe('tamamlandi');return r;
}
test('kontrol kareleri: videonun yanına 12 karelik tek JPEG yazılır',async()=>{
  await unlink(run+'/kontrol-kareleri.jpg').catch(()=>{});
  await success();
  const {stdout}=await exec('ffprobe',['-v','error','-show_entries','stream=codec_name,width,height','-of','csv=p=0',run+'/kontrol-kareleri.jpg']);
  expect(stdout.trim()).toBe('mjpeg,1080,1440');
});
async function pixel(file:string,time:number){
  const {stdout}=await exec('python3',[helper,'pixel',file,String(time)]);
  return JSON.parse(stdout) as number[];
}
beforeAll(async()=>{
  await mkdir(root,{recursive:true});await mkdir(run,{recursive:true});
  official=JSON.parse(await readFile('sozlesme/ornekler/calistirma/2026-12-04-1/istekler/kurgu.json','utf8'));
  const sample='sozlesme/ornekler/calistirma/2026-12-04-1';
  for(const name of [...official.parcalar.map((p:any)=>p.dosya),official.ses_dosyasi,'ses/anlatim.json']){
    const target=official.calistirma_klasoru+'/'+name;
    await mkdir(target.slice(0,target.lastIndexOf('/')),{recursive:true});
    await writeFile(target,await readFile(sample+'/'+name));
  }
  process.env.AYARLAR_DOSYASI='/app/veri/ayarlar.test.json';
  original=await readFile(process.env.AYARLAR_DOSYASI,'utf8').catch(async()=>{
    const s=await readFile('sozlesme/ornekler/ayarlar.json','utf8');
    await writeFile(process.env.AYARLAR_DOSYASI!,s);return s;
  });
  // Bu dosya anlatımın değişmeden taşındığını ölçer; müzik ve efektler ses.test.ts'te denenir.
  settings=JSON.stringify({...JSON.parse(original),kurgu:{fon_muzigi:'kapali',ses_efektleri:'kapali'}});
  await writeFile(process.env.AYARLAR_DOSYASI,settings);
  await exec('python3',[helper,'fixtures',run],{timeout:20000});
  await writeFile(run+'/corrupt.mp4','not media');
  await writeFile(run+'/unsupported.txt','no external resources');
  await app.ready();
});
afterAll(async()=>{
  if(original)await writeFile(process.env.AYARLAR_DOSYASI!,original);
  for(const name of ['link.png','escape'])await unlink(run+'/'+name).catch(()=>{});
  await app.close();
});
test('sağlık şeması, mod yok ve ayarlar restart olmadan yenilenir',async()=>{
  const r=await app.inject('/saglik');expect(r.statusCode).toBe(200);expect(r.json().mod).toBe('yok');
  semalar.kontrol('saglik',r.json());await save('saglik-test.json',r.json());
  await writeFile(process.env.AYARLAR_DOSYASI!,'{}');expect((await app.inject('/saglik')).statusCode).toBe(503);
  await writeFile(process.env.AYARLAR_DOSYASI!,settings);expect((await app.inject('/saglik')).statusCode).toBe(200);
});
test.each([{genislik:720},{fps:10},{yukseklik:1080},{parcalar:[]},{fazla:true}])('şema reddi 422: %j',async bad=>{
  const r=await app.inject({method:'POST',url:'/isler',payload:small(bad)});
  expect(r.statusCode).toBe(422);expect(r.json().kod).toBe('GECERSIZ_ISTEK');expect(r.json().is_id).toBeUndefined();
});
test('bozuk JSON 422, bilinmeyen iş 404',async()=>{
  expect((await app.inject({method:'POST',url:'/isler',headers:{'content-type':'application/json'},payload:'{'})).statusCode).toBe(422);
  const r=await app.inject('/isler/yok');expect(r.statusCode).toBe(404);expect(r.json().kod).toBe('IS_BULUNAMADI');
  await save('404-test.json',r.json());
});
test.each([
  ['missing.mp4','video','DOSYA_BULUNAMADI'],
  ['corrupt.mp4','video','MEDYA_GECERSIZ'],
  ['unsupported.txt','video','DESTEKLENMEYEN_MEDYA'],
  ['ses-3.wav','video','DESTEKLENMEYEN_MEDYA']
])('girdi hatası ve sonraki geçerli iş: %s',async(file,tur,kod)=>{
  const r=await job(small({parcalar:[{sahne_no:1,dosya:file,tur,sure:3}]}),'hata-'+kod+'-'+file);
  expect(r.final.hata?.kod).toBe(kod);
  await success();
});
test('eksik veya bozuk anlatım ve tür uyuşmazlığı kurtarma',async()=>{
  for(const file of ['missing.wav','corrupt.mp4']){
    const r=await job(small({ses_dosyasi:file}));
    expect(r.final.durum).toBe('hata');await success();
  }
  await exec('ffmpeg',['-v','error','-i',run+'/ses-3.wav','-c:a','aac','-y',run+'/audio-only.mp4']);
  const noVideo=await job(small({parcalar:[{sahne_no:1,dosya:'audio-only.mp4',tur:'video',sure:3}]}));
  expect(noVideo.final.hata?.kod).toBe('MEDYA_TURU');await success();
  const r=await job(small({parcalar:[{sahne_no:1,dosya:'red.png',tur:'video',sure:3}]}));
  expect(r.final.hata?.kod).toBe('DESTEKLENMEYEN_MEDYA');
});
test.each(['../out.mp4','/tmp/out.mp4','C:\\out.mp4','x/../../out.mp4','veri/baska/out.mp4'])('çıktı traversal ve kurtarma: %s',async path=>{
  expect((await job(small({cikti_dosyasi:path}))).final.hata?.kod).toBe('GECERSIZ_YOL');
  await success();
});
test('girdi traversal, symlink girdi/çıktı ve sonraki iş',async()=>{
  for(const path of ['../red.png','/etc/passwd','veri/baska/red.png']){
    const r=await job(small({parcalar:[{sahne_no:1,dosya:path,tur:'gorsel',sure:3}]}));
    expect(r.final.hata?.kod).toBe('GECERSIZ_YOL');
  }
  await symlink('/etc/passwd',run+'/link.png');
  expect((await job(small({parcalar:[{sahne_no:1,dosya:'link.png',tur:'gorsel',sure:3}]}))).final.hata?.kod).toBe('GECERSIZ_YOL');
  await symlink('/tmp',run+'/escape');
  expect((await job(small({cikti_dosyasi:'escape/out.mp4'}))).final.hata?.kod).toBe('DOSYA_YAZILAMADI');
  await success();
});
test('bozuk MP4 kılığına giren playlist dış dosya/HTTP okuyamaz',async()=>{
  await writeFile(run+'/playlist.mp4','#EXTM3U\n#EXTINF:3,\nfile:///etc/passwd\n');
  const r=await job(small({parcalar:[{sahne_no:1,dosya:'playlist.mp4',tur:'video',sure:3}]}));
  expect(r.final.hata?.kod).toBe('MEDYA_GECERSIZ');await success();
});
test.each([1,2,3,4,5,6])('altyazı sınırı dinamik, her kelime kendi karesinde: %i',limit=>{
  const req=structuredClone(official);req.altyazi.en_fazla_kelime=limit;
  const events=metinPlani(req,490);
  for(let f=0;f<490;f++){
    const visible=events.filter((e:any)=>e.tur==='altyazi'&&e.ilk<=f&&f<e.son);
    expect(visible.length).toBeLessThanOrEqual(1);
    const ids=visible.flatMap((e:any)=>e.kelimeler);
    expect(ids.length).toBeLessThanOrEqual(limit);
    for(const [i,w] of req.altyazi.kelimeler.entries()){
      if(w.baslangic<=f/30&&f/30<w.bitis)expect(ids).toContain(i);
    }
  }
});
test('altyazıda yeni cümle yeni satırda başlar, cümle içindeki özel ad ayrılmaz',()=>{
  const req=small({altyazi:{en_fazla_kelime:3,kelimeler:[
    {kelime:'hiç',baslangic:0.5,bitis:0.8},{kelime:'çıkmıyor',baslangic:0.8,bitis:1.4},{kelime:'Neden',baslangic:1.65,bitis:2},
    {kelime:'Kesitleri',baslangic:2.24,bitis:2.8},{kelime:'Rölo',baslangic:2.8,bitis:3.1},{kelime:'üçgeni',baslangic:3.1,bitis:3.6}]}});
  const metinler=[...new Set(metinPlani(req,120).filter((e:any)=>e.tur==='altyazi').map((e:any)=>e.metin))];
  expect(metinler.some((m:string)=>/Neden Kesitleri/.test(m))).toBe(false);
  expect(metinler).toContain('Kesitleri Rölo üçgeni');
});
test('ekran yazısı tam kare aralığı, örtüşen yazıların ayrı şeridi',()=>{
  const req=small({ekran_yazilari:[{metin:'A',baslangic:.5,bitis:1},{metin:'B',baslangic:.8,bitis:1.2}]});
  const e=metinPlani(req,90).filter((x:any)=>x.tur==='ekran');
  expect(e.map((x:any)=>[x.ilk,x.son,x.lane])).toEqual([[15,30,0],[24,36,1]]);
});
test('ekran yazısı anlatımla aynı ana taşınır; eşleşmeyen yazı yerinde kalır, ardışık yazılar binmez',()=>{
  const k=(kelime:string,baslangic:number)=>({kelime,baslangic,bitis:baslangic+0.3});
  const kelimeler=[k('Bardakta',0.2),k('renksiz',0.6),k('su',1),k('denizde',1.3),k('mavi.',1.7),
    k('Su',6),k('kalınlaştıkça',6.3),k('mavi',6.9),k('koyulaşır.',7.2),k('Bardakta',8),k('görünmez.',8.4)];
  const s=anlatimaHizala([
    {metin:'Aynı su, iki renk',baslangic:0.5,bitis:4.5},
    {metin:'Su kalınlaştıkça mavi koyulaşır',baslangic:2.5,bitis:6.5},
    {metin:'Denizde mavi!',baslangic:1.2,bitis:4},
  ],kelimeler,9);
  // "Aynı su, iki renk": anlamlı sözcükleri ("aynı", "renk") anlatımda geçmiyor → zaman aynı.
  expect(s.find(x=>x.metin.startsWith('Aynı'))).toMatchObject({baslangic:0.5});
  // Cümle 6 sn'de söyleniyor (1,7 sn'deki ilk "mavi" değil, sözcüklerin sırayla geçtiği yer): yazı 2,5 sn'de değil
  // "kalınlaştıkça" söylenmeden hemen önce (6,15 sn) çıkar, söylendikten 1,2 sn sonrasına kadar kalır.
  const ikinci=s.find(x=>x.metin.startsWith('Su'))!;
  expect(ikinci.baslangic).toBeCloseTo(6.15,5);expect(ikinci.bitis).toBeCloseTo(8.7,5);
  // "Denizde mavi!" 1,3 sn'de söyleniyor; fark 0,3 sn'den az olunca yerinde kalır, ama sonraki yazının üstüne binmez.
  const ucuncu=s.find(x=>x.metin.startsWith('Denizde'))!;
  expect(ucuncu.baslangic).toBe(1.2);
  expect(s.map(x=>x.metin)).toEqual(['Aynı su, iki renk','Denizde mavi!','Su kalınlaştıkça mavi koyulaşır']);
  // Taşınmayan iki yazının bilerek yapılmış örtüşmesine dokunulmaz.
  expect(s[0].bitis).toBe(4.5);expect(ucuncu.bitis).toBe(4);
  // Taşınan yazı sonrakinin üstüne binerse sonrakinin başında biter.
  const t=anlatimaHizala([{metin:'kalınlaştıkça mavi',baslangic:1,bitis:3},{metin:'Bardakta görünmez',baslangic:7.5,bitis:9}],kelimeler,9);
  expect(t[1].baslangic).toBeCloseTo(7.85,5);expect(t[0].baslangic).toBeCloseTo(6.15,5);expect(t[0].bitis).toBeCloseTo(7.75,5);
  expect(anlatimaHizala([{metin:'Oran',baslangic:1,bitis:2}],[k('oran',5)],9)[0]).toMatchObject({baslangic:1,bitis:2});
});
test('kesme ve soldurma zaman modeli toplamı kısaltmaz; ses uzunsa son parça uzar',()=>{
  const req=small({parcalar:[{sahne_no:1,dosya:'red.png',tur:'gorsel',sure:3,gecis:'soldur'},
    {sahne_no:2,dosya:'blue.png',tur:'gorsel',sure:3}]});
  const plan=zamanPlani(req,6.32);
  expect(plan.parcalar.map((p:any)=>p.baslangic_kare)).toEqual([0,90]);
  expect(plan.parcalar[0].islenen_kare).toBe(102);
  expect(plan.toplam_kare).toBe(190);expect(plan.parcalar[1].kare).toBe(100);
});
test.each([
  {kelimeler:[{kelime:'x',baslangic:2,bitis:1}]},
  {kelimeler:[{kelime:'x y',baslangic:0,bitis:1}]},
  {kelimeler:[{kelime:'x',baslangic:0,bitis:2},{kelime:'y',baslangic:1,bitis:2}],en_fazla_kelime:1}
])('geçersiz kelime zamanlaması açık hata ve kurtarma',async altyazi=>{
  expect((await job(small({altyazi}))).final.hata?.kod).toBe('ALTYAZI_ZAMANI');await success();
});
test('resmî gerçek kurgu: API, metadata, CFR, ses, font, zoom ve şema',async()=>{
  const r=await job(official,'resmi-test');
  expect(r.final.durum).toBe('tamamlandi');expect(r.states.some(s=>s.durum==='calisiyor')).toBe(true);
  expect(new Set(r.states.map(s=>s.ilerleme)).size).toBeGreaterThan(3);
  semalar.kontrol('son-video',r.final.sonuc);
  const seconds=(Date.parse(r.final.bitis)-Date.parse(r.final.baslangic))/1000;
  expect(seconds).toBeLessThanOrEqual(120);
  const file=official.calistirma_klasoru+'/'+official.cikti_dosyasi;
  const metadata=JSON.parse(await readFile(file.replace('.mp4','.json'),'utf8'));
  expect(metadata).toEqual(r.final.sonuc);expect((await stat(file)).size).toBe(metadata.boyut_bayt);
  await expect(stat(file+'.json')).rejects.toThrow();
  const checked=await ciktiKontrol(file,490,16.32);
  await save('ffprobe-test.json',checked.raw);await save('faststart-test.json',checked.boxes);
  expect(Math.abs(metadata.sure-16.32)).toBeLessThanOrEqual(.5);
  const audio=checked.raw.streams.find((s:any)=>s.codec_type==='audio');
  expect(Math.abs(Number(audio.duration)-16.32)).toBeLessThanOrEqual(.1);
  const plan=metinPlani(official,490);
  for(const [t,word] of [[1.6,'milimetrenin'],[7.5,'dört'],[14.3,'güçlü']] as const){
    expect(plan.find((e:any)=>e.tur==='altyazi'&&e.ilk<=t*30&&e.son>t*30)?.metin).toContain(word);
  }
  await exec('python3',[helper,'official',file],{timeout:60000,maxBuffer:1048576});
  const comparison=JSON.parse(await readFile(root+'/ses-karsilastirma.json','utf8'));
  expect(comparison.sure_farki).toBeLessThanOrEqual(.1);
  expect(comparison.korelasyon).toBeGreaterThan(.99);
  expect(Math.abs(comparison.en_iyi_kayma_ms)).toBeLessThanOrEqual(2);
  expect(comparison.snr_db).toBeGreaterThan(20);
  const zoom=JSON.parse(await readFile(root+'/yakinlastirma.json','utf8'));
  expect(zoom.oran).toBeGreaterThan(1.05);
});
test('kısa video gerçekten döngülenir, son karede donmaz',async()=>{
  await success(small({parcalar:[{sahne_no:1,dosya:'motion.mp4',tur:'video',sure:3}]}));
  const file=run+'/out.mp4';
  for(const time of [.2,.7,1.2,1.7,2.2,2.7]){
    await exec('ffmpeg',['-v','error','-ss',String(time),'-i',file,'-frames:v','1','-y',root+'/loop-'+time+'.png']);
  }
  const {stdout}=await exec('python3',['-c',`from PIL import Image,ImageChops,ImageStat
import json
def diff(a,b):
 x=Image.open(a).convert('RGB');y=Image.open(b).convert('RGB');return sum(ImageStat.Stat(ImageChops.difference(x,y)).mean)/3
r='veri/b3-kanit/loop-'
print(json.dumps({'ayni_faz':diff(r+'.2.png',r+'1.2.png'),'farkli_faz':diff(r+'2.2.png',r+'2.7.png')}))
`.replace("r+'.2.png'","r+'0.2.png'")]);
  const d=JSON.parse(stdout);await save('dongu-olcum.json',d);
  expect(d.ayni_faz).toBeLessThan(5);expect(d.farkli_faz).toBeGreaterThan(2);
});
test('anlatım son klipten uzunsa klip başa sarmaz, son karesi tutulur',async()=>{
  await success(small({parcalar:[{sahne_no:1,dosya:'motion.mp4',tur:'video',sure:1}]}));
  const file=run+'/out.mp4';
  for(const time of [.2,.9,1.2,2.7])
    await exec('ffmpeg',['-v','error','-ss',String(time),'-i',file,'-frames:v','1','-y',root+'/son-'+time+'.png']);
  const {stdout}=await exec('python3',['-c',`from PIL import Image,ImageChops,ImageStat
import json
def diff(a,b):
 x,y=[Image.open('veri/b3-kanit/son-'+t+'.png').convert('RGB') for t in (a,b)];return sum(ImageStat.Stat(ImageChops.difference(x,y)).mean)/3
print(json.dumps({'tutulan':diff('1.2','2.7'),'basa_donus':diff('0.2','1.2'),'hareket':diff('0.2','0.9')}))`]);
  const d=JSON.parse(stdout);
  expect(d.hareket).toBeGreaterThan(2);expect(d.tutulan).toBeLessThan(1);expect(d.basa_donus).toBeGreaterThan(2);
});
test('uzun video istenen sürede kesilir, sonraki parça vaktinde başlar',async()=>{
  const req=small({parcalar:[{sahne_no:1,dosya:'motion.mp4',tur:'video',sure:.5},
    {sahne_no:2,dosya:'green.png',tur:'gorsel',sure:2.5}]});
  await success(req);
  const p=await pixel(run+'/out.mp4',.8);expect(p[1]).toBeGreaterThan(110);expect(p[0]).toBeLessThan(10);
});
test('görsel 9:16 doldurulur, daire gerilmez ve yakınlaştırma görünür',async()=>{
  await success(small({parcalar:[{sahne_no:1,dosya:'circle.png',tur:'gorsel',sure:3,efekt:'yakinlastir'}]}));
  const file=run+'/out.mp4',boxes:number[][]=[];
  for(const [i,t] of [.2,1.4,2.6].entries()){
    const {stdout}=await exec('python3',[helper,'bbox',file,String(t),root+'/zoom-'+i+'.png']);
    boxes.push(JSON.parse(stdout));
  }
  const sizes=boxes.map(b=>[b[2]-b[0],b[3]-b[1]]);
  expect(sizes.every(([w,h])=>Math.abs(w/h-1)<.04)).toBe(true);
  expect(sizes[2][0]/sizes[0][0]).toBeGreaterThan(1.05);
  expect(sizes[0][0]).toBeLessThan(sizes[1][0]);expect(sizes[1][0]).toBeLessThan(sizes[2][0]);
  const {stdout}=await exec('python3',['-c',`from PIL import Image
im=Image.open('veri/b3-kanit/zoom-0.png').convert('RGB')
assert all(im.getpixel(p)[0]>200 and im.getpixel(p)[1]<30 for p in [(5,5),(1074,5)])
# Alt kenar altyazı karartmasının altında: koyulaşır ama siyah şerit değildir (görüntü kenara kadar uzanır).
assert all(im.getpixel(p)[0]>80 and im.getpixel(p)[1]<30 for p in [(5,1914),(1074,1914)])
print('no black bars')`]);
  expect(stdout).toContain('no black bars');await save('zoom-test-bbox.json',boxes);
});
test('gerçek crossfade iki kaynağı karıştırır ve kesme seçeneği uygulanır',async()=>{
  const req=small({ses_dosyasi:'ses-6.wav',parcalar:[
    {sahne_no:1,dosya:'red.png',tur:'gorsel',sure:3,gecis:'soldur'},
    {sahne_no:2,dosya:'blue.png',tur:'gorsel',sure:3}]});
  await success(req);
  const a=await pixel(run+'/out.mp4',2.9),b=await pixel(run+'/out.mp4',3.2),c=await pixel(run+'/out.mp4',3.6);
  await save('gecis-piksel.json',{once:a,karisim:b,sonra:c});
  expect(a[0]).toBeGreaterThan(240);expect(c[2]).toBeGreaterThan(240);
  expect(b[0]).toBeGreaterThan(90);expect(b[2]).toBeGreaterThan(90);
  expect(b[0]).toBeLessThan(170);expect(b[2]).toBeLessThan(170);
  expect((await probe(run+'/out.mp4')).format.duration).toBe('6.000000');
  req.parcalar[0].gecis='yok';await success(req);
  expect((await pixel(run+'/out.mp4',3.05))[2]).toBeGreaterThan(240);
});
test('tek ses kaynağı anlatımdır; klibin 1000 Hz sesi çıktıdan atılır',async()=>{
  await success(small({parcalar:[{sahne_no:1,dosya:'motion.mp4',tur:'video',sure:3}]}));
  const {stdout}=await exec('python3',[helper,'audio',run+'/ses-3.wav',run+'/out.mp4',root+'/tek-ses-kaynagi.json']);
  const m=JSON.parse(stdout);expect(m.korelasyon).toBeGreaterThan(.99);
  expect(m.genlik_1000hz/m.genlik_440hz).toBeLessThan(.01);
});
test('Türkçe glif ve özel karakterler gerçek drawtext çıktısında veri olarak kalır',async()=>{
  const text="ç ğ ı İ ö ş ü : ; [x] {\\pos(0,0)} %{pts} ' \" \\\\";
  const r=await success(small({ekran_yazilari:[{metin:text,baslangic:.5,bitis:2.5}]}));
  await exec('ffmpeg',['-v','error','-ss','1','-i',run+'/out.mp4','-frames:v','1','-y',root+'/turkce-ozel-karakter.png']);
  const events=metinPlani(small({ekran_yazilari:[{metin:text,baslangic:.5,bitis:2.5}]}),90);
  expect(events[0].metin).toContain('%{pts}');expect(events[0].metin).toContain('İ');
  const {stdout}=await exec('python3',['-c',`from PIL import ImageFont
import json
f=ImageFont.truetype('/opt/kurgu/yazi-tipi/Montserrat-ExtraBold.ttf',64)
tofu=bytes(f.getmask(chr(0xffff)))
r={ch:bool(f.getbbox(ch)) and bytes(f.getmask(ch))!=tofu for ch in 'çğıİöşü'}
assert all(r.values())
print(json.dumps(r,ensure_ascii=False))`]);
  await writeFile(root+'/font-glifleri.json',stdout);
});
test('ekran yazıları yalnızca kendi aralığında ve ayrı üst bölgede çizilir',async()=>{
  await success(small({ekran_yazilari:[{metin:'Üst yazı',baslangic:.5,bitis:1.5}],
    altyazi:{kelimeler:[{kelime:'altyazı',baslangic:.5,bitis:1.5}],en_fazla_kelime:1}}));
  for(const [name,t] of [['once',.4],['aktif',1],['sonra',1.6]] as const){
    await exec('ffmpeg',['-v','error','-ss',String(t),'-i',run+'/out.mp4','-frames:v','1','-y',root+'/yazi-'+name+'.png']);
  }
  const {stdout}=await exec('python3',['-c',`from PIL import Image,ImageChops,ImageStat
import json
def whites(name,y1,y2):
 im=Image.open('veri/b3-kanit/yazi-'+name+'.png').convert('RGB').crop((0,y1,1080,y2))
 return sum(min(px)>210 for px in im.getdata())
d={n:[whites(n,150,600),whites(n,1450,1850)] for n in ['once','aktif','sonra']}
assert d['once']==[0,0] and d['sonra']==[0,0] and min(d['aktif'])>100
print(json.dumps(d))`]);
  await writeFile(root+'/yazi-zamani-bolge.json',stdout);
});
test('altyazıdaki kısa ve uzun harfli kelimeler aynı satır çizgisinde durur',async()=>{
  const kelimeler=['en','uzun','kol'].map(kelime=>({kelime,baslangic:.5,bitis:2.5}));
  await success(small({altyazi:{kelimeler,en_fazla_kelime:3}}));
  await exec('ffmpeg',['-v','error','-ss','1','-i',run+'/out.mp4','-frames:v','1','-y',root+'/satir-cizgisi.png']);
  const {stdout}=await exec('python3',['-c',`from PIL import Image
import json
im=Image.open('veri/b3-kanit/satir-cizgisi.png').convert('RGB').crop((0,1450,1080,1650))
# Vurgulu (sarı) harfler: sütunları kelime boşluklarından bölüp her kelimenin alt kenarını ölç
sutun={}
for y in range(im.height):
 for x in range(im.width):
  r,g,b=im.getpixel((x,y))
  if r>200 and g>180 and b<140:sutun[x]=max(sutun.get(x,0),y)
kelimeler,onceki=[],None
for x in sorted(sutun):
 if onceki is None or x-onceki>12:kelimeler.append(0)
 kelimeler[-1]=max(kelimeler[-1],sutun[x]);onceki=x
print(json.dumps(kelimeler))`]);
  const alt=JSON.parse(stdout);
  expect(alt).toHaveLength(3);expect(Math.max(...alt)-Math.min(...alt)).toBeLessThanOrEqual(2);
});
test('müzik ayardan gelir: bölüm yoksa açık, isteğin seçtiği parça kullanılır, kapalıyken yok sayılır',async()=>{
  const ayar=JSON.parse(settings),req=small({fon_muzigi:'sakin'});
  delete ayar.kurgu;await writeFile(process.env.AYARLAR_DOSYASI!,JSON.stringify(ayar));
  try{expect((await success(req)).final.sonuc).toMatchObject({fon_muzigi:'sakin',ses_seviyesi:expect.any(Number)});}
  finally{await writeFile(process.env.AYARLAR_DOSYASI!,settings);}
  expect((await success(req)).final.sonuc.fon_muzigi).toBeUndefined();
  // Videoya özel ayar genel ayarın yerine geçer; silinince genel ayara dönülür.
  const ozel=req.calistirma_klasoru+'/ayarlar.json';
  await writeFile(ozel,JSON.stringify(ayar));
  try{expect((await success(req)).final.sonuc.fon_muzigi).toBe('sakin');}finally{await rm(ozel);}
  expect((await app.inject({method:'POST',url:'/isler',payload:small({fon_muzigi:'yok-boyle'})})).statusCode).toBe(422);
});
test('FIFO, ara ilerleme ve HTTP sağlık yanıtı render sırasında sürer',async()=>{
  const a=(await app.inject({method:'POST',url:'/isler',payload:small()})).json();
  const b=(await app.inject({method:'POST',url:'/isler',payload:small({cikti_dosyasi:'two.mp4'})})).json();
  expect((await app.inject('/isler/'+b.is_id)).json().durum).toBe('bekliyor');
  let first:any,second:any;const states:any[]=[];
  do{
    first=(await app.inject('/isler/'+a.is_id)).json();second=(await app.inject('/isler/'+b.is_id)).json();
    expect((await app.inject('/saglik')).statusCode).toBe(200);
    if(first.durum==='calisiyor')expect(second.durum).toBe('bekliyor');
    states.push([first,second]);await new Promise(r=>setTimeout(r,20));
  }while(!['tamamlandi','hata'].includes(second.durum));
  expect(first.durum).toBe('tamamlandi');expect(second.durum).toBe('tamamlandi');
  await save('fifo.json',states);
});
test.each(['binary','timeout'])('yerel FFmpeg hatası/zaman sınırı ve yetimsiz kurtarma: %s',async kind=>{
  if(kind==='binary')process.env.FFMPEG_BIN='/missing';
  else process.env.FFMPEG_TIMEOUT_MS='1';
  try{
    const r=await job(small(),'ffmpeg-'+kind);
    expect(r.final.hata?.kod).toBe(kind==='binary'?'FFMPEG_HATASI':'KURGU_ZAMAN_ASIMI');
  }finally{delete process.env.FFMPEG_BIN;delete process.env.FFMPEG_TIMEOUT_MS;}
  await new Promise(r=>setTimeout(r,100));
  const native=[];
  for(const pid of (await readdir('/proc')).filter(x=>/^\d+$/.test(x))){
    const cmd=await readFile('/proc/'+pid+'/cmdline','utf8').catch(()=>'');
    if(cmd.startsWith('ffmpeg\0'))native.push(pid);
  }
  expect(native).toEqual([]);await success();
});
test('metadata atomik JSON, faststart olmayan çıktı reddedilir',async()=>{
  await success(small({cikti_dosyasi:'atomic.mp4'}));
  const metadata=JSON.parse(await readFile(run+'/atomic.json','utf8'));semalar.kontrol('son-video',metadata);
  await expect(stat(run+'/atomic.mp4.json')).rejects.toThrow();
  expect((await readdir(run)).filter(s=>s.startsWith('.b3-'))).toEqual([]);
  await exec('ffmpeg',['-v','error','-i',run+'/atomic.mp4','-c','copy','-y',run+'/no-faststart.mp4']);
  await expect(ciktiKontrol(run+'/no-faststart.mp4',90,3)).rejects.toMatchObject({kod:'VIDEO_GECERSIZ'});
});
test('tam ortak sözleşme ve gerçek API/sonuç dosyaları resmî betikle doğrulanır',async()=>{
  const checks:any[]=[];
  for(const [schema,file] of [['saglik',root+'/saglik-test.json'],['is-baslatildi',root+'/resmi-test-post.json'],
    ['is-durumu',root+'/resmi-test-final.json'],['son-video',official.calistirma_klasoru+'/son-video.json']]){
    const {stdout}=await exec('/opt/validator/bin/python',['sozlesme/dogrula.py',schema,file]);
    checks.push({schema,file,exit:0,stdout});
  }
  const {stdout}=await exec('/opt/validator/bin/python',['sozlesme/dogrula.py'],{maxBuffer:1048576});
  checks.push({schema:'TUM',exit:0,stdout});await save('sema-dogrulama.json',checks);
});


test('kare olmayan kaynak piksel oranı görünür şekli germez',async()=>{
 await exec('python3',['-c',`from PIL import Image,ImageDraw
im=Image.new('RGB',(160,90),'red');ImageDraw.Draw(im).ellipse((75,35,85,55),fill='white');im.save('veri/calistirmalar/b3-test/sar.png')`]);
 await exec('ffmpeg',['-v','error','-loop','1','-i',run+'/sar.png','-vf','setsar=2','-t','1','-r','24','-c:v','libx264','-pix_fmt','yuv420p','-y',run+'/sar.mp4']);
 await success(small({parcalar:[{sahne_no:1,dosya:'sar.mp4',tur:'video',sure:3}]}));
 const {stdout}=await exec('python3',[helper,'bbox',run+'/out.mp4','.5',root+'/sar-kontrol.png']);
 const box=JSON.parse(stdout);const ratio=(box[2]-box[0])/(box[3]-box[1]);
 expect(Math.abs(ratio-1)).toBeLessThan(.08);await save('sar-kontrol.json',{bbox:box,oran:ratio});
});
