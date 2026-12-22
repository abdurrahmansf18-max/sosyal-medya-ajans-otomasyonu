import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {AracHatasi} from './core.js';
import {calistir} from './process.js';
import {inputOptions} from './media.js';

/** sozlesme/semalar/kurgu-istegi.schema.json → fon_muzigi ile aynı liste. Dosyalar: muzik/<ad>.ogg */
export const MUZIKLER=['merak','enerjik','sakin','teknoloji','ilham','oyunbaz'] as const;
export type Muzik=typeof MUZIKLER[number];
type Seviye='az'|'orta'|'cok';
export interface SesAyari {fon_muzigi:'kapali'|Seviye;ses_efektleri:'acik'|'kapali';}
export const VARSAYILAN_SES_AYARI:SesAyari={fon_muzigi:'orta',ses_efektleri:'acik'};
/** ayarlar.json → kurgu isteğe bağlıdır; yazılmayan alan varsayılanı alır. */
export function sesAyari(ayar:any):SesAyari{return {...VARSAYILAN_SES_AYARI,...ayar?.kurgu};}

const HEDEF_LUFS=-14;      // telefonda dinlenen kısa videolarda yaygın düzey
const TEPE=0.84;           // -1,5 dBFS; AAC kodlaması tepeleri biraz büyütebilir
const MUZIK_LUFS=-20;      // muzik/uret/bestele.py bütün parçaları bu düzeyde yazar
// Konuşma sürerken müziğin anlatımdan kaç LU kısık kalacağı. WCAG 1.4.7 en az 20 dB ister.
const MUZIK_FARKI={az:24,orta:20,cok:16} as const;
const KISMA=6;             // konuşma başlayınca sidechain'in müziği indirdiği yaklaşık miktar (dB)
const EFEKT={gecis:{kazanc:-11,tepe:0.35},yazi:{kazanc:-11,tepe:0}} as const;

export interface Efekt {tur:keyof typeof EFEKT;an:number;}
const dosya=(ad:string)=>fileURLToPath(new URL('../muzik/'+ad+'.ogg',import.meta.url));

/** İstek müzik adı vermezse aynı çalıştırma hep aynı parçayı, farklı çalıştırmalar farklı parçaları alır. */
export function muzikSec(istenen:Muzik|undefined,calistirma:string):Muzik{
  if(istenen)return istenen;
  let h=0;
  for(const c of calistirma)h=(h*31+c.charCodeAt(0))>>>0;
  return MUZIKLER[h%MUZIKLER.length];
}
async function ffmpeg(args:string[],signal:AbortSignal){
  return calistir(process.env.FFMPEG_BIN??'ffmpeg',['-hide_banner','-nostdin','-nostats',...args],
    {timeout:Math.min(1800000,Math.max(1,Number(process.env.FFMPEG_TIMEOUT_MS)||300000)),signal});
}
/** Bütünleşik ses düzeyi (LUFS). Sessiz kayıtta null. */
export async function sesDuzeyi(girdi:string[],signal:AbortSignal):Promise<number|null>{
  const {stderr}=await ffmpeg([...girdi,'-map','0:a:0','-af','aresample=48000,aformat=channel_layouts=stereo,ebur128','-f','null','-'],signal);
  const m=stderr.slice(stderr.lastIndexOf('Summary:')).match(/I:\s+(-?[\d.]+) LUFS/);
  if(!m)throw new AracHatasi('MEDYA_GECERSIZ','Ses düzeyi ölçülemedi.');
  return Number(m[1])<=-69?null:Number(m[1]);
}
/**
 * Anlatım, fon müziği ve efektleri tek WAV'da birleştirir ve düzeyi HEDEF_LUFS'a getirir.
 * Anlatımın zamanı değişmez; altyazı kaymaz. Müzik veya efekt varsa ses videonun sonuna kadar sürer.
 */
export async function sesHazirla(s:{
  anlatim:string;format:string;anlatimSuresi:number;videoSuresi:number;
  muzik?:{ad:Muzik;seviye:Seviye};efektler:Efekt[];temp:string;signal:AbortSignal;
}){
  const anlatimGirdisi=[...inputOptions(s.format),'-i',s.anlatim];
  const ham=await sesDuzeyi(anlatimGirdisi,s.signal);
  const ekli=!!s.muzik||s.efektler.length>0;
  const sure=ekli?s.videoSuresi:s.anlatimSuresi;
  const cikti=join(s.temp,'karisim.wav');
  // Sessiz veya çok kısık kayıt sonsuza kadar yükseltilmez.
  let kazanc=ham===null?0:Math.min(30,Math.max(-30,HEDEF_LUFS-ham));
  let duzey:number|null=null;
  for(let tur=0;tur<3;tur++){
    const girdiler=[...anlatimGirdisi],f:string[]=[],karis=['[anlatim]'];
    let no=1;
    f.push('[0:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume='+kazanc.toFixed(2)+'dB,'+
      'apad=whole_dur='+(sure+0.01).toFixed(6)+','+
      (s.muzik?'asplit=2[anlatim][tetik]':'anull[anlatim]'));
    if(s.muzik){
      girdiler.push('-stream_loop','-1','-i',dosya(s.muzik.ad));
      // 2,5 kHz çevresi konuşmanın anlaşılırlık bölgesidir; müzik orada anlatıma yer açar.
      f.push('['+no+++':a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=end='+(sure+0.01).toFixed(6)+
        ',asetpts=PTS-STARTPTS,equalizer=f=2500:t=q:w=0.9:g=-4,volume='+(HEDEF_LUFS-MUZIK_FARKI[s.muzik.seviye]+KISMA-MUZIK_LUFS)+'dB,'+
        'afade=t=in:d=0.1,afade=t=out:st='+Math.max(0,sure-1).toFixed(6)+':d=1[muzik]');
      f.push('[muzik][tetik]sidechaincompress=threshold=0.03:ratio=3:attack=60:release=400:detection=rms[kisik]');
      karis.push('[kisik]');
    }
    for(const [tur,ayar] of Object.entries(EFEKT)){
      const anlar=s.efektler.filter(e=>e.tur===tur).map(e=>Math.round(Math.max(0,e.an-ayar.tepe)*1000));
      if(!anlar.length)continue;
      girdiler.push('-i',dosya('efekt-'+tur));
      f.push('['+no+++':a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume='+ayar.kazanc+'dB,asplit='+anlar.length+
        anlar.map((_,i)=>'['+tur+i+']').join(''));
      anlar.forEach((ms,i)=>{f.push('['+tur+i+']adelay=delays='+ms+':all=1['+tur+'g'+i+']');karis.push('['+tur+'g'+i+']');});
    }
    f.push(karis.join('')+'amix=inputs='+karis.length+':duration=first:normalize=0,'+
      // Sınırlayıcı 4 kat örnekleme hızında çalışır; örnekler arasındaki tepeleri de yakalar.
      // Sesi "attack" kadar (2 ms) geciktirir; aynı miktar baştan atılır, altyazı kaymaz.
      'aresample=192000,alimiter=limit='+TEPE+':attack=2:release=60:level=false,aresample=48000,'+
      'atrim=start=0.002:end='+(sure+0.002).toFixed(6)+',asetpts=PTS-STARTPTS[cikti]');
    await ffmpeg(['-v','error',...girdiler,'-filter_complex',f.join(';'),'-map','[cikti]','-c:a','pcm_s16le','-ar','48000','-y',cikti],s.signal);
    duzey=await sesDuzeyi(['-i',cikti],s.signal);
    if(duzey===null||ham===null)break;
    const fark=HEDEF_LUFS-duzey;
    if(Math.abs(fark)<=0.5||kazanc+fark>30)break;
    kazanc+=fark; // sınırlayıcının ve müziğin yaptığı küçük kayma giderilir
  }
  return {dosya:cikti,sure,duzey};
}
