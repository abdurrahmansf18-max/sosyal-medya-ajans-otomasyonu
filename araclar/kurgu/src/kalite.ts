/**
 * Bitmiş videonun otomatik kalite denetimi (sozlesme/README.md → "Kalite denetimi").
 *
 * Kurgu bitince videoya bakılır; bulgular `kalite-raporu.json`'a yazılır. Kurgu işi bulgu yüzünden
 * hata vermez: kararı şef verir, kontrolden geçmeyen video onay listesine giremez (çalıştırıcı denetler).
 * - Görüntü: kenarda beyaz şerit, boş (bembeyaz/simsiyah) kare, sahne içinde ani sıçrama (kesinti, başa sarma).
 * - Ses: son videonun sesi yerel konuşma tanıma servisiyle (yaziya-dok) yazıya dökülür ve anlatım metniyle
 *   karşılaştırılır; anlaşılmayan kısım bulunur.
 * - Şef için her sahneden üç büyük kare (`kontrol/sahne-<n>.jpg`).
 * Claude kullanılmaz, ekran kartı kullanılmaz.
 */
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {join} from 'node:path';
import type {Kelime,Parca} from './core.js';
import type {MetinOlayi} from './timeline.js';

export type BulguTuru='beyaz_serit'|'bos_kare'|'ani_sicrama'|'anlasilmayan_ses'|'net_olmayan_ses'|'dusuk_anlasilirlik'|
  'ses_denetlenemedi'|'goruntu_denetlenemedi';
export interface Bulgu {
  tur:BulguTuru;seviye:'hata'|'uyari';sahne_no?:number;baslangic?:number;bitis?:number;mesaj:string;
}
export interface SesDenetimi {denetlendi:boolean;neden?:string;dogruluk?:number;duyulan?:string;}
export interface KaliteRaporu {
  surum:1;video_dosyasi:string;video_ozeti:string;zaman:string;sonuc:'gecti'|'kaldi';
  goruntu:{denetlendi:boolean;incelenen_kare:number};ses:SesDenetimi;
  bulgular:Bulgu[];kontrol_kareleri:string[];
}
interface PlanParcasi {baslangic_kare:number;kare:number;gecis_kare:number;}
interface Plan {toplam_kare:number;parcalar:PlanParcasi[];}

const FPS=30;
// Küçük gri kareler (ani sıçrama, boş kare) ve sahne başına üç büyük renkli kare (şerit, şefin kareleri).
const KG=90,KY=160,BG=360,BY=640;
// Altyazı bandı (1080×1920'de yaklaşık y=1480–1820) sıçrama ve boşluk ölçümüne girmez: kelimeler değiştikçe değişir.
const ALTYAZI_UST=Math.floor(1480/1920*KY),ALTYAZI_ALT=Math.ceil(1820/1920*KY);

/** İkili çıktılı alt süreç: stdout ya parça parça `veri`ye verilir ya da toplanır (en çok 64 MiB). */
function ikili(bin:string,args:string[],o:{timeout:number;signal?:AbortSignal;input?:Buffer;veri?:(b:Buffer)=>void}):Promise<Buffer>{
  return new Promise((resolve,reject)=>{
    const child=spawn(bin,args,{detached:true,stdio:['pipe','pipe','pipe'],env:{PATH:process.env.PATH,HOME:'/tmp',LANG:'C.UTF-8'}});
    const parcalar:Buffer[]=[];let boyut=0,bitti=false,hata:Error|undefined;
    const kill=()=>{try{process.kill(-child.pid!,'SIGKILL');}catch{}};
    const kes=()=>{hata=new Error('Kalite denetimi zaman sınırını aştı.');kill();};
    const timer=setTimeout(kes,o.timeout);
    o.signal?.addEventListener('abort',kes,{once:true});
    const son=(e?:Error)=>{
      if(bitti)return;bitti=true;clearTimeout(timer);o.signal?.removeEventListener('abort',kes);
      e?reject(e):resolve(Buffer.concat(parcalar));
    };
    child.on('error',()=>son(new Error('Medya aracı başlatılamadı.')));
    child.on('close',kod=>son(hata??(kod===0?undefined:new Error('Medya aracı başarısız oldu.'))));
    child.stdout.on('data',(b:Buffer)=>{
      if(o.veri){try{o.veri(b);}catch(e){hata=e as Error;kill();}return;}
      boyut+=b.length;if(boyut>67108864){hata=new Error('Medya çıktısı sınırı aştı.');kill();return;}
      parcalar.push(b);
    });
    child.stderr.on('data',()=>{});
    child.stdin.on('error',()=>{});
    child.stdin.end(o.input);
    if(o.signal?.aborted)kes();
  });
}

const ffmpeg=()=>process.env.FFMPEG_BIN??'ffmpeg';
const sn=(kare:number)=>Math.round(kare/FPS*10)/10;
const tr=(n:number)=>n.toFixed(1).replace('.',',');

/** Kare hangi sahnede (geçişte yeni sahne sayılır). */
function sahneBul(plan:Plan,parcalar:Parca[],kare:number):number{
  let i=0;
  while(i+1<plan.parcalar.length&&plan.parcalar[i+1].baslangic_kare<=kare)i++;
  return parcalar[i].sahne_no;
}

/** Sıçrama ölçümünde atlanan kareler: sahne geçişleri ve ekran yazılarının belirip söndüğü anlar. */
function atlanacaklar(plan:Plan,olaylar:MetinOlayi[]):Set<number>{
  const s=new Set<number>([0]);
  const ekle=(a:number,b:number)=>{for(let k=Math.max(0,a);k<=b;k++)s.add(k);};
  plan.parcalar.forEach((p,i)=>{if(i>0)ekle(p.baslangic_kare-2,p.baslangic_kare+plan.parcalar[i-1].gecis_kare+2);});
  for(const e of olaylar)if(e.tur==='ekran'){ekle(e.ilk-2,e.ilk+8);ekle(e.son-6,e.son+2);}
  return s;
}

export interface GoruntuOlcumu {fark:number[];beyaz:boolean[];siyah:boolean[];kareler:Buffer[];}
/** Bellekte tutulan küçük gri karelerin üst sınırı (2,5 dakika); daha uzun videoda başa sarma araması yapılmaz. */
const AZAMI_KARE=4500;

/** İki küçük gri karenin altyazı bandı dışındaki ortalama farkı. */
export function kareFarki(a:Buffer,b:Buffer):number{
  let t=0,n=0;
  for(let y=0;y<KY;y++){
    if(y>=ALTYAZI_UST&&y<ALTYAZI_ALT)continue;
    for(let x=0,i=y*KG;x<KG;x++,i++){t+=Math.abs(a[i]-b[i]);n++;}
  }
  return t/n;
}

/** Bütün kareler küçük ve gri: ardışık iki kare arasındaki ortalama fark ve boş kare işaretleri. */
async function griOlcum(video:string,signal?:AbortSignal):Promise<GoruntuOlcumu>{
  const boy=KG*KY,fark:number[]=[],beyaz:boolean[]=[],siyah:boolean[]=[],kareler:Buffer[]=[];
  let onceki:Buffer|undefined,artik=Buffer.alloc(0);
  const kare=(k:Buffer)=>{
    const hist=new Uint32Array(256);let toplam=0,n=0;
    for(let y=0;y<KY;y++){
      if(y>=ALTYAZI_UST&&y<ALTYAZI_ALT)continue;
      for(let x=0;x<KG;x++){
        const i=y*KG+x,v=k[i];hist[v]++;n++;
        if(onceki)toplam+=Math.abs(v-onceki[i]);
      }
    }
    fark.push(onceki?toplam/n:0);
    let say=0,orta=0;
    for(;orta<256;orta++){say+=hist[orta];if(say*2>=n)break;}
    const yakin=(r:number)=>{let c=0;for(let v=Math.max(0,orta-r);v<=Math.min(255,orta+r);v++)c+=hist[v];return c/n;};
    beyaz.push(orta>=235&&yakin(4)>=0.97);
    siyah.push(orta<=16&&yakin(4)>=0.995);
    onceki=Buffer.from(k);
    if(kareler.length<AZAMI_KARE)kareler.push(onceki);
  };
  await ikili(ffmpeg(),['-v','error','-nostdin','-i',video,'-map','0:v:0','-vf',`scale=${KG}:${KY}:flags=area,format=gray`,
    '-f','rawvideo','-'],{timeout:120000,signal,veri:b=>{
      artik=artik.length?Buffer.concat([artik,b]):b;
      while(artik.length>=boy){kare(artik.subarray(0,boy));artik=artik.subarray(boy);}
    }});
  return {fark,beyaz,siyah,kareler:fark.length<=AZAMI_KARE?kareler:[]};
}

/**
 * Ani sıçrama. İki tür:
 * - Kesinti: bir karede hem komşularından hem çevresindeki hareketten çok büyük fark.
 * - Başa sarma: fark daha küçük olsa da ani, ve sıçramadan sonraki kare sahnenin daha önceki bir karesine
 *   çok benziyor (animasyon veya klip baştan başlamış). Ani beliren yeni bir nesne bu koşulu sağlamaz.
 * `sahneBasi(i)`: i. karenin sahnesinin ilk karesi.
 */
export function sicramalar(fark:number[],atla:Set<number>,kareler:Buffer[]=[],sahneBasi:(i:number)=>number=()=>0):number[]{
  const sonuc:number[]=[];
  for(let i=1;i<fark.length;i++){
    if(atla.has(i))continue;
    const d=fark[i];
    if(d<4)continue;
    const komsu=Math.max(fark[i-1]??0,fark[i+1]??0);
    const cevre=[...fark.slice(Math.max(1,i-15),i),...fark.slice(i+1,i+16)].sort((a,b)=>a-b);
    const ortanca=cevre.length?cevre[Math.floor(cevre.length/2)]:0;
    if(d<4*Math.max(komsu,0.5)||d<8*Math.max(ortanca,0.5))continue;
    if(d>=14){sonuc.push(i);continue;}
    if(!kareler[i])continue;
    for(let j=sahneBasi(i);j<=i-10;j++){
      if(kareler[j]&&kareFarki(kareler[i],kareler[j])<=0.35*d){sonuc.push(i);break;}
    }
  }
  return sonuc;
}

/** En az `enAz` ardışık işaretli karenin aralıkları [ilk, son]. */
function araliklar(isaret:boolean[],enAz:number):[number,number][]{
  const s:[number,number][]=[];let bas=-1;
  for(let i=0;i<=isaret.length;i++){
    if(i<isaret.length&&isaret[i]){if(bas<0)bas=i;continue;}
    if(bas>=0&&i-bas>=enAz)s.push([bas,i-1]);
    bas=-1;
  }
  return s;
}

export interface Serit {kenar:'ust'|'alt'|'sol'|'sag';oran:number;}
const KENAR_ADI:Record<Serit['kenar'],string>={ust:'üst',alt:'alt',sol:'sol',sag:'sağ'};

/**
 * Kenarda düz beyaz şerit (görsel modelinin bıraktığı boşluk): kenardan içeri saf beyaz piksellerin uzunluğu
 * satırların çoğunda aynıysa ve boyutun en az %2,5'i kadarsa şerittir. Beyaz fonlu fotoğrafta beyazın sınırı
 * nesneye göre değiştiği için şerit sayılmaz; yazıların kestiği satırlar oranı bozmaz.
 */
export function beyazSeritler(rgb:Buffer,g:number,y:number):Serit[]{
  const beyazMi=(x:number,yy:number)=>{const i=(yy*g+x)*3;return rgb[i]>=246&&rgb[i+1]>=246&&rgb[i+2]>=246;};
  const sonuc:Serit[]=[];
  const olc=(kenar:Serit['kenar'])=>{
    const yatay=kenar==='ust'||kenar==='alt',cizgi=yatay?g:y,derin=yatay?y:g;
    const uzunluk:number[]=[];
    for(let c=0;c<cizgi;c++){
      let r=0;
      while(r<derin){
        const px=yatay?c:(kenar==='sol'?r:g-1-r),py=yatay?(kenar==='ust'?r:y-1-r):c;
        if(!beyazMi(px,py))break;r++;
      }
      uzunluk.push(r);
    }
    const sirali=[...uzunluk].sort((a,b)=>a-b),ortanca=sirali[Math.floor(cizgi/2)];
    const esik=Math.ceil(derin*0.025),pay=Math.max(2,Math.round(derin*0.005));
    const ayni=uzunluk.filter(r=>Math.abs(r-ortanca)<=pay).length/cizgi;
    if(ortanca>=esik&&ayni>=0.6)sonuc.push({kenar,oran:ortanca/derin});
  };
  for(const k of ['ust','alt','sol','sag'] as const)olc(k);
  return sonuc;
}

/** Her sahneden üç kare: geçiş bittikten hemen sonra, ortası, sonu. Sıralı ve tekrarsız. */
export function sahneKareleri(plan:Plan):number[][]{
  return plan.parcalar.map((p,i)=>{
    const bas=p.baslangic_kare+(i>0?plan.parcalar[i-1].gecis_kare:0);
    const son=(i+1<plan.parcalar.length?plan.parcalar[i+1].baslangic_kare:plan.toplam_kare)-1;
    const a=Math.min(son,bas+3),b=Math.max(a,son-3);
    return [...new Set([a,Math.round((a+b)/2),b])];
  });
}

async function buyukKareler(video:string,kareler:number[],signal?:AbortSignal):Promise<Buffer[]>{
  const sec=kareler.map(k=>'eq(n,'+k+')').join('+');
  const ham=await ikili(ffmpeg(),['-v','error','-nostdin','-i',video,'-map','0:v:0',
    '-vf',`select='${sec}',scale=${BG}:${BY}:flags=area,format=rgb24`,'-fps_mode','passthrough','-f','rawvideo','-'],
    {timeout:120000,signal});
  const boy=BG*BY*3,sonuc:Buffer[]=[];
  for(let i=0;i+boy<=ham.length;i+=boy)sonuc.push(ham.subarray(i,i+boy));
  if(sonuc.length!==kareler.length)throw new Error('Kontrol kareleri okunamadı.');
  return sonuc;
}

/** Bir sahnenin kareleri yan yana tek JPEG (şef Read ile bakar). */
async function sahneGorseli(kareler:Buffer[],hedef:string,signal?:AbortSignal){
  await ikili(ffmpeg(),['-v','error','-nostdin','-f','rawvideo','-pix_fmt','rgb24','-s',`${BG}x${BY}`,'-framerate','1','-i','-',
    '-vf',`tile=${kareler.length}x1:padding=8:color=0x111827`,'-frames:v','1','-q:v','3','-y',hedef],{timeout:30000,signal,input:Buffer.concat(kareler)});
}

// ---------------- ses ----------------

const BIRLER=['','bir','iki','üç','dört','beş','altı','yedi','sekiz','dokuz'];
const ONLAR=['','on','yirmi','otuz','kırk','elli','altmış','yetmiş','seksen','doksan'];
/** Tam sayıyı Türkçe okunuşuna çevirir (Whisper sayıyı rakamla da yazıyla da yazabilir). */
export function sayiOkunusu(n:number):string{
  if(n===0)return 'sıfır';
  const ucluk=(m:number)=>{
    const y=Math.floor(m/100),o=Math.floor(m/10)%10,b=m%10;
    return [y?(y===1?'yüz':BIRLER[y]+' yüz'):'',ONLAR[o],BIRLER[b]].filter(Boolean).join(' ');
  };
  const adlar=['','bin','milyon','milyar','trilyon'],parca:string[]=[];
  for(let i=0;n>0&&i<adlar.length;i++,n=Math.floor(n/1000)){
    const m=n%1000;if(!m)continue;
    parca.unshift(i===1&&m===1?'bin':[ucluk(m),adlar[i]].filter(Boolean).join(' '));
  }
  return parca.join(' ');
}

/** Karşılaştırma için sözcükler: Türkçe küçük harf, sayılar okunuşuyla, noktalama ve şapka yok. */
export function sozcukler(metin:string):string[]{
  let s=metin.replace(/I/g,'ı').replace(/İ/g,'i').toLocaleLowerCase('tr-TR')
    .replace(/[âà]/g,'a').replace(/[îì]/g,'i').replace(/[ûù]/g,'u')
    .replace(/(\d)\.(?=\d{3}\b)/g,'$1')
    .replace(/%\s*(\d)/g,' yüzde $1')
    .replace(/(\d+),(\d+)/g,'$1 virgül $2')
    .replace(/\d+/g,m=>' '+(m.length>15?m.split('').map(c=>sayiOkunusu(+c)).join(' '):sayiOkunusu(Number(m)))+' ');
  s=s.replace(/['’`]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ');
  return s.split(' ').filter(Boolean);
}

function benzerlik(a:string,b:string):number{
  if(a===b)return 1;
  const m=a.length,n=b.length;if(!m||!n)return 0;
  let onceki=Array.from({length:n+1},(_,j)=>j);
  for(let i=1;i<=m;i++){
    const simdi=[i];
    for(let j=1;j<=n;j++)simdi[j]=Math.min(onceki[j]+1,simdi[j-1]+1,onceki[j-1]+(a[i-1]===b[j-1]?0:1));
    onceki=simdi;
  }
  return 1-onceki[n]/Math.max(m,n);
}

/**
 * Anlatımın sözcüklerini duyulanla hizalar. Her sözcük için: 2 aynen duyuldu, 1 yazımı farklı duyuldu (benzerlik
 * ≥ 0,75 ya da en çok bir harf farkla bölünmüş/birleşmiş), 0 duyulmadı; ve hizalandığı duyulan sözcüklerin sırası.
 */
export function hizalaAyrinti(ref:string[],hyp:string[]):{kalite:(0|1|2)[];karsilik:number[][]}{
  const m=ref.length,n=hyp.length,INF=1e9;
  const D=Array.from({length:m+1},()=>new Float64Array(n+1).fill(INF));
  const G=Array.from({length:m+1},()=>new Int8Array(n+1));
  D[0][0]=0;
  const esit=(a:string,b:string)=>benzerlik(a,b)>=(Math.max(a.length,b.length)<=3?1:0.75);
  // Bölünen veya birleşen sözcükte en çok bir harf farkı: kısa bir sözcük uzun bir sözcüğe yutulmasın.
  const bitisik=(a:string,b:string)=>Math.round((1-benzerlik(a,b))*Math.max(a.length,b.length))<=1;
  for(let i=0;i<=m;i++)for(let j=0;j<=n;j++){
    const d=D[i][j];if(d>=INF)continue;
    const dene=(ii:number,jj:number,c:number,g:number)=>{if(ii<=m&&jj<=n&&d+c<D[ii][jj]){D[ii][jj]=d+c;G[ii][jj]=g;}};
    if(i<m&&j<n)dene(i+1,j+1,esit(ref[i],hyp[j])?0:1,1);
    if(i<m)dene(i+1,j,1,2);
    if(j<n)dene(i,j+1,1,3);
    if(i<m&&j+1<n&&bitisik(ref[i],hyp[j]+hyp[j+1]))dene(i+1,j+2,0,4);
    if(i+1<m&&j<n&&bitisik(ref[i]+ref[i+1],hyp[j]))dene(i+2,j+1,0,5);
  }
  const kalite=new Array<0|1|2>(m).fill(0),karsilik=Array.from({length:m},()=>[] as number[]);
  let i=m,j=n;
  while(i>0||j>0){
    const g=G[i][j];
    if(g===1){kalite[i-1]=ref[i-1]===hyp[j-1]?2:esit(ref[i-1],hyp[j-1])?1:0;karsilik[i-1]=[j-1];i--;j--;}
    else if(g===2)i--;
    else if(g===3)j--;
    else if(g===4){kalite[i-1]=ref[i-1]===hyp[j-2]+hyp[j-1]?2:1;karsilik[i-1]=[j-2,j-1];i--;j-=2;}
    else if(g===5){kalite[i-1]=kalite[i-2]=ref[i-2]+ref[i-1]===hyp[j-1]?2:1;karsilik[i-1]=karsilik[i-2]=[j-1];i-=2;j--;}
    else break;
  }
  return {kalite,karsilik};
}

/** Her sözcük duyuldu mu (yazımı farklı da olsa). */
export const hizala=(ref:string[],hyp:string[]):boolean[]=>hizalaAyrinti(ref,hyp).kalite.map(k=>k>0);

export interface SesKarsilastirmasi {
  dogruluk:number;
  /** Anlaşılmayan bölgeler (altyazı sözcüklerinin sırası). */
  bolgeler:{ilk:number;son:number}[];
  /** Duyulan ama çoğu sözcüğü bozuk yazılan bölgeler ve orada duyulan. */
  netsiz:{ilk:number;son:number;duyulan:string}[];
  duyulan:boolean[];
}

/** İşaretli sözcükleri bölgelere toplar: aralarında en çok iki sözcük olanlar aynı bölgedir. */
function bolgele(isaret:boolean[]):{ilk:number;son:number}[]{
  const bolgeler:{ilk:number;son:number}[]=[];
  isaret.forEach((x,i)=>{
    if(!x)return;
    const son=bolgeler.at(-1);
    if(son&&i-son.son<=2)son.son=i;else bolgeler.push({ilk:i,son:i});
  });
  return bolgeler;
}

/** Art arda P sözcüklük her pencerede en az max(3, P−1) sözcük koşulu sağlıyorsa o sözcükleri işaretler. */
function kumeler(kosul:boolean[]):boolean[]{
  const n=kosul.length,P=Math.min(5,n),isaret=new Array<boolean>(n).fill(false);
  for(let a=0;P>=3&&a+P<=n;a++){
    if(kosul.slice(a,a+P).filter(Boolean).length>=Math.max(3,P-1))for(let k=a;k<a+P;k++)if(kosul[k])isaret[k]=true;
  }
  return isaret;
}

/**
 * Anlatımın (altyazı sözcükleri) her sözcüğü duyuldu mu.
 * - Anlaşılmayan bölge: art arda 5 sözcükten en az 4'ü hiç duyulmadı.
 * - Net olmayan bölge: art arda 5 sözcükten en az 4'ü aynen duyulmadı (bozuk yazıldı veya hiç duyulmadı). Net
 *   okunan Türkçe cümle yazıya aynen dökülür; bozuk okunan cümle ("Her katta kalınlık" → "herkata kılınlık")
 *   yaklaşık eşleştiği için duyulmuş sayılır ama burada yakalanır.
 * Tek tük yanlış yazılan özel ad ikisini de oluşturmaz.
 */
export function sesKarsilastir(kelimeler:string[],duyulan:string):SesKarsilastirmasi{
  const ref:string[]=[],sahip:number[]=[];
  kelimeler.forEach((k,i)=>{for(const s of sozcukler(k)){ref.push(s);sahip.push(i);}});
  const hyp=sozcukler(duyulan);
  const {kalite,karsilik}=hizalaAyrinti(ref,hyp);
  const parcalari=(i:number)=>kalite.filter((_,j)=>sahip[j]===i);
  const kelimeDuyuldu=kelimeler.map((_,i)=>{
    const p=parcalari(i);return !p.length||p.filter(k=>k>0).length*2>=p.length;
  });
  const kelimeAynen=kelimeler.map((_,i)=>parcalari(i).every(k=>k===2));
  const bolgeler=bolgele(kumeler(kelimeDuyuldu.map(d=>!d)));
  // Anlaşılmayan bölgenin içi ve iki yanı ayrıca "net değil" diye yazılmaz.
  const kapsanan=(i:number)=>bolgeler.some(b=>i>=b.ilk-2&&i<=b.son+2);
  const netsiz=bolgele(kumeler(kelimeAynen.map(a=>!a)).map((x,i)=>x&&!kapsanan(i))).map(b=>{
    const js=ref.flatMap((_,j)=>sahip[j]>=b.ilk&&sahip[j]<=b.son?karsilik[j]:[]);
    return {...b,duyulan:js.length?hyp.slice(Math.min(...js),Math.max(...js)+1).join(' '):''};
  });
  return {dogruluk:kelimeler.length?kelimeDuyuldu.filter(Boolean).length/kelimeler.length:1,bolgeler,netsiz,duyulan:kelimeDuyuldu};
}

/** Raporun mesaj sınırı (600 karakter) aşılmasın. */
const kisalt=(s:string,n=250)=>s.length>n?s.slice(0,n-1).trimEnd()+'…':s;

async function sesDenetle(video:string,kelimeler:Kelime[],plan:Plan,parcalar:Parca[],signal?:AbortSignal)
  :Promise<{ses:SesDenetimi;bulgular:Bulgu[]}>{
  const adres=(process.env.YAZIYA_DOK_ADRESI??'http://yaziya-dok:8000').replace(/\/$/,'');
  const atla=(neden:string,uyari=true)=>({ses:{denetlendi:false,neden},
    bulgular:uyari?[{tur:'ses_denetlenemedi' as const,seviye:'uyari' as const,mesaj:'Ses kontrol edilemedi: '+neden}]:[]});
  if(adres==='kapali')return atla('ses kontrolü kapalı.');
  if(!kelimeler.length)return atla('videoda anlatım yok.',false);
  if(plan.toplam_kare/FPS>120)return atla('video 120 saniyeden uzun.');
  let mod:string|undefined;
  try {
    const r=await fetch(adres+'/saglik',{signal:AbortSignal.timeout(5000)});
    mod=r.ok?(await r.json() as any).mod:undefined;
    if(!r.ok)return atla('konuşma tanıma servisi hazır değil.');
  }catch{return atla('konuşma tanıma servisine ulaşılamadı.');}
  if(mod==='sahte')return atla('konuşma tanıma servisi sahte modda.',false);
  const wav=await ikili(ffmpeg(),['-v','error','-nostdin','-i',video,'-map','0:a:0','-vn','-ac','1','-ar','16000',
    '-c:a','pcm_s16le','-f','wav','-'],{timeout:60000,signal});
  let metin:string;
  try {
    const form=new FormData();
    form.append('ses',new Blob([new Uint8Array(wav)],{type:'audio/wav'}),'ses.wav');
    form.append('asama','kesin');
    const zaman=AbortSignal.timeout(Number(process.env.KALITE_SES_ZAMAN_ASIMI_MS)||300000);
    const r=await fetch(adres+'/cozumle',{method:'POST',body:form,signal:signal?AbortSignal.any([signal,zaman]):zaman});
    const j:any=await r.json().catch(()=>({}));
    if(!r.ok)return atla(j.kod==='MODEL_HAZIR_DEGIL'?'konuşma tanıma modeli henüz inmedi.':'konuşma tanıma başarısız oldu ('+(j.kod??r.status)+').');
    metin=String(j.metin??'');
  }catch{return atla('konuşma tanıma zaman sınırını aştı veya yanıt vermedi.');}
  const k=sesKarsilastir(kelimeler.map(w=>w.kelime),metin);
  const bulgular:Bulgu[]=[];
  for(const b of k.bolgeler){
    const bas=kelimeler[b.ilk].baslangic,bit=kelimeler[b.son].bitis;
    const parca=kelimeler.slice(b.ilk,b.son+1).map(w=>w.kelime).join(' ');
    bulgular.push({tur:'anlasilmayan_ses',seviye:'hata',sahne_no:sahneBul(plan,parcalar,Math.floor(bas*FPS)),
      baslangic:Math.round(bas*10)/10,bitis:Math.round(bit*10)/10,
      mesaj:`${tr(bas)}–${tr(bit)} sn arası anlaşılmıyor: “${kisalt(parca,500)}” duyulmadı.`});
  }
  for(const b of k.netsiz){
    const bas=kelimeler[b.ilk].baslangic,bit=kelimeler[b.son].bitis;
    const parca=kelimeler.slice(b.ilk,b.son+1).map(w=>w.kelime).join(' ');
    bulgular.push({tur:'net_olmayan_ses',seviye:'uyari',sahne_no:sahneBul(plan,parcalar,Math.floor(bas*FPS)),
      baslangic:Math.round(bas*10)/10,bitis:Math.round(bit*10)/10,
      mesaj:`${tr(bas)}–${tr(bit)} sn arası net değil: “${kisalt(parca)}” şöyle duyuldu: “${kisalt(b.duyulan)||'…'}”.`});
  }
  if(!k.bolgeler.length&&k.dogruluk<0.85)bulgular.push({tur:'dusuk_anlasilirlik',seviye:k.dogruluk<0.7?'hata':'uyari',
    mesaj:`Anlaşılan sözcük oranı %${Math.round(k.dogruluk*100)}; sözcükler yer yer net duyulmuyor.`});
  return {ses:{denetlendi:true,dogruluk:Math.round(k.dogruluk*1000)/1000,duyulan:metin.slice(0,2000)},bulgular};
}

async function ozet(dosya:string){
  const h=createHash('sha256');
  for await(const p of createReadStream(dosya))h.update(p);
  return h.digest('hex');
}

/**
 * Videoyu denetler; şefin sahne karelerini `temp` içine `kontrol-sahne-<n>.jpg` olarak yazar.
 * Denetimin kendisi çökerse görüntü bulgusu `goruntu_denetlenemedi` (hata) olur: denetlenemeyen video onaya gitmez.
 */
export async function kaliteDenetle(o:{
  video:string;videoDosyasi:string;plan:Plan;parcalar:Parca[];olaylar:MetinOlayi[];kelimeler:Kelime[];temp:string;signal?:AbortSignal;
}):Promise<{rapor:KaliteRaporu;sahneGorselleri:{dosya:string;ad:string}[]}>{
  const {video,plan,parcalar,signal}=o,bulgular:Bulgu[]=[],sahneGorselleri:{dosya:string;ad:string}[]=[];
  let incelenen=0,goruntuTamam=false;
  try {
    const olcum=await griOlcum(video,signal);
    incelenen=olcum.fark.length;
    for(const [ilk,son] of araliklar(olcum.beyaz,15))bulgular.push({tur:'bos_kare',seviye:'hata',sahne_no:sahneBul(plan,parcalar,ilk),
      baslangic:sn(ilk),bitis:sn(son+1),mesaj:`${tr(sn(ilk))}–${tr(sn(son+1))} sn arası görüntü bembeyaz.`});
    for(const [ilk,son] of araliklar(olcum.siyah,30))bulgular.push({tur:'bos_kare',seviye:'hata',sahne_no:sahneBul(plan,parcalar,ilk),
      baslangic:sn(ilk),bitis:sn(son+1),mesaj:`${tr(sn(ilk))}–${tr(sn(son+1))} sn arası görüntü simsiyah, sahnede bir şey görünmüyor.`});
    const sahneSicramasi=new Map<number,number[]>();
    const sahneBasi=(k:number)=>{let b=0;for(const p of plan.parcalar)if(p.baslangic_kare<=k)b=p.baslangic_kare;return b;};
    for(const k of sicramalar(olcum.fark,atlanacaklar(plan,o.olaylar),olcum.kareler,sahneBasi)){
      const s=sahneBul(plan,parcalar,k);sahneSicramasi.set(s,[...(sahneSicramasi.get(s)??[]),k]);
    }
    for(const [s,kareler] of sahneSicramasi)bulgular.push({tur:'ani_sicrama',seviye:'hata',sahne_no:s,
      baslangic:sn(kareler[0]),bitis:sn(kareler.at(-1)!+1),
      mesaj:`${s}. sahnede ${kareler.slice(0,3).map(k=>tr(sn(k))).join(', ')} sn'de görüntü aniden sıçrıyor (kesinti veya başa sarma).`});
    const gruplar=sahneKareleri(plan),hepsi=gruplar.flat();
    const buyuk=await buyukKareler(video,hepsi,signal);
    let i=0;
    for(const [p,grup] of gruplar.entries()){
      const kareler=buyuk.slice(i,i+grup.length);i+=grup.length;
      const seritler=new Map<string,number>();
      for(const k of kareler)for(const s of beyazSeritler(k,BG,BY))seritler.set(s.kenar,Math.max(seritler.get(s.kenar)??0,s.oran));
      if(seritler.size){
        const yer=[...seritler].map(([k,oran])=>`${KENAR_ADI[k as Serit['kenar']]} kenarda %${Math.max(1,Math.round(oran*100))}`).join(', ');
        bulgular.push({tur:'beyaz_serit',seviye:'hata',sahne_no:parcalar[p].sahne_no,baslangic:sn(grup[0]),bitis:sn(grup.at(-1)!+1),
          mesaj:`${parcalar[p].sahne_no}. sahnede görüntünün kenarında beyaz şerit var (${yer}).`});
      }
      if(p<12){
        const ad=`kontrol-sahne-${parcalar[p].sahne_no}.jpg`,dosya=join(o.temp,ad);
        await sahneGorseli(kareler,dosya,signal);
        sahneGorselleri.push({dosya,ad});
      }
    }
    goruntuTamam=true;
  }catch(e){
    if(signal?.aborted)throw e;
    bulgular.push({tur:'goruntu_denetlenemedi',seviye:'hata',mesaj:'Görüntü kontrol edilemedi: '+(e as Error).message});
  }
  const s=await sesDenetle(video,o.kelimeler,plan,parcalar,signal).catch((e:Error)=>{
    if(signal?.aborted)throw e;
    return {ses:{denetlendi:false,neden:e.message},bulgular:[{tur:'ses_denetlenemedi' as const,seviye:'uyari' as const,mesaj:'Ses kontrol edilemedi: '+e.message}]};
  });
  bulgular.push(...s.bulgular);
  bulgular.sort((a,b)=>(a.baslangic??-1)-(b.baslangic??-1));
  return {sahneGorselleri,rapor:{
    surum:1,video_dosyasi:o.videoDosyasi,video_ozeti:await ozet(video),zaman:new Date().toISOString(),
    sonuc:bulgular.some(b=>b.seviye==='hata')?'kaldi':'gecti',
    goruntu:{denetlendi:goruntuTamam,incelenen_kare:incelenen},ses:s.ses,bulgular,kontrol_kareleri:[],
  }};
}
