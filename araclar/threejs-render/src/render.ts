import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {AracHatasi,kareSayisi,type Istek} from './core.js';
const exec=promisify(execFile);
export async function olc(path:string){
 try{
  const {stdout}=await exec('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',path],{timeout:20000,maxBuffer:1048576});
  const raw=JSON.parse(stdout),v=raw.streams.find((s:any)=>s.codec_type==='video');
  const [n,d]=v.avg_frame_rate.split('/').map(Number);
  return {raw,genislik:v.width,yukseklik:v.height,fps:n/d,sure:Number(raw.format.duration),codec:v.codec_name,piksel:v.pix_fmt,kare:Number(v.nb_read_frames)};
 }catch{throw new AracHatasi('MEDYA_HATASI','ffprobe metaveriyi okuyamadı.');}
}
/**
 * Worker sürecini çalıştırır, ilerlemeyi ve aşama zaman sınırlarını izler; worker'ın tanısını döndürür.
 * `ek` worker girdisine eklenir (ör. önizleme zamanları). Çıktı dosyaları `dir` içindedir.
 */
function isci(r:Istek,kod:string,dir:string,progress:(n:number)=>void,env:NodeJS.ProcessEnv,ek:Record<string,unknown>={}):Promise<any>{
  return new Promise((resolve,reject)=>{
   const child=spawn(process.execPath,[fileURLToPath(new URL('./worker.js',import.meta.url))],{
    detached:true,stdio:['pipe','pipe','pipe'],env:{
     PATH:process.env.PATH,HOME:dir,TMPDIR:dir,PLAYWRIGHT_BROWSERS_PATH:process.env.PLAYWRIGHT_BROWSERS_PATH,
     RENDER_BACKEND:env.RENDER_BACKEND??'auto',RENDER_ISCI:env.RENDER_ISCI??'',FFMPEG_BIN:env.FFMPEG_BIN??'ffmpeg',
     CHROMIUM_EXECUTABLE:env.CHROMIUM_EXECUTABLE??''
    }
   });
   let done=false,buffer='',stage:NodeJS.Timeout;
   const browsers=new Set<number>();
   const kill=()=>{
    // Playwright Chromium'u kendi detached grubunda açar; yalnızca worker grubunu öldürmek yetmez.
    for(const pid of [child.pid!,...browsers]){try{process.kill(-pid,'SIGKILL');}catch{}}
   };
   const finish=(error?:Error,value?:any)=>{
    if(done)return;done=true;clearTimeout(total);clearTimeout(stage);kill();
    error?reject(error):resolve(value);
   };
   const arm=(ms:number)=>{clearTimeout(stage);stage=setTimeout(()=>finish(new AracHatasi('RENDER_ZAMAN_ASIMI','Sahne aşama zaman sınırını aştı.')),ms);};
   const total=setTimeout(()=>finish(new AracHatasi('RENDER_ZAMAN_ASIMI','İş toplam zaman sınırını aştı.')),
     Math.min(600000,Math.max(1000,Number(env.RENDER_TIMEOUT_MS)||225000)));
   arm(15000);
   child.on('error',()=>finish(new AracHatasi('TARAYICI_HATASI','Render alt süreci başlatılamadı.')));
   child.on('exit',()=>{if(!done)finish(new AracHatasi('TARAYICI_HATASI','Render süreci beklenmeden kapandı.'));});
   child.stderr.on('data',()=>{}); // Ham sahne/kütüphane çıktısı API'ye veya loga taşınmaz.
   child.stdout.on('data',(data)=>{
    buffer+=data.toString();
    if(buffer.length>65536){finish(new AracHatasi('TARAYICI_HATASI','Alt süreç yanıt sınırını aştı.'));return;}
    let i;
    while((i=buffer.indexOf('\n'))>=0){
     const line=buffer.slice(0,i);buffer=buffer.slice(i+1);
     try{
      const m=JSON.parse(line);
      if(m.type==='process'&&Number.isInteger(m.pid)&&m.pid>1)browsers.add(m.pid);
      if(m.type==='process_exit')browsers.delete(m.pid);
      if(m.type==='stage')arm(m.ms);
      if(m.type==='progress')progress(m.value);
      if(m.type==='error')finish(new AracHatasi(m.kod,m.mesaj));
      if(m.type==='done')finish(undefined,m.diagnostic);
     }catch{finish(new AracHatasi('TARAYICI_HATASI','Alt süreç yanıtı okunamadı.'));}
    }
   });
   child.stdin.on('error',()=>{});
   child.stdin.end(JSON.stringify({r,kod,dir,...ek}));
  });
}
export async function render(r:Istek,kod:string,progress:(n:number)=>void,env=process.env){
 const frames=kareSayisi(r.sure,r.fps);
 const dir=await mkdtemp(join(tmpdir(),'b2-'));
 try{
  const result=await isci(r,kod,dir,progress,env);
  const path=join(dir,'video.mp4'),meta=await olc(path);
  if(meta.codec!=='h264'||meta.piksel!=='yuv420p'||meta.kare!==frames||
     meta.genislik!==r.genislik||meta.yukseklik!==r.yukseklik||meta.fps!==r.fps||Math.abs(meta.sure-r.sure)>1/r.fps)
   throw new AracHatasi('VIDEO_SOZLESME_HATASI','Video istenen boyut/fps/süre/kare koşulunu sağlamadı.');
  // Tanı yalnızca bellekte döner; kalıcı kanıtı isteyen test betiği kaydeder.
  return {bytes:await readFile(path),meta,diagnostic:result};
 }finally{await rm(dir,{recursive:true,force:true});}
}
/**
 * Önizleme: sahneyi videodaki gibi kurar, yalnızca verilen anları çizer ve yan yana tek JPEG yapar.
 * Three.js ajanı kendi çizimine bununla bakar; video üretmez. Üst ve alt %22'lik yazı bantları sarı çizgiyle işaretlidir.
 */
export async function onizleme(r:Istek,kod:string,zamanlar:number[],env=process.env){
 kareSayisi(r.sure,r.fps);
 const dir=await mkdtemp(join(tmpdir(),'b2-'));
 try{
  const diagnostic=await isci(r,kod,dir,()=>{},env,{zamanlar});
  return {bytes:await readFile(join(dir,'onizleme.jpg')),diagnostic};
 }finally{await rm(dir,{recursive:true,force:true});}
}
