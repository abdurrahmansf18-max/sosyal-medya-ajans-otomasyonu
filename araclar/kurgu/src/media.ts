import {extname} from 'node:path';
import {open,stat} from 'node:fs/promises';
import {calistir} from './process.js';
import {AracHatasi} from './core.js';
export function girdiBicimi(path:string,kind:'video'|'gorsel'|'ses'){
  const ext=extname(path).toLowerCase();
  const maps:Record<string,Record<string,string>>={
    video:{'.mp4':'mov','.mov':'mov','.mkv':'matroska','.webm':'matroska'},
    gorsel:{'.png':'png_pipe','.jpg':'jpeg_pipe','.jpeg':'jpeg_pipe','.webp':'webp_pipe'},
    ses:{'.mp3':'mp3','.wav':'wav','.m4a':'mov','.aac':'aac','.ogg':'ogg','.flac':'flac'}
  };
  const format=maps[kind][ext];
  if(!format)throw new AracHatasi('DESTEKLENMEYEN_MEDYA','Dosya uzantısı bu medya türünde desteklenmiyor.');
  return format;
}
export function inputOptions(format:string){
  return ['-protocol_whitelist','file,pipe','-f',format,
    ...(format==='mov'?['-enable_drefs','0','-use_absolute_path','0']:[])];
}
export async function probe(path:string,format?:string,signal?:AbortSignal){
  const options=format?inputOptions(format):['-protocol_whitelist','file,pipe'];
  const {stdout}=await calistir('ffprobe',['-v','error',...options,
    '-show_streams','-show_format','-of','json',path],{timeout:20000,signal,kod:'MEDYA_GECERSIZ'});
  try{return JSON.parse(stdout);}
  catch{throw new AracHatasi('MEDYA_GECERSIZ','Medya metaverisi çözülemedi.');}
}
export function medyaKontrol(raw:any,kind:'video'|'gorsel'|'ses'){
  const stream=raw.streams?.find((s:any)=>s.codec_type===(kind==='ses'?'audio':'video')&&!s.disposition?.attached_pic);
  if(!stream)throw new AracHatasi('MEDYA_TURU','İstenen ses veya görüntü akışı bulunamadı.');
  const duration=Number(stream.duration??raw.format?.duration);
  if(kind==='ses'){
    if(!(duration>0&&duration<=900)||!(Number(stream.sample_rate)>0&&Number(stream.sample_rate)<=192000)||stream.channels>8)
      throw new AracHatasi('MEDYA_SINIRI','Ses süresi/örnekleme/kanal sınırı aşıldı.');
  }else{
    const [sarN,sarD]=String(stream.sample_aspect_ratio??'1:1').split(':').map(Number);
    const sar=sarN>0&&sarD>0?sarN/sarD:1;
    if(sar<0.125||sar>8||stream.width*stream.height*sar>16777216)
      throw new AracHatasi('MEDYA_SINIRI','Piksel oranı veya görüntü alanı sınırı aşıldı.');
    if(!(stream.width>0&&stream.height>0)||stream.width*stream.height>16777216)
      throw new AracHatasi('MEDYA_SINIRI','Görüntü en çok 16 megapiksel olmalı.');
    if(kind==='video'&&!(duration>0))throw new AracHatasi('MEDYA_GECERSIZ','Video süresi okunamadı.');
  }
  return {stream,duration};
}
export async function kutular(path:string){
  const file=await open(path,'r'),size=(await file.stat()).size,result:{tur:string;konum:number;boyut:number}[]=[];
  try{
    let pos=0;
    while(pos+8<=size){
      const b=Buffer.alloc(16);await file.read(b,0,Math.min(16,size-pos),pos);
      let length=b.readUInt32BE(0);
      const type=b.toString('ascii',4,8);
      if(length===1)length=Number(b.readBigUInt64BE(8));
      if(length===0)length=size-pos;
      if(length<8||!Number.isSafeInteger(length)||pos+length>size)
        throw new AracHatasi('VIDEO_GECERSIZ','MP4 kutu uzunluğu geçersiz.');
      result.push({tur:type,konum:pos,boyut:length});pos+=length;
    }
    if(pos!==size)throw new AracHatasi('VIDEO_GECERSIZ','MP4 kapsayıcı uzunluğu geçersiz.');
    return result;
  }finally{await file.close();}
}
/**
 * Şefin bitmiş videoya gözle bakması için tek görüntü: ilk kareden son kareye eşit aralıklı 12 kare,
 * soldan sağa ve yukarıdan aşağı (4×3).
 */
export async function kontrolKareleri(video:string,toplamKare:number,hedef:string,signal?:AbortSignal){
  const kareler=Array.from({length:12},(_,i)=>Math.round(i*(toplamKare-1)/11));
  await calistir(process.env.FFMPEG_BIN??'ffmpeg',['-v','error','-nostdin','-i',video,
    '-vf',"select='"+kareler.map(k=>'eq(n,'+k+')').join('+')+"',scale=270:480,tile=4x3",
    '-fps_mode','passthrough','-frames:v','1','-update','1','-q:v','4','-y',hedef],{timeout:60000,signal});
}
export async function ciktiKontrol(path:string,expectedFrames:number,audioDuration:number,signal?:AbortSignal){
  const raw=await probe(path,undefined,signal);
  const v=raw.streams.find((s:any)=>s.codec_type==='video'),a=raw.streams.find((s:any)=>s.codec_type==='audio');
  const size=(await stat(path)).size,seconds=Number(raw.format.duration);
  if(!v||!a||v.width!==1080||v.height!==1920||v.codec_name!=='h264'||v.pix_fmt!=='yuv420p'||
    v.avg_frame_rate!=='30/1'||v.r_frame_rate!=='30/1'||Number(v.nb_frames)!==expectedFrames||
    a.codec_name!=='aac'||Number(a.sample_rate)>48000||a.channels>2||size>314572800||
    seconds<3||seconds>900||Math.abs(Number(v.duration)-expectedFrames/30)>1/30||
    Math.abs(Number(a.duration)-audioDuration)>0.1)
    throw new AracHatasi('VIDEO_GECERSIZ','Çıktı Instagram, süre, kare veya ses koşullarını sağlamadı.');
  const {stdout}=await calistir('ffprobe',['-v','error','-select_streams','v:0',
    '-show_entries','packet=pts_time','-of','csv=p=0',path],{timeout:20000,signal,kod:'MEDYA_GECERSIZ'});
  const pts=stdout.trim().split('\n').map(Number).sort((x,y)=>x-y);
  if(pts.length!==expectedFrames||pts.some((t,i)=>Math.abs(t-i/30)>0.000002))
    throw new AracHatasi('VIDEO_GECERSIZ','Gerçek kare PTS değerleri sabit 30 FPS değil.');
  const boxes=await kutular(path);
  const moov=boxes.find(b=>b.tur==='moov'),mdat=boxes.find(b=>b.tur==='mdat');
  if(!moov||!mdat||moov.konum>=mdat.konum)throw new AracHatasi('VIDEO_GECERSIZ','MP4 faststart doğrulanamadı.');
  return {raw,boxes,pts,result:{dosya:'',sure:seconds,genislik:1080,yukseklik:1920,
    fps:30,video_kodek:'h264',ses_kodek:'aac',boyut_bayt:size}};
}
