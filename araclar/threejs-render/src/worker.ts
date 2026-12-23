import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {parse} from 'acorn';
import {AracHatasi,kareSayisi} from './core.js';
const send=(o:any)=>process.stdout.write(JSON.stringify(o)+'\n');
const stage=(ms:number)=>send({type:'stage',ms});
let input='';for await(const x of process.stdin)input+=x;
const {r,kod,dir}=JSON.parse(input);
let browser:any,encoder:any,server:any;
async function launch(mode:string){
 const software=mode==='software';
 server=await chromium.launchServer({host:'127.0.0.1',headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,timeout:10000,
  args:['--disable-dev-shm-usage','--disable-background-networking','--disable-features=WebRtcHideLocalIpsWithMdns',
   '--force-color-profile=srgb','--js-flags=--max-old-space-size=256','--renderer-process-limit=2','--use-gl=angle',software?'--use-angle=swiftshader':'--use-angle=egl',
   ...(software?['--enable-unsafe-swiftshader']:['--disable-software-rasterizer'])]});
 send({type:'process',pid:server.process().pid});
 return chromium.connect(server.wsEndpoint(),{timeout:10000});
}
async function closeBrowser(){
 const pid=server?.process().pid;
 await browser?.close().catch(()=>{});
 await server?.close().catch(()=>{});
 if(pid)send({type:'process_exit',pid});
 browser=undefined;server=undefined;
}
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
try{
 const frames=kareSayisi(r.sure,r.fps);
 let ast:any;
 try{ast=parse(kod,{ecmaVersion:'latest',sourceType:'module'});}catch(e:any){throw new AracHatasi('SAHNE_SOZDIZIMI','Sahne JavaScript sözdizimi geçersiz: '+sahneHatasi(e));}
 if(imports(ast))throw new AracHatasi('SAHNE_IMPORT_YASAK','Sahne import yapamaz; THREE parametresi kullanılmalı.');
 if(!ast.body.some((n:any)=>n.type==='ExportDefaultDeclaration'))
  throw new AracHatasi('SAHNE_EXPORT_YOK','Sahnede varsayılan dışa aktarım yok.');
 const requested=process.env.RENDER_BACKEND??'auto';
 if(!['auto','software','gpu'].includes(requested))throw new AracHatasi('CIZIM_AYARI','RENDER_BACKEND auto/software/gpu olmalı.');
 const require=createRequire(import.meta.url),three=await readFile(join(dirname(require.resolve('three')),'three.module.js'),'utf8');
 const core=await readFile(join(dirname(require.resolve('three')),'three.core.js'),'utf8').catch(()=>null);
 let page:any,renderer='',actual='',fallback:string|undefined,glInfo:any;
 for(const mode of requested==='auto'?['gpu','software']:[requested]){
  stage(15000);
  try{
   browser=await launch(mode);
   const context=await browser.newContext({viewport:{width:r.genislik,height:r.yukseklik},deviceScaleFactor:1,
    serviceWorkers:'block',acceptDownloads:false,permissions:[]});
   await context.route('**/*',async (route:any)=>{
    const req=route.request(),url=req.url();
    if(req.method()!=='GET')return route.abort();
    if(url==='https://render.invalid/')return route.fulfill({contentType:'text/html',
     headers:{'Content-Security-Policy':"default-src 'none'; script-src 'self' blob:; connect-src 'none'; img-src data:; style-src 'unsafe-inline'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"},
     body:'<!doctype html><html><body style="margin:0"><canvas id="c"></canvas></body></html>'});
    if(url==='https://render.invalid/three.js')return route.fulfill({contentType:'text/javascript',body:three});
    if(url==='https://render.invalid/three.core.js'&&core)return route.fulfill({contentType:'text/javascript',body:core});
    return route.abort();
   });
   await context.routeWebSocket('**/*',(ws:any)=>ws.close());
   page=await context.newPage();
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
   glInfo=await page.evaluate(()=>{
    const c=document.createElement('canvas'),g=c.getContext('webgl2');
    if(!g)return null;
    const ext=g.getExtension('WEBGL_debug_renderer_info');
    const out={renderer:ext?g.getParameter(ext.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER),
     vendor:ext?g.getParameter(ext.UNMASKED_VENDOR_WEBGL):g.getParameter(g.VENDOR)};
    g.getExtension('WEBGL_lose_context')?.loseContext();return out;
   });
   if(!glInfo)throw Error('WEBGL_YOK');
   renderer=glInfo.renderer;
   const isSoftware=/swiftshader|llvmpipe|softpipe|software|lavapipe/i.test(renderer);
   if(mode==='gpu'&&isSoftware)throw Error('GPU_YERINE_YAZILIM');
   actual=isSoftware?'software':'gpu';break;
  }catch(e:any){
   await closeBrowser();
   if(requested==='auto'&&mode==='gpu'){fallback=['WEBGL_YOK','GPU_YERINE_YAZILIM'].includes(e.message)?e.message:'TARAYICI_BASLATMA';continue;}
   throw new AracHatasi('TARAYICI_HATASI','İstenen çizim yolu veya Chromium başlatılamadı: '+(['WEBGL_YOK','GPU_YERINE_YAZILIM'].includes(e.message)?e.message:'TARAYICI_BASLATMA'));
  }
 }
 if(!browser)throw new AracHatasi('TARAYICI_HATASI','Çizici bulunamadı.');
 stage(5000);
 await page.evaluate(async({kod,r}:any)=>{
  const w=window as any;w.__b2time=0;
  const modulePath='/three.js';const THREE=await import(modulePath);
  const url=URL.createObjectURL(new Blob([kod],{type:'text/javascript'}));
  try{
   const module=await import(url);
   if(typeof module.default!=='function')throw Error('SAHNE_EXPORT_YOK');
   const canvas=document.getElementById('c') as HTMLCanvasElement;
   canvas.width=r.genislik;canvas.height=r.yukseklik;
   const scene=module.default({THREE,canvas,genislik:r.genislik,yukseklik:r.yukseklik,fps:r.fps,sure:r.sure});
   if(!scene||typeof scene.renderAt!=='function')throw Error('RENDERAT_YOK');
   w.__b2render=scene.renderAt.bind(scene);
  }finally{URL.revokeObjectURL(url);}
 },{kod,r}).catch((e:any)=>{
  if(e.message.includes('RENDERAT_YOK'))throw new AracHatasi('RENDERAT_YOK','Sahne renderAt(t) döndürmüyor.');
  if(e.message.includes('SAHNE_EXPORT_YOK'))throw new AracHatasi('SAHNE_EXPORT_YOK','Varsayılan dışa aktarım fonksiyon değil.');
  throw new AracHatasi('SAHNE_CALISMA_HATASI','Sahne başlatılırken hata oluştu: '+sahneHatasi(e));
 });
 const path=join(dir,'video.mp4');
 encoder=spawn(process.env.FFMPEG_BIN??'ffmpeg',['-v','error','-f','image2pipe','-framerate',String(r.fps),
  '-i','pipe:0','-an','-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p',
  '-threads','2','-map_metadata','-1','-fflags','+bitexact','-flags:v','+bitexact',
  '-movflags','+faststart','-y',path],{stdio:['pipe','ignore','pipe']});
 let encoderFailed=false;encoder.on('error',()=>{encoderFailed=true;});encoder.stdin.on('error',()=>{encoderFailed=true;});
 encoder.stderr.on('data',()=>{});
 const finished=new Promise<number>((resolve)=>{encoder.on('close',(code:number)=>resolve(code));encoder.on('error',()=>resolve(-1));});
 for(let i=0;i<frames;i++){
  stage(5000);
  const png=await page.evaluate((t:number)=>{
   const w=window as any;w.__b2time=t;w.__b2render(t);
   return (document.getElementById('c') as HTMLCanvasElement).toDataURL('image/png').split(',')[1];
  },i/r.fps).catch((e:any)=>{throw new AracHatasi('SAHNE_CALISMA_HATASI','renderAt('+(i/r.fps).toFixed(2)+') sırasında hata oluştu: '+sahneHatasi(e));});
  if(encoderFailed)throw new AracHatasi('FFMPEG_HATASI','FFmpeg başlatılamadı veya kare akışı kesildi.');
  if(!encoder.stdin.write(Buffer.from(png,'base64')))await Promise.race([once(encoder.stdin,'drain'),finished.then(()=>{throw new AracHatasi('FFMPEG_HATASI','FFmpeg kare akışını kapattı.');})]);
  send({type:'progress',value:0.1+0.8*(i+1)/frames});
 }
 stage(20000);encoder.stdin.end();
 if(await finished!==0)throw new AracHatasi('FFMPEG_HATASI','FFmpeg videoyu kodlayamadı.');
 const diagnostic={istenen:requested,etkin:actual,renderer,vendor:glInfo.vendor,fallback,
  chromium:browser.version(),three:'0.170.0',kare:frames};
 await closeBrowser();
 send({type:'done',diagnostic});
}catch(e:any){
 const err=e instanceof AracHatasi?e:new AracHatasi('TARAYICI_HATASI','Tarayıcı beklenmeyen hata verdi.');
 send({type:'error',kod:err.kod,mesaj:err.message});
}finally{encoder?.kill('SIGKILL');}
process.exit(0);
