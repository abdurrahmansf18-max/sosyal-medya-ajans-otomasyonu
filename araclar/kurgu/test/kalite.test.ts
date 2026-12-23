import {beforeAll,afterAll,test,expect} from 'vitest';
import {mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {createServer,type Server} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {uygulama} from '../dist/app.js';
import {Semalar} from '../dist/core.js';
import {beyazSeritler,hizala,hizalaAyrinti,kareFarki,sayiOkunusu,sesKarsilastir,sicramalar,sozcukler} from '../dist/kalite.js';

const exec=promisify(execFile),semalar=new Semalar();
const run='veri/calistirmalar/kalite-test';
let app:ReturnType<typeof uygulama>,sunucu:Server,duyulan='',istekSayisi=0,ayarYedek:string|undefined;

// ---------------- birim ----------------

/** 360×640 RGB kare: `boya(x,y)` her pikselin rengini verir. */
function kare(boya:(x:number,y:number)=>[number,number,number]){
  const b=Buffer.alloc(360*640*3);
  for(let y=0;y<640;y++)for(let x=0;x<360;x++){const [r,g,bl]=boya(x,y),i=(y*360+x)*3;b[i]=r;b[i+1]=g;b[i+2]=bl;}
  return b;
}
const doku=(x:number,y:number):[number,number,number]=>{const v=60+((x*7+y*13)%90);return [v,v-10,v+20];};

test('beyaz şerit: kenarda düz beyaz bant bulunur, beyaz fonlu fotoğraf ve kâğıt şerit sayılmaz',()=>{
  // Sağda %25'lik saf beyaz bant (deneme videosundaki gibi); ortada yazı bandı bazı satırları kesiyor.
  const serit=kare((x,y)=>x>=270&&!(y>500&&y<560&&x<300)?[255,255,255]:doku(x,y));
  expect(beyazSeritler(serit,360,640)).toEqual([{kenar:'sag',oran:0.25}]);
  // Üstte ve altta bant (uzay görseli gibi).
  const ustAlt=kare((x,y)=>y<60||y>=600?[254,254,253]:[10,12,30]);
  expect(beyazSeritler(ustAlt,360,640).map(s=>s.kenar)).toEqual(['ust','alt']);
  // Stüdyo fonu: beyaz fon, ortada nesne; kenardan içeri beyazın uzunluğu satıra göre değişir.
  const studyo=kare((x,y)=>{const dx=x-180,dy=y-320;return dx*dx/(150*150)+dy*dy/(280*280)<1?doku(x,y):[250,250,250];});
  expect(beyazSeritler(studyo,360,640)).toEqual([]);
  // Kâğıt: açık renk ama saf beyaz değil, dokulu.
  const kagit=kare((x,y)=>{const v=232+((x*3+y*5)%14);return [v,v,v-4];});
  expect(beyazSeritler(kagit,360,640)).toEqual([]);
  // İnce (%2,5'ten az) kenar çizgisi şerit değildir.
  expect(beyazSeritler(kare((x,y)=>x>=354?[255,255,255]:doku(x,y)),360,640)).toEqual([]);
});

test('ani sıçrama: tek karelik büyük fark ve başa sarma bulunur; sürekli hareket, geçiş ve beliren nesne bulunmaz',()=>{
  const sabit=Array.from({length:120},()=>0.8);
  expect(sicramalar(sabit,new Set())).toEqual([]);
  const kesinti=[...sabit];kesinti[60]=25;
  expect(sicramalar(kesinti,new Set())).toEqual([60]);
  expect(sicramalar(kesinti,new Set([60]))).toEqual([]); // planlı geçiş
  const hizli=Array.from({length:120},(_,i)=>i>=50&&i<70?20:0.8); // hızlı hareket: komşular da büyük
  expect(sicramalar(hizli,new Set())).toEqual([]);
  // Küçük fark (8): kare önceki bir kareye benziyorsa başa sarmadır, benzemiyorsa yeni nesne belirmiştir.
  const g=(v:number)=>Buffer.alloc(90*160,v);
  const kareler=Array.from({length:120},(_,i)=>g(i<60?40+Math.floor(i/6):40+Math.floor((i-60)/6)));
  const fark=kareler.map((k,i)=>i?kareFarki(k,kareler[i-1]):0);
  expect(Math.max(...fark)).toBeLessThan(14);
  expect(sicramalar(fark,new Set(),kareler)).toEqual([60]);
  const beliren=Array.from({length:120},(_,i)=>g(i<60?40:48));
  const fark2=beliren.map((k,i)=>i?kareFarki(k,beliren[i-1]):0);
  expect(sicramalar(fark2,new Set(),beliren)).toEqual([]);
});

test('Türkçe sözcükler: sayılar okunuşuyla, şapka, kesme işareti ve büyük İ/I',()=>{
  expect(sayiOkunusu(42)).toBe('kırk iki');
  expect(sayiOkunusu(1999)).toBe('bin dokuz yüz doksan dokuz');
  expect(sayiOkunusu(2_000_000)).toBe('iki milyon');
  expect(sozcukler("Kâğıdı 42 KEZ, %40'ı 3,14 ve 1.000 IŞIK İstanbul’da")).toEqual(
    ['kağıdı','kırk','iki','kez','yüzde','kırk','ı','üç','virgül','on','dört','ve','bin','ışık','istanbulda']);
  expect(hizala(['kırk','iki','kez'],['kırkiki','kez'])).toEqual([true,true,true]);
  expect(hizala(['birşey'],['bir','şey'])).toEqual([true]);
  expect(hizalaAyrinti(['ivmeölçer','kâğıt'].flatMap(sozcukler),['ivme','ölçer','kağıt']).kalite).toEqual([2,2]);
});

const ANLATIM='Bir kâğıdı 42 kez katlayabilsen kalınlığı Ay’a ulaşırdı. Çünkü her katlamada kalınlık iki katına çıkar. Kırk iki katlamada bu sayı dört trilyonu geçer.'.split(' ');

test('ses karşılaştırması: anlaşılmayan cümle bulunur, tek tük farklar bulunmaz',()=>{
  expect(sesKarsilastir(ANLATIM,ANLATIM.join(' '))).toMatchObject({dogruluk:1,bolgeler:[]});
  // Whisper sayıyı rakamla, adı farklı yazabilir; birkaç sözcük eksik olabilir.
  const yakin='Bir kağıdı kırk iki kez katlayabilsen kalınlığı aya ulaşırdı çünkü her katlamada kalınlık iki katına çıkar. 42 katlamada bu sayı 4 trilyonu geçer.';
  expect(sesKarsilastir(ANLATIM,yakin).bolgeler).toEqual([]);
  // İkinci cümle anlaşılmıyor.
  const bozuk='Bir kağıdı 42 kez katlayabilsen kalınlığı aya ulaşırdı. Hımm o ne. Kırk iki katlamada bu sayı dört trilyonu geçer.';
  const k=sesKarsilastir(ANLATIM,bozuk);
  expect(k.bolgeler).toHaveLength(1);
  expect(k.bolgeler[0].ilk).toBe(8);
  expect(k.bolgeler[0].son).toBeGreaterThanOrEqual(14); // "Kırk" iki yere de hizalanabilir
  expect(k.bolgeler[0].son).toBeLessThanOrEqual(15);
  expect(k.dogruluk).toBeLessThan(0.8);
  expect(sesKarsilastir(ANLATIM,'').dogruluk).toBe(0);
});

// Gerçek iki video: altyazı kelimeleri ve large-v3'ün yazdığı (kâğıt videosunda bir cümle bozuk okunmuş; dört denemede aynı).
const KAGIT=["Bu", "kâğıdı", "kırk", "iki", "kez", "katlasan", "Ay'ı", "geçerdi", "Kâğıt", "yaklaşık", "milimetrenin", "onda", "biri", "kalınlığında", "Her", "katta", "kalınlık", "ikiye", "katlanır", "Kırk", "iki", "katta", "yaklaşık", "dört", "yüz", "kırk", "bin", "kilometre", "Ay", "ise", "yaklaşık", "üç", "yüz", "seksen", "dört", "bin", "kilometre", "uzakta", "Gerçekte", "bu", "kadar", "katlanamaz", "ama", "hesap", "Ay'ı", "geçer"];
const KAGIT_DUYULAN="Bu kağıdı kırk iki kez katlasan, ayı geçerdi. Kağıt yaklaşık milimetrenin onda biri kalınlığında. Herkata kılınlık iki katlanir. Kırk iki katta yaklaşık dört yüz kırk bin kilometre. Ay ise yaklaşık üç yüz seksen dört bin kilometre uzakta. Gerçekte bu kadar katlanamaz. Ama hesap ayı geçer.";
const YUMURTA=["Bu", "yumurta", "suyun", "dibinde", "duruyor", "Peki", "bir", "avuç", "tuz", "atınca", "ne", "olacak", "Tuz", "çözününce", "suyun", "yoğunluğu", "artar", "ve", "su", "yumurtadan", "daha", "yoğun", "hâle", "gelir", "Yoğun", "su", "yumurtayı", "yukarı", "iter", "ve", "yumurta", "yüzer", "Her", "şey", "yoğunluk", "farkıyla", "belirlenir"];
const YUMURTA_DUYULAN="Bu yumurta suyun dibinde duruyor. Peki bir avuç tuz atınca ne olacak? Tuz çözününce suyun yoğunluğu artar ve su, yumurtadan daha yoğun hale gelir. Yoğun su yumurtayı yukarı iter ve yumurta yüzer. Her şey yoğunluk farkıyla belirlenir.";

test('ses karşılaştırması: bozuk okunan cümle yaklaşık eşleşse de "net değil" bulunur (gerçek veri)',()=>{
  // Sözcükler yaklaşık eşleşiyor, doğruluk yüksek; ama cümle bozuk okunmuş.
  const k=sesKarsilastir(KAGIT,KAGIT_DUYULAN);
  expect(k.bolgeler).toEqual([]);
  expect(k.dogruluk).toBeGreaterThan(0.95);
  expect(k.netsiz).toEqual([{ilk:14,son:18,duyulan:'herkata kılınlık iki katlanir'}]);
  expect(KAGIT.slice(14,19).join(' ')).toBe('Her katta kalınlık ikiye katlanır');
  // Aynı ses başka bir denemede İngilizceye kaydı: hiç duyulmadı, anlaşılmayan bölge olur; ayrıca "net değil" yazılmaz.
  const ingilizce=sesKarsilastir(KAGIT,KAGIT_DUYULAN.replace('Herkata kılınlık iki katlanir.','Hercatical in like a key cat linear.'));
  expect(ingilizce.bolgeler).toEqual([{ilk:14,son:18}]);
  expect(ingilizce.netsiz).toEqual([]);
  // Net okunan video (kâğıt/kağıt, hâle/hale gibi farklar aynen sayılır).
  expect(sesKarsilastir(YUMURTA,YUMURTA_DUYULAN)).toMatchObject({dogruluk:1,bolgeler:[],netsiz:[]});
});

test('ses karşılaştırması: net okunan anlatımda Whisper\'ın olağan yazım farkları "net değil" sayılmaz',()=>{
  const anlatim='Monty Hall problemi: üç kapıdan birinin arkasında araba var. Sunucu boş bir kapıyı açıyor. Kapını değiştirirsen kazanma şansın %66,7 olur. Bu yüzden değiştirmek her zaman daha iyidir; 3B canlandırmada da görüyoruz.'.split(' ');
  // Ad başka yazılmış, sayı ve yüzde başka biçimde, "de" bitişik, "3B" açık okunmuş, bir sözcük eksik.
  const duyulan='Monti Hol problemi. Üç kapıdan birinin arkasında araba var. Sunucu boş bir kapıyı açıyor. Kapını değiştirirsen kazanma şansın yüzde 66,7 olur. Bu yüzden değiştirmek her zaman iyidir. Üç boyutlu canlandırmadada görüyoruz.';
  const k=sesKarsilastir(anlatim,duyulan);
  expect(k.netsiz).toEqual([]);
  expect(k.bolgeler).toEqual([]);
});

// ---------------- gerçek kurgu ----------------

async function is(istek:any){
  const p=await app.inject({method:'POST',url:'/isler',payload:istek});
  expect(p.statusCode).toBe(202);
  const id=p.json().is_id;
  for(const son=Date.now()+170000;Date.now()<son;){
    const r=(await app.inject('/isler/'+id)).json();
    if(['hata','tamamlandi'].includes(r.durum))return r;
    await new Promise(r=>setTimeout(r,50));
  }
  throw new Error('iş bitmedi');
}
function istek(parcalar:any[],kelimeler:any[]=[]){
  return {calistirma_klasoru:run,genislik:1080,yukseklik:1920,fps:30,parcalar,ses_dosyasi:'ses.wav',
    altyazi:{kelimeler,en_fazla_kelime:3},ekran_yazilari:[],cikti_dosyasi:'son-video.mp4'};
}
const rapor=async()=>{const r=JSON.parse(await readFile(run+'/kalite-raporu.json','utf8'));semalar.kontrol('kalite-raporu',r);return r;};
const ff=(...a:string[])=>exec('ffmpeg',['-v','error','-y',...a],{timeout:60000});

beforeAll(async()=>{
  await rm(run,{recursive:true,force:true});await mkdir(run,{recursive:true});
  process.env.AYARLAR_DOSYASI='/app/veri/ayarlar.kalite-test.json';
  ayarYedek=await readFile(process.env.AYARLAR_DOSYASI,'utf8').catch(()=>undefined);
  const ayar=JSON.parse(await readFile('sozlesme/ornekler/ayarlar.json','utf8'));
  await writeFile(process.env.AYARLAR_DOSYASI,JSON.stringify({...ayar,kurgu:{fon_muzigi:'kapali',ses_efektleri:'kapali'}}));
  // Temiz görsel, sağında beyaz şerit olan görsel, başa saran klip ve 4 sn'lik ses.
  await ff('-f','lavfi','-i','mandelbrot=size=540x960','-frames:v','1',run+'/temiz.png');
  await ff('-f','lavfi','-i','mandelbrot=size=540x960','-vf','drawbox=x=405:y=0:w=135:h=960:color=white:t=fill','-frames:v','1',run+'/serit.png');
  await ff('-f','lavfi','-i','color=c=0x0b1020:size=540x960:rate=30:duration=1','-f','lavfi','-i','color=c=0xf0c040:size=100x100:rate=30:duration=1',
    '-filter_complex',"[0:v][1:v]overlay=x='t*300':y=400,split[a][b];[a][b]concat=n=2:v=1:a=0[v]",'-map','[v]','-c:v','libx264','-pix_fmt','yuv420p',run+'/saran.mp4');
  await ff('-f','lavfi','-i','sine=frequency=220:duration=4','-ar','48000',run+'/ses.wav');
  // Konuşma tanıma servisinin yerine: son isteğin sesini alır, ayarlanan metni döner.
  sunucu=createServer((q,s)=>{
    if(q.url==='/saglik'){s.setHeader('content-type','application/json');s.end(JSON.stringify({durum:'ok',arac:'yaziya-dok',surum:'1.0.0',mod:'yok'}));return;}
    let boy=0;q.on('data',(b:Buffer)=>{boy+=b.length;});
    q.on('end',()=>{istekSayisi++;s.setHeader('content-type','application/json');
      s.end(JSON.stringify(boy>1000?{asama:'kesin',metin:duyulan,sure_sn:4}:{kod:'GECERSIZ_ISTEK',mesaj:'ses yok'}));});
  });
  await new Promise<void>(r=>sunucu.listen(0,'127.0.0.1',()=>r()));
  process.env.YAZIYA_DOK_ADRESI='http://127.0.0.1:'+(sunucu.address() as any).port;
  app=uygulama();await app.ready();
});
afterAll(async()=>{
  await app?.close();sunucu?.close();
  if(ayarYedek===undefined)await rm(process.env.AYARLAR_DOSYASI!,{force:true});
  else await writeFile(process.env.AYARLAR_DOSYASI!,ayarYedek);
  delete process.env.YAZIYA_DOK_ADRESI;
});

const KELIMELER=['Bir','kâğıdı','kırk','iki','kez','katlayabilsen','Ay’a','ulaşır','her','katta','iki','katına','çıkar']
  .map((kelime,i)=>({kelime,baslangic:0.1+i*0.3,bitis:0.35+i*0.3}));

test('temiz video: rapor geçti, ses yazıya dökülüp karşılaştırıldı, her sahnenin kontrol karesi yazıldı',async()=>{
  duyulan='Bir kağıdı 42 kez katlayabilsen aya ulaşır, her katta iki katına çıkar.';istekSayisi=0;
  const r=await is(istek([{sahne_no:1,dosya:'temiz.png',tur:'gorsel',sure:2},{sahne_no:2,dosya:'temiz.png',tur:'gorsel',sure:2,efekt:'yakinlastir'}],KELIMELER));
  expect(r.durum).toBe('tamamlandi');
  const k=await rapor();
  expect(k).toMatchObject({surum:1,video_dosyasi:'son-video.mp4',sonuc:'gecti',goruntu:{denetlendi:true,incelenen_kare:120},
    ses:{denetlendi:true,dogruluk:1},bulgular:[],kontrol_kareleri:['kontrol/sahne-1.jpg','kontrol/sahne-2.jpg']});
  expect(istekSayisi).toBe(1);
  const {createHash}=await import('node:crypto');
  expect(k.video_ozeti).toBe(createHash('sha256').update(await readFile(run+'/son-video.mp4')).digest('hex'));
  const {stdout}=await exec('ffprobe',['-v','error','-show_entries','stream=width,height','-of','csv=p=0',run+'/kontrol/sahne-1.jpg']);
  expect(stdout.trim()).toBe('1096,640');
});

test('beyaz şerit, başa sarma ve anlaşılmayan cümle: rapor kaldı, bulgu sahnesi ve zamanıyla',async()=>{
  duyulan='Bir kağıdı 42 kez katlayabilsen. Hımm.';
  const r=await is(istek([{sahne_no:1,dosya:'serit.png',tur:'gorsel',sure:2},{sahne_no:2,dosya:'saran.mp4',tur:'video',sure:2}],KELIMELER));
  expect(r.durum).toBe('tamamlandi'); // kurgu işi bulgu yüzünden hata vermez; kararı şef ve çalıştırıcı verir
  const k=await rapor();
  expect(k.sonuc).toBe('kaldi');
  const tur=(t:string)=>k.bulgular.filter((b:any)=>b.tur===t);
  expect(tur('beyaz_serit')).toEqual([expect.objectContaining({seviye:'hata',sahne_no:1,mesaj:expect.stringMatching(/sağ kenarda %25/)})]);
  expect(tur('ani_sicrama')).toEqual([expect.objectContaining({seviye:'hata',sahne_no:2,baslangic:3})]);
  expect(tur('anlasilmayan_ses')).toEqual([expect.objectContaining({seviye:'hata',sahne_no:1,baslangic:1.9,
    mesaj:expect.stringContaining('“Ay’a ulaşır her katta iki katına çıkar”')})]);
});

test('konuşma tanıma servisi yoksa ses denetlenmedi uyarısı; görüntü yine denetlenir',async()=>{
  process.env.YAZIYA_DOK_ADRESI='http://127.0.0.1:9';
  try {
    expect((await is(istek([{sahne_no:1,dosya:'temiz.png',tur:'gorsel',sure:3}],KELIMELER))).durum).toBe('tamamlandi');
  }finally{process.env.YAZIYA_DOK_ADRESI='http://127.0.0.1:'+(sunucu.address() as any).port;}
  const k=await rapor();
  expect(k).toMatchObject({sonuc:'gecti',goruntu:{denetlendi:true},ses:{denetlendi:false,neden:expect.stringMatching(/ulaşılamadı/)},
    bulgular:[{tur:'ses_denetlenemedi',seviye:'uyari'}]});
});
