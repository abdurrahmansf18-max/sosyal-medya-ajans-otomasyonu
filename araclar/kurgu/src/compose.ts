import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {AracHatasi,type Istek} from './core.js';
import {GuvenliDosyalar} from './files.js';
import {calistir} from './process.js';
import {girdiBicimi,inputOptions,probe,medyaKontrol,ciktiKontrol,kontrolKareleri} from './media.js';
import {zamanPlani,metinPlani} from './timeline.js';
import {sesHazirla,muzikSec,VARSAYILAN_SES_AYARI,type SesAyari,type Efekt} from './ses.js';
import {kaliteDenetle} from './kalite.js';

export async function kurgu(r:Istek,_id:string,progress:(n:number)=>void,options:{tani?:boolean;ses?:SesAyari;kalite?:boolean}={}){
  const started=performance.now(),files=new GuvenliDosyalar();
  const temp=await mkdtemp(join(tmpdir(),'b3-'));
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),Math.min(1800000,Math.max(1000,Number(process.env.KURGU_TIMEOUT_MS)||300000)));
  const signal=controller.signal;
  try {
    if(!r.cikti_dosyasi.endsWith('.mp4'))throw new AracHatasi('KURGU_SINIRI','Çıktı uzantısı .mp4 olmalı.');
    files.kontrol(r.calistirma_klasoru,r.cikti_dosyasi);
    if(!r.parcalar.length||r.parcalar.length>32||r.parcalar.reduce((s,p)=>s+p.sure,0)>900)
      throw new AracHatasi('KURGU_SINIRI','En çok 32 parça ve 900 saniye desteklenir.');
    const sources:{path:string;format:string;raw:any}[]=[];
    for(const [i,p] of r.parcalar.entries()){
      files.kontrol(r.calistirma_klasoru,p.dosya);
      const format=girdiBicimi(p.dosya,p.tur);
      const path=join(temp,'girdi-'+i+extname(p.dosya).toLowerCase());
      await files.snapshot(r.calistirma_klasoru,p.dosya,path);
      const raw=await probe(path,format,signal);
      medyaKontrol(raw,p.tur);sources.push({path,format,raw});
      progress(0.02+0.06*(i+1)/r.parcalar.length);
    }
    files.kontrol(r.calistirma_klasoru,r.ses_dosyasi);
    const audioFormat=girdiBicimi(r.ses_dosyasi,'ses');
    const sound=join(temp,'ses'+extname(r.ses_dosyasi).toLowerCase());
    await files.snapshot(r.calistirma_klasoru,r.ses_dosyasi,sound);
    const audioRaw=await probe(sound,audioFormat,signal),audio=medyaKontrol(audioRaw,'ses');
    const plan=zamanPlani(r,audio.duration);
    const events=metinPlani(r,plan.toplam_kare);
    const layout=await calistir('python3',[fileURLToPath(new URL('../betikler/metin_yerlesimi.py',import.meta.url))],
      {timeout:5000,signal,input:JSON.stringify(events),kod:'METIN_SINIRI'});
    const measured:{
      text:string;font:number;satir:number;genislik:number;y:number;
      parcalar?:{text:string;x:number;y:number;aktif:boolean}[];
    }[]=JSON.parse(layout.stdout);
    const sesSecimi=options.ses??VARSAYILAN_SES_AYARI;
    // Geçiş efektinin tepesi soldurmanın ortasına, yazı efekti yazının göründüğü kareye gelir.
    const efektler:Efekt[]=sesSecimi.ses_efektleri==='acik'?[
      ...plan.parcalar.flatMap((p,i)=>p.gecis_kare?[{tur:'gecis' as const,an:(plan.parcalar[i+1].baslangic_kare+p.gecis_kare/2)/30}]:[]),
      ...events.filter(e=>e.tur==='ekran').map(e=>({tur:'yazi' as const,an:e.ilk/30}))]:[];
    const muzik=sesSecimi.fon_muzigi==='kapali'?undefined:
      {ad:muzikSec(r.fon_muzigi,r.calistirma_klasoru),seviye:sesSecimi.fon_muzigi};
    const karisim=await sesHazirla({anlatim:sound,format:audioFormat,anlatimSuresi:audio.duration,videoSuresi:plan.sure,
      muzik,efektler,temp,signal});
    const filters:string[]=[],args=['-hide_banner','-v','warning','-nostdin','-filter_complex_threads','1'];
    for(const [i,p] of r.parcalar.entries()){
      const src=sources[i];
      if(p.tur==='gorsel')args.push('-threads','2','-protocol_whitelist','file,pipe','-f','image2',
        '-pattern_type','none','-loop','1','-framerate','30','-i',src.path);
      else {
        // Yalnız istenen parça süresini dolduracak döngüler. Solma payı ve son parçanın anlatım sonuna kadar
        // uzayan kısmı için yeni döngü açılmaz; yoksa video kapanışta klibin başına döner. Son kare tutulur.
        const duration=medyaKontrol(src.raw,'video').duration;
        const istenen=Math.min(plan.parcalar[i].kare,Math.round(p.sure*30));
        const loops=Math.max(0,Math.ceil((istenen/30-1e-7)/duration)-1);
        args.push('-threads','2',...inputOptions(src.format),'-stream_loop',String(loops),'-i',src.path);
      }
      const n=plan.parcalar[i].islenen_kare;
      let filter="setpts=PTS-STARTPTS,fps=30,"+
        (p.tur==='video'?'tpad=stop_mode=clone:stop=-1,':'')+
        "scale=w='max(2,trunc(iw*if(gt(sar,0),sar,1)/2)*2)':h=ih,setsar=1,"+
        'scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,'+
        'crop=1080:1920,setsar=1,trim=end_frame='+n;
      if(p.efekt==='yakinlastir')filter+=',scale=2160:3840:flags=lanczos,'+
        "zoompan=z='1+0.12*min(on,"+(n-1)+")/"+Math.max(n-1,1)+"':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=1080x1920:fps=30";
      filters.push('['+i+':v:0]'+filter+',format=yuv420p,settb=1/30,setpts=N[v'+i+']');
    }
    args.push(...inputOptions('wav'),'-i',karisim.dosya);
    let current='v0';
    for(let i=1;i<sources.length;i++){
      const fade=plan.parcalar[i-1].gecis_kare,label='mix'+i;
      const prefix='['+current+'][v'+i+']';
      if(fade)filters.push(prefix+'xfade=transition=fade:duration='+(fade/30)+':offset='+
        (plan.parcalar[i].baslangic_kare/30)+',settb=1/30,setpts=N['+label+']');
      else filters.push(prefix+'concat=n=2:v=1:a=0,settb=1/30,setpts=N['+label+']');
      current=label;
    }
    let overlay='trim=end_frame='+plan.toplam_kare+',settb=1/30,setpts=N,format=yuv420p';
    const fontPath=fileURLToPath(new URL('../yazi-tipi/Montserrat-ExtraBold.ttf',import.meta.url));
    for(const [i,event] of events.entries()){
      const m=measured[i];
      const enable=":enable='gte(n,"+event.ilk+")*lt(n,"+event.son+")'";
      if(event.tur==='altyazi'&&m.parcalar&&m.parcalar.length>=2){
        // Modern Reels altyazısı: kalın koyu kontur + gölge + aktif söylenen kelime kehribar vurgulu.
        // Her kelime ayrı data-only textfile içindedir; kullanıcı metni filtre veya shell'e girmez.
        for(const [j,p] of m.parcalar.entries()){
          const wordPath=join(temp,'metin-'+i+'-'+j+'.txt');
          await writeFile(wordPath,p.text,'utf8');
          const renk=p.aktif?'0xFDE047':'white';
          overlay+=',drawtext=fontfile='+fontPath+':textfile='+wordPath+
            ':expansion=none:fontsize='+m.font+':fontcolor='+renk+
            ':borderw=6:bordercolor=0x090d16@0.95:shadowcolor=black@0.8:shadowx=0:shadowy=5'+
            ':x='+p.x+':y='+p.y+enable;
        }
      } else {
        const textPath=join(temp,'metin-'+i+'.txt');
        await writeFile(textPath,m.text,'utf8');
        // Metin data-only dosyadadır. Kullanıcı metni filtre veya shell içinde yer almaz.
        if(event.tur==='altyazi'){
          overlay+=',drawtext=fontfile='+fontPath+':textfile='+textPath+
            ':expansion=none:fontsize='+m.font+':fontcolor=white'+
            ':borderw=6:bordercolor=0x090d16@0.95:shadowcolor=black@0.8:shadowx=0:shadowy=5'+
            ':line_spacing=0:x=(w-text_w)/2:y='+m.y+enable;
        } else {
          // Ekran yazısı 6 karede yukarı kayarak belirir, son 4 karede söner; çok kısa yazıda ikisi de kısalır.
          const sure=event.son-event.ilk,giris=Math.min(6,Math.ceil(sure/3)),cikis=Math.min(4,Math.floor(sure/3));
          const belirme='min(1,(n-'+(event.ilk-1)+')/'+giris+')';
          overlay+=',drawtext=fontfile='+fontPath+':textfile='+textPath+
            ':expansion=none:fontsize='+m.font+':fontcolor=white'+
            ":alpha='min("+belirme+",("+event.son+"-n)/"+(cikis+1)+")'"+
            ':box=1:boxcolor=0x0b1220@0.72:boxborderw=26:borderw=2:bordercolor=0x0b1220@0.5'+
            ':shadowcolor=black@0.45:shadowx=0:shadowy=3'+
            // Satırlar arasında nefes payı; satırlar metin_yerlesimi.py'de dengelenip ortalanır.
            ":line_spacing=12:x=(w-text_w)/2:y='"+m.y+'+24*(1-'+belirme+")'"+enable;
        }
      }
    }
    // Altyazı bandının arkasına alttan yukarı yumuşak karartma: parlak sahnede de beyaz altyazı okunur.
    // Geçiş bir kez hesaplanır (tek kare) ve döngüyle bütün videoya uygulanır; sahne içeriği ortada kalır.
    filters.push("color=c=0x05080f:s=1080x660:r=30:d=0.0334,format=rgba,geq=r='5':g='8':b='15':a='150*pow(Y/H,1.6)',"+
      'loop=loop=-1:size=1:start=0,settb=1/30,setpts=N[golge]');
    filters.push('['+current+'][golge]overlay=x=0:y=1260:shortest=1:eof_action=endall,'+overlay+'[out]');
    const graph=filters.join(';\n');
    const graphPath=join(temp,'filtre.txt');
    await writeFile(graphPath,graph);
    const output=join(temp,'son-video.mp4');
    args.push('-filter_complex_script',graphPath,'-map','[out]','-map',sources.length+':a:0',
      '-r','30','-fps_mode','cfr','-c:v','libx264',
      '-preset','veryfast','-crf','20','-threads','4','-pix_fmt','yuv420p',
      '-c:a','aac','-b:a','192k','-ar','48000','-ac','2',
      '-map_metadata','-1','-movflags','+faststart','-video_track_timescale','15360',
      '-fs','314572801','-progress','pipe:1','-stats_period','0.2','-nostats','-y',output);
    progress(0.12);
    const ff=await calistir(process.env.FFMPEG_BIN??'ffmpeg',args,{
      timeout:Math.min(1800000,Math.max(1,Number(process.env.FFMPEG_TIMEOUT_MS)||300000)),signal,
      progress:line=>{
        const m=line.match(/^out_time_us=(\d+)$/);
        if(m)progress(Math.min(0.92,0.12+0.8*Number(m[1])/1000000/plan.sure));
      }
    });
    progress(0.94);
    const checked=await ciktiKontrol(output,plan.toplam_kare,karisim.sure,signal);
    const kontrol=join(temp,'kontrol-kareleri.jpg');
    await kontrolKareleri(output,plan.toplam_kare,kontrol,signal);
    progress(0.95);
    // Kalite denetimi kurgunun zaman sınırına bağlı değildir (ses yazıya dökülürken kurgu süresi dolabilir); kendi sınırları var.
    const kalite=options.kalite===false?undefined:await kaliteDenetle({video:output,videoDosyasi:r.cikti_dosyasi,plan,
      parcalar:r.parcalar,olaylar:events,kelimeler:r.altyazi.kelimeler,temp});
    Object.assign(checked.result,{dosya:r.cikti_dosyasi,...(muzik&&{fon_muzigi:muzik.ad}),
      ...(karisim.duzey!==null&&{ses_seviyesi:karisim.duzey})});
    // Kalıcı kanıt yazılmaz. Yalnız açık test çağrısı sınırlı plan/metaveriyi bellekte alır.
    const diagnostic=options.tani?{plan,events:events.map((e,i)=>({...e,...measured[i]})),graph,
      ffprobe:checked.raw,faststart:checked.boxes}:undefined;
    return {output,kontrol,kalite,result:checked.result,diagnostic,files,temp,cleanup:async()=>{
      clearTimeout(timer);await files.kapat();await rm(temp,{recursive:true,force:true});
    },started};
  }catch(e:any){
    clearTimeout(timer);await files.kapat();await rm(temp,{recursive:true,force:true});
    throw e;
  }
}
