import {beforeAll,afterAll,test,expect} from 'vitest';
import {mkdtemp,rm,readFile,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {MUZIKLER,muzikSec,sesAyari,sesDuzeyi,sesHazirla,type Efekt} from '../dist/ses.js';

const exec=promisify(execFile),signal=new AbortController().signal;
const ANLATIM='sozlesme/ornekler/calistirma/2026-12-04-1/ses/anlatim.mp3',SURE=16.32;
let temp:string;
const ff=(...a:string[])=>exec('ffmpeg',['-hide_banner','-nostdin','-nostats','-y',...a]);
beforeAll(async()=>{temp=await mkdtemp(join(tmpdir(),'ses-'));});
afterAll(async()=>{await rm(temp,{recursive:true,force:true});});
async function hazirla(ek:Partial<Parameters<typeof sesHazirla>[0]>={}){
  const klasor=await mkdtemp(join(temp,'is-'));
  return sesHazirla({anlatim:ANLATIM,format:'mp3',anlatimSuresi:SURE,videoSuresi:17.5,efektler:[],temp:klasor,signal,...ek});
}
async function sessiz(sure:number){
  const yol=join(temp,'sessiz-'+sure+'.wav');
  await ff('-f','lavfi','-i','anullsrc=r=24000:cl=mono','-t',String(sure),yol);return yol;
}
/** Tek kanal 1 kHz örnekleme zarfı: her milisaniyedeki en büyük genlik. */
async function zarf(dosya:string):Promise<number[]>{
  const {stdout}=await exec('ffmpeg',['-v','error','-i',dosya,'-ac','1','-ar','48000','-f','s16le','-'],{encoding:'buffer',maxBuffer:1<<28} as any) as any;
  const x=new Int16Array(stdout.buffer,stdout.byteOffset,stdout.length>>1),out:number[]=[];
  for(let i=0;i+48<=x.length;i+=48){let m=0;for(let j=i;j<i+48;j++)m=Math.max(m,Math.abs(x[j]));out.push(m/32768);}
  return out;
}
const enBuyukAn=(z:number[],a:number,b:number)=>{let k=a;for(let i=a;i<b;i++)if(z[i]>z[k])k=i;return k/1000;};

test('müzik listesi sözleşmeyle aynı; her parça depoda, aynı düzeyde ve en uzun videoya yetecek kadar uzun',async()=>{
  const sema=JSON.parse(await readFile('sozlesme/semalar/kurgu-istegi.schema.json','utf8'));
  expect(sema.properties.fon_muzigi.enum).toEqual([...MUZIKLER]);
  for(const ad of MUZIKLER){
    const yol='/opt/kurgu/muzik/'+ad+'.ogg';
    expect(Math.abs((await sesDuzeyi(['-i',yol],signal))!+20),ad).toBeLessThan(1);
    const {stdout}=await exec('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',yol]);
    expect(Number(stdout),ad).toBeGreaterThan(30);
    expect((await stat(yol)).size).toBeLessThan(1_000_000);
  }
});
test('istek müzik seçmezse çalıştırmaya göre seçilir: aynı çalıştırma aynı, farklı çalıştırmalar farklı parça',()=>{
  expect(muzikSec('ilham','veri/calistirmalar/x')).toBe('ilham');
  const secilen=Array.from({length:30},(_,i)=>muzikSec(undefined,'veri/calistirmalar/2026-12-'+(i+1)+'-1'));
  expect(muzikSec(undefined,'veri/calistirmalar/2026-12-1-1')).toBe(secilen[0]);
  expect(new Set(secilen).size).toBeGreaterThan(3);
});
test('ayar bölümü yoksa veya eksikse varsayılanlar geçerlidir',()=>{
  expect(sesAyari({})).toEqual({fon_muzigi:'orta',ses_efektleri:'acik'});
  expect(sesAyari({kurgu:{fon_muzigi:'kapali'}})).toEqual({fon_muzigi:'kapali',ses_efektleri:'acik'});
});
test.each([-18,0,12])('kısık veya yüksek anlatım %s dB: çıktı -14 LUFS, tepe -1 dBFS altında, süre aynı',async db=>{
  const girdi=join(temp,'duzey'+db+'.wav');
  await ff('-i',ANLATIM,'-af','volume='+db+'dB','-c:a','pcm_f32le',girdi);
  const r=await hazirla({anlatim:girdi,format:'wav'});
  expect(Math.abs(r.duzey!+14)).toBeLessThanOrEqual(0.6);
  expect(r.sure).toBe(SURE);
  const {stderr}=await ff('-i',r.dosya,'-af','ebur128=peak=true','-f','null','-');
  expect(Number(stderr.slice(stderr.lastIndexOf('True peak')).match(/Peak:\s+(-?[\d.]+)/)![1])).toBeLessThan(-1);
});
test.each([['az',24],['orta',20],['cok',16]] as const)('konuşma sürerken müzik anlatımdan kısıktır: %s',async(seviye,fark)=>{
  const yalniz=await hazirla(),muzikli=await hazirla({muzik:{ad:'merak',seviye}});
  expect(muzikli.sure).toBe(17.5);
  // Müzikli karışımdan anlatım çıkarılınca geriye müzik kalır.
  const {stderr}=await ff('-i',muzikli.dosya,'-i',yalniz.dosya,'-filter_complex',
    '[0:a]atrim=1:13[a];[1:a]atrim=1:13,pan=stereo|c0=-1*c0|c1=-1*c1[b];[a][b]amix=normalize=0,ebur128','-f','null','-');
  const muzik=Number(stderr.slice(stderr.lastIndexOf('Summary:')).match(/I:\s+(-?[\d.]+)/)![1]);
  expect(Math.abs(-14-muzik-fark),'ölçülen fark '+(-14-muzik)).toBeLessThan(2.5);
},20000);
test('müzik ve efektler anlatımı kaydırmaz',async()=>{
  const r=await hazirla({muzik:{ad:'teknoloji',seviye:'orta'},efektler:[{tur:'gecis',an:5.2},{tur:'yazi',an:.5}]});
  const {stdout}=await exec('python3',['/opt/kurgu/test/kanit.py','audio',ANLATIM,r.dosya],{timeout:30000});
  const m=JSON.parse(stdout);
  expect(Math.abs(m.en_iyi_kayma_ms)).toBeLessThanOrEqual(1);expect(m.korelasyon).toBeGreaterThan(.95);
},30000);
test('efektler doğru anda duyulur: geçişin tepesi soldurmanın ortasında, yazı efekti yazının ilk anında',async()=>{
  const efektler:Efekt[]=[{tur:'yazi',an:1},{tur:'gecis',an:3},{tur:'yazi',an:4.5}];
  const r=await hazirla({anlatim:await sessiz(6),format:'wav',anlatimSuresi:6,videoSuresi:6,efektler});
  expect(r.duzey===null||r.duzey<-20).toBe(true);
  const z=await zarf(r.dosya);
  expect(z.length).toBeGreaterThanOrEqual(5999);
  expect(Math.max(...z.slice(0,990))).toBeLessThan(.001);
  expect(Math.abs(enBuyukAn(z,500,2000)-1)).toBeLessThan(.05);
  expect(Math.abs(enBuyukAn(z,2300,3800)-3)).toBeLessThan(.15);
  expect(Math.abs(enBuyukAn(z,4000,5500)-4.5)).toBeLessThan(.05);
});
test('video anlatımdan veya parçadan uzunsa müzik sona kadar sürer ve sonda söner',async()=>{
  const r=await hazirla({anlatim:await sessiz(3),format:'wav',anlatimSuresi:3,videoSuresi:80,muzik:{ad:'enerjik',seviye:'orta'}});
  const z=await zarf(r.dosya);
  expect(Math.abs(z.length-80000)).toBeLessThanOrEqual(2);
  for(const s of [10,50,78])expect(Math.max(...z.slice(s*1000,s*1000+1000)),s+'. saniye').toBeGreaterThan(.02);
  expect(Math.max(...z.slice(-20))).toBeLessThan(.01);
},20000);
test('bozuk ses kaydı açık hata verir',async()=>{
  await expect(hazirla({anlatim:'/opt/kurgu/package.json'})).rejects.toMatchObject({kod:'FFMPEG_HATASI'});
});
