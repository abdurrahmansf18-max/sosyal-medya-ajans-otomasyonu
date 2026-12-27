import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {availableParallelism} from 'node:os';
import {parse} from 'acorn';
import {AracHatasi,kareSayisi} from './core.js';
const send=(o:any)=>process.stdout.write(JSON.stringify(o)+'\n');
const stage=(ms:number)=>send({type:'stage',ms});
let input='';for await(const x of process.stdin)input+=x;
const {r,kod,dir,zamanlar}=JSON.parse(input) as {r:any,kod:string,dir:string,zamanlar?:number[]};
/** Bir Chromium süreci ve içindeki sahne sayfası. Her çizici ayrı süreçtir: yazılım çizimi tarayıcı başına tek GPU sürecinde sıraya girer. */
interface Cizici{server:any;browser?:any;page?:any;renderer?:string;vendor?:string}
const acik=new Set<Cizici>();
let encoder:any;
async function launch(mode:string):Promise<Cizici>{
 const software=mode==='software';
 const server=await chromium.launchServer({host:'127.0.0.1',headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,timeout:10000,
  args:['--disable-dev-shm-usage','--disable-background-networking','--disable-features=WebRtcHideLocalIpsWithMdns',
   '--force-color-profile=srgb','--js-flags=--max-old-space-size=256','--renderer-process-limit=2','--use-gl=angle',software?'--use-angle=swiftshader':'--use-angle=gl-egl',
   ...(software?['--enable-unsafe-swiftshader']:['--disable-software-rasterizer'])]});
 const c:Cizici={server};acik.add(c);
 send({type:'process',pid:server.process().pid});
 c.browser=await chromium.connect(server.wsEndpoint(),{timeout:10000});
 return c;
}
async function kapat(c:Cizici){
 if(!acik.delete(c))return;
 const pid=c.server.process().pid;
 await c.browser?.close().catch(()=>{});
 await c.server.close().catch(()=>{});
 if(pid)send({type:'process_exit',pid});
}
const kapatHepsi=()=>Promise.all([...acik].map(kapat));
function imports(node:any):boolean {
 if(!node||typeof node!=='object')return false;
 if(node.type==='ImportDeclaration'||node.type==='ImportExpression'||
   ((node.type==='ExportNamedDeclaration'||node.type==='ExportAllDeclaration')&&node.source))return true;
 return Object.values(node).some(v=>Array.isArray(v)?v.some(imports):imports(v));
}
/**
 * Sahne kodunun hatası: ilk satır ve koddaki satır numarası. Three.js ajanı hatayı bununla düzeltir.
 * Ham yığın izi ve tarayıcı çıktısı taşınmaz; metin tek satır ve en çok 200 karakterdir.
 */
function sahneHatasi(e:any){
 const ham=String(e?.message??'');
 const metin=ham.split('\n')[0].replace(/^page\.evaluate: /,'').replace(/(blob:|https?:)\S+/g,'').replace(/[\x00-\x1f\x7f]+/g,' ').trim().slice(0,200);
 const satir=/blob:https:\/\/render\.invalid\/[\w-]+:(\d+):\d+/.exec(ham)?.[1];
 return (metin||'bilinmeyen hata')+(satir?' (kod satırı '+satir+')':'');
}
/**
 * Paralel çizici sayısı: RENDER_ISCI (1-8, varsayılan 2), işlemci çekirdeğinin yarısını geçmez.
 * Her çizici yaklaşık bir çekirdek kullanır; kodlayıcıya ve sisteme pay kalır.
 */
function isciSayisi(frames:number){
 const ham=process.env.RENDER_ISCI||'2',sayi=Number(ham);
 if(!/^\d+$/.test(ham)||sayi<1||sayi>8)throw new AracHatasi('CIZIM_AYARI','RENDER_ISCI 1-8 arası tam sayı olmalı.');
 const isci=Math.min(sayi,Math.max(1,Math.floor(availableParallelism()/2)));
 return frames<2*parcaBoyu(frames,isci)?1:isci;
}
/** Bir çizicinin art arda çizdiği kare sayısı. Küçük parça yükü dengeler; her atlamada bir denetim karesi çizilir. */
const parcaBoyu=(frames:number,isci:number)=>Math.min(60,Math.max(8,Math.ceil(frames/(3*isci))));
const ozet=(b:Buffer)=>createHash('sha256').update(b).digest('base64');
try{
 const frames=kareSayisi(r.sure,r.fps);
 let ast:any;
 try{ast=parse(kod,{ecmaVersion:'latest',sourceType:'module'});}catch(e:any){throw new AracHatasi('SAHNE_SOZDIZIMI','Sahne JavaScript sözdizimi geçersiz: '+sahneHatasi(e));}
 if(imports(ast))throw new AracHatasi('SAHNE_IMPORT_YASAK','Sahne import yapamaz; THREE parametresi kullanılmalı.');
 if(!ast.body.some((n:any)=>n.type==='ExportDefaultDeclaration'))
  throw new AracHatasi('SAHNE_EXPORT_YOK','Sahnede varsayılan dışa aktarım yok.');
 const requested=process.env.RENDER_BACKEND??'auto';
 if(!['auto','software','gpu'].includes(requested))throw new AracHatasi('CIZIM_AYARI','RENDER_BACKEND auto/software/gpu olmalı.');
 const isci=isciSayisi(frames);
 const require=createRequire(import.meta.url),three=await readFile(join(dirname(require.resolve('three')),'three.module.js'),'utf8');
 const core=await readFile(join(dirname(require.resolve('three')),'three.core.js'),'utf8').catch(()=>null);
 /**
  * Sahneye `EK` olarak verilen Three.js eklentileri (parlama, son işlem, stüdyo ortamı, yuvarlak kutu). Yalnızca
  * examples/jsm altındaki bu dört klasörden dosya verilir; dosyalardaki 'three' içe aktarımı sayfadaki aynı Three.js'e
  * bağlanır. Sahne kodu yine import yapamaz; eklentileri çalıştırıcı yükler.
  */
 const jsmKlasoru=join(dirname(require.resolve('three')),'..','examples','jsm'),jsmOnbellek=new Map<string,string|null>();
 async function jsm(yol:string){
  if(!jsmOnbellek.has(yol))jsmOnbellek.set(yol,await readFile(join(jsmKlasoru,yol),'utf8')
   .then(k=>k.replace(/from\s+(['"])three\1/g,"from '/three.js'")).catch(()=>null));
  return jsmOnbellek.get(yol)!;
 }
 /** Yeni bağlam ve sayfa: ağ kapalı, saat ve rastgele sayı sabit. Sayfanın WebGL bilgisini çiziciye yazar. */
 async function sayfaAc(c:Cizici){
  const context=await c.browser.newContext({viewport:{width:r.genislik,height:r.yukseklik},deviceScaleFactor:1,
   serviceWorkers:'block',acceptDownloads:false,permissions:[]});
  await context.route('**/*',async (route:any)=>{
   const req=route.request(),url=req.url();
   if(req.method()!=='GET')return route.abort();
   if(url==='https://render.invalid/')return route.fulfill({contentType:'text/html',
    headers:{'Content-Security-Policy':"default-src 'none'; script-src 'self' blob:; connect-src 'none'; img-src data:; style-src 'unsafe-inline'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"},
    body:'<!doctype html><html><body style="margin:0"><canvas id="c"></canvas></body></html>'});
   if(url==='https://render.invalid/three.js')return route.fulfill({contentType:'text/javascript',body:three});
   if(url==='https://render.invalid/three.core.js'&&core)return route.fulfill({contentType:'text/javascript',body:core});
   const ek=/^https:\/\/render\.invalid\/jsm\/((?:postprocessing|shaders|environments|geometries)\/[A-Za-z0-9]+\.js)$/.exec(url);
   if(ek){const body=await jsm(ek[1]);if(body!==null)return route.fulfill({contentType:'text/javascript',body});}
   return route.abort();
  });
  await context.routeWebSocket('**/*',(ws:any)=>ws.close());
  const page=await context.newPage();
  await page.addInitScript(()=>{
   const w=window as any;w.__b2time=0;
   const RealDate=Date;const epoch=1700000000000;
   class FixedDate extends RealDate{
    constructor(...args:any[]){super(args.length?args[0]:epoch+w.__b2time*1000);}
    static now(){return epoch+w.__b2time*1000;}
   }
   Object.defineProperty(window,'Date',{value:FixedDate,writable:false,configurable:false});
   Object.defineProperty(performance,'now',{value:()=>w.__b2time*1000,writable:false,configurable:false});
   Object.defineProperty(performance,'timeOrigin',{value:epoch});
   let seed=123456789;
   Math.random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
   Object.defineProperty(window,'open',{value:()=>null,writable:false,configurable:false});
   for(const name of ['RTCPeerConnection','webkitRTCPeerConnection','WebTransport','WebSocket','EventSource','Worker','SharedWorker']){
    Object.defineProperty(window,name,{value:undefined,writable:false,configurable:false});
   }
   window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{};
   window.setTimeout=(()=>0) as any;window.setInterval=(()=>0) as any;
  });
  await page.goto('https://render.invalid/');
  const glInfo=await page.evaluate(()=>{
   const c=document.createElement('canvas'),g=c.getContext('webgl2');
   if(!g)return null;
   const ext=g.getExtension('WEBGL_debug_renderer_info');
   const out={renderer:ext?g.getParameter(ext.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER),
    vendor:ext?g.getParameter(ext.UNMASKED_VENDOR_WEBGL):g.getParameter(g.VENDOR)};
   g.getExtension('WEBGL_lose_context')?.loseContext();return out;
  });
  if(!glInfo)throw Error('WEBGL_YOK');
  Object.assign(c,{page,renderer:glInfo.renderer,vendor:glInfo.vendor});
 }
 async function sahneKur(c:Cizici){
  await c.page.evaluate(async({kod,r,donanim}:any)=>{
   const w=window as any;w.__b2time=0;
   const modulePath='/three.js';const THREE=await import(modulePath);
   const yukle=(yol:string)=>import('/jsm/'+yol+'.js');
   const [ec,rp,ub,op,sp,re,rb]=await Promise.all(['postprocessing/EffectComposer','postprocessing/RenderPass',
    'postprocessing/UnrealBloomPass','postprocessing/OutputPass','postprocessing/ShaderPass',
    'environments/RoomEnvironment','geometries/RoundedBoxGeometry'].map(yukle));
   const EK=Object.freeze({EffectComposer:ec.EffectComposer,RenderPass:rp.RenderPass,UnrealBloomPass:ub.UnrealBloomPass,
    OutputPass:op.OutputPass,ShaderPass:sp.ShaderPass,RoomEnvironment:re.RoomEnvironment,RoundedBoxGeometry:rb.RoundedBoxGeometry});
   const url=URL.createObjectURL(new Blob([kod],{type:'text/javascript'}));
   try{
    const module=await import(url);
    if(typeof module.default!=='function')throw Error('SAHNE_EXPORT_YOK');
    const canvas=document.getElementById('c') as HTMLCanvasElement;
    canvas.width=r.genislik;canvas.height=r.yukseklik;
    const scene=module.default({THREE,EK,donanim,canvas,genislik:r.genislik,yukseklik:r.yukseklik,fps:r.fps,sure:r.sure});
    if(!scene||typeof scene.renderAt!=='function')throw Error('RENDERAT_YOK');
    w.__b2render=scene.renderAt.bind(scene);
   }finally{URL.revokeObjectURL(url);}
  },{kod,r,donanim:actual}).catch((e:any)=>{
   if(e.message.includes('RENDERAT_YOK'))throw new AracHatasi('RENDERAT_YOK','Sahne renderAt(t) döndürmüyor.');
   if(e.message.includes('SAHNE_EXPORT_YOK'))throw new AracHatasi('SAHNE_EXPORT_YOK','Varsayılan dışa aktarım fonksiyon değil.');
   throw new AracHatasi('SAHNE_CALISMA_HATASI','Sahne başlatılırken hata oluştu: '+sahneHatasi(e));
  });
 }
 async function anlik(c:Cizici,t:number):Promise<Buffer>{
  const png=await c.page.evaluate((t:number)=>{
   const w=window as any;w.__b2time=t;w.__b2render(t);
   return (document.getElementById('c') as HTMLCanvasElement).toDataURL('image/png').split(',')[1];
  },t).catch((e:any)=>{throw new AracHatasi('SAHNE_CALISMA_HATASI','renderAt('+t.toFixed(2)+') sırasında hata oluştu: '+sahneHatasi(e));});
  return Buffer.from(png,'base64');
 }
 const kare=(c:Cizici,i:number)=>anlik(c,i/r.fps);
 let renderer='',actual='',fallback:string|undefined,vendor='',chromiumSurumu='';
 let ilk:Cizici|undefined;
 for(const mode of requested==='auto'?['gpu','software']:[requested]){
  stage(15000);
  let c:Cizici|undefined;
  try{
   c=await launch(mode);await sayfaAc(c);
   const isSoftware=/swiftshader|llvmpipe|softpipe|software|lavapipe/i.test(c.renderer!);
   if(mode==='gpu'&&isSoftware)throw Error('GPU_YERINE_YAZILIM');
   renderer=c.renderer!;vendor=c.vendor!;actual=isSoftware?'software':'gpu';ilk=c;break;
  }catch(e:any){
   if(c)await kapat(c);
   if(requested==='auto'&&mode==='gpu'){fallback=['WEBGL_YOK','GPU_YERINE_YAZILIM'].includes(e.message)?e.message:'TARAYICI_BASLATMA';continue;}
   throw new AracHatasi('TARAYICI_HATASI','İstenen çizim yolu veya Chromium başlatılamadı: '+(['WEBGL_YOK','GPU_YERINE_YAZILIM'].includes(e.message)?e.message:'TARAYICI_BASLATMA'));
  }
 }
 if(!ilk)throw new AracHatasi('TARAYICI_HATASI','Çizici bulunamadı.');
 chromiumSurumu=ilk.browser.version();
 stage(5000);
 await sahneKur(ilk);
 if(zamanlar){
  // Önizleme: yalnızca istenen anlar çizilir, yan yana tek JPEG olur. Yazı bantları (üst ve alt %22) sarı çizgiyle işaretlenir.
  const pngler:Buffer[]=[];
  for(const t of zamanlar){stage(15000);pngler.push(await anlik(ilk,t));}
  stage(20000);
  const jpg=spawn(process.env.FFMPEG_BIN??'ffmpeg',['-v','error','-f','image2pipe','-i','pipe:0','-vf',
   'scale=360:-2,drawbox=x=0:y=ih*0.22:w=iw:h=2:color=yellow@0.8:t=fill,drawbox=x=0:y=ih*0.78:w=iw:h=2:color=yellow@0.8:t=fill,'+
   'tile='+pngler.length+'x1:padding=8:color=white','-frames:v','1','-q:v','3','-y',join(dir,'onizleme.jpg')],{stdio:['pipe','ignore','ignore']});
  encoder=jpg;
  const bitti=new Promise<number>(res=>{jpg.on('close',(k:number)=>res(k));jpg.on('error',()=>res(-1));});
  jpg.stdin.on('error',()=>{});
  for(const b of pngler)jpg.stdin.write(b);
  jpg.stdin.end();
  if(await bitti!==0)throw new AracHatasi('FFMPEG_HATASI','Önizleme görüntüsü oluşturulamadı.');
  await kapatHepsi();
  send({type:'done',diagnostic:{istenen:requested,etkin:actual,renderer,vendor,fallback,chromium:chromiumSurumu,three:'0.170.0',zamanlar}});
  process.exit(0);
 }
 const path=join(dir,'video.mp4');
 /**
  * Kareleri çizip tek FFmpeg'e sırasıyla verir. Çizici sayısı birden çoksa kareler parçalara bölünür, ek çiziciler
  * kendi tarayıcılarında aynı sahneyi kurar ve boştaki çizici sıradaki parçayı alır. Kodlayıcıya giden kare dizisi ve
  * ayarları tek çizicidekiyle aynıdır; bu yüzden video bit bit aynı çıkar.
  *
  * Sahne sözleşmesi renderAt(t)'nin durum biriktirmemesini ister. Buna uymayan sahne paralel çizimde farklı kare verir;
  * bunu yakalamak için bir çizici kendi kaldığı yerden devam etmeyen bir parçaya geçtiğinde önce bir önceki kareyi çizer
  * ve sıradaki çizicinin aynı karesiyle karşılaştırır. Herhangi bir fark, ek çizicide hata ya da yarım parça olursa
  * false döner: çağıran işi tek çiziciyle baştan yapar ve sonuç eski davranışla aynı olur.
  */
 async function ciz(bas:Cizici,isci:number,mode:string):Promise<boolean>{
  const C=isci>1?parcaBoyu(frames,isci):frames,n=Math.ceil(frames/C);
  encoder=spawn(process.env.FFMPEG_BIN??'ffmpeg',['-v','error','-f','image2pipe','-framerate',String(r.fps),
   '-i','pipe:0','-an','-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p',
   '-threads','2','-map_metadata','-1','-fflags','+bitexact','-flags:v','+bitexact',
   '-movflags','+faststart','-y',path],{stdio:['pipe','ignore','pipe']});
  const kodlayici=encoder;
  let encoderFailed=false;kodlayici.on('error',()=>{encoderFailed=true;});kodlayici.stdin.on('error',()=>{encoderFailed=true;});
  kodlayici.stderr.on('data',()=>{});
  const finished=new Promise<number>((resolve)=>{kodlayici.on('close',(code:number)=>resolve(code));kodlayici.on('error',()=>resolve(-1));});
  const hazir=new Map<number,Buffer>(),hatalar=new Map<number,AracHatasi>(),izler=new Map<number,{kontrol?:string,referans?:string}>();
  let yazilan=0,siradaki=0,dur=false,uyumsuz=false,kullanilan=0;
  const bekleyenler:(()=>void)[]=[];
  const bekle=()=>new Promise<void>(res=>bekleyenler.push(res));
  const tetikle=()=>{for(const f of bekleyenler.splice(0))f();};
  const iz=(i:number,tur:'kontrol'|'referans',deger:string)=>{
   const k=izler.get(i)??{};k[tur]=deger;izler.set(i,k);
   if(k.kontrol&&k.referans&&k.kontrol!==k.referans){uyumsuz=true;tetikle();}
  };
  async function calis(c:Cizici){
   // sirada: bu çizici sahneyi kurduktan sonra yalnızca 0..son karelerini sırayla çizdi (tek çizicinin yaptığının aynısı).
   let son=-1,sirada=true,basladi=false;
   try{
    while(!dur&&siradaki<n){
     // Kodlayıcının çok gerisinde kalan parça varken önden giden kareler bellekte birikmesin.
     if(siradaki>Math.floor(yazilan/C)+isci){await bekle();continue;}
     const j=siradaki++,s=j*C,e=Math.min(frames,s+C);
     if(!basladi){basladi=true;kullanilan++;}
     if(son!==s-1){sirada=false;iz(s-1,'kontrol',ozet(await kare(c,s-1)));}
     for(let i=s;i<e&&!dur;i++){
      const png=await kare(c,i);
      if(i===e-1&&e<frames)iz(i,'referans',ozet(png));
      hazir.set(i,png);son=i;tetikle();
     }
    }
   }catch(e:any){
    if(dur)return;
    // Sırayla çizen çizicinin hatası tek çizicide de aynı karede olurdu; olduğu gibi bildirilir.
    if(sirada&&e instanceof AracHatasi)hatalar.set(son+1,e);
    else uyumsuz=true;
   }finally{tetikle();}
  }
  const ekler:Promise<void>[]=[];
  void calis(bas);
  for(let w=1;w<isci;w++)ekler.push((async()=>{
   let c:Cizici|undefined;
   try{
    c=await launch(mode);if(dur)return;
    await sayfaAc(c);if(dur||c.renderer!==renderer)return;
    await sahneKur(c);if(dur)return;
    await calis(c);
   }catch{/* Ek çizici açılamazsa iş kalan çizicilerle sürer. */}
   finally{if(c)await kapat(c);}
  })());
  let tamam=false;
  try{
   stage(5000);
   while(yazilan<frames&&!uyumsuz){
    const h=hatalar.get(yazilan);if(h)throw h;
    const png=hazir.get(yazilan);
    if(!png){await bekle();continue;}
    hazir.delete(yazilan);
    if(encoderFailed)throw new AracHatasi('FFMPEG_HATASI','FFmpeg başlatılamadı veya kare akışı kesildi.');
    if(!kodlayici.stdin.write(png))await Promise.race([once(kodlayici.stdin,'drain'),finished.then(()=>{throw new AracHatasi('FFMPEG_HATASI','FFmpeg kare akışını kapattı.');})]);
    yazilan++;tetikle();stage(5000);
    send({type:'progress',value:0.1+0.8*yazilan/frames});
   }
   tamam=!uyumsuz;
  }finally{
   dur=true;tetikle();
   if(!tamam){
    // Hata ya da uyuşmazlık: kodlayıcı ve bütün tarayıcılar kapanır; açılmakta olan ek çizici de kendini kapatır.
    kodlayici.kill('SIGKILL');await finished;await kapatHepsi();await Promise.all(ekler);
   }
  }
  if(uyumsuz)return false;
  stage(20000);kodlayici.stdin.end();
  if(await finished!==0)throw new AracHatasi('FFMPEG_HATASI','FFmpeg videoyu kodlayamadı.');
  // Ek çiziciler işleri bitince kendini kapatır; hâlâ açılmakta olan varsa sahipsiz Chromium kalmasın diye beklenir.
  await Promise.all(ekler);
  kullanilanIsci=kullanilan;
  return true;
 }
 let kullanilanIsci=1,siraliTekrar=false;
 if(!await ciz(ilk,isci,actual)){
  // Paralel kareler tek çizicininkiyle uyuşmadı: sahne durum biriktiriyor. Temiz tarayıcıda tek çiziciyle baştan.
  siraliTekrar=true;await kapatHepsi();
  stage(15000);
  let c:Cizici;
  try{c=await launch(actual);await sayfaAc(c);}
  catch{throw new AracHatasi('TARAYICI_HATASI','İstenen çizim yolu veya Chromium başlatılamadı: TARAYICI_BASLATMA');}
  stage(5000);await sahneKur(c);
  await ciz(c,1,actual);
 }
 const diagnostic={istenen:requested,etkin:actual,renderer,vendor,fallback,
  chromium:chromiumSurumu,three:'0.170.0',kare:frames,isci:kullanilanIsci,sirali_tekrar:siraliTekrar};
 await kapatHepsi();
 send({type:'done',diagnostic});
}catch(e:any){
 const err=e instanceof AracHatasi?e:new AracHatasi('TARAYICI_HATASI','Tarayıcı beklenmeyen hata verdi.');
 send({type:'error',kod:err.kod,mesaj:err.message});
}finally{encoder?.kill('SIGKILL');}
process.exit(0);
