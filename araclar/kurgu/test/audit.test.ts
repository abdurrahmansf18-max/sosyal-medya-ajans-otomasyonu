import {beforeAll,test,expect} from 'vitest';
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {kurgu} from '../dist/compose.js';
import {metinPlani} from '../dist/timeline.js';
import {Semalar} from '../dist/core.js';
const exec=promisify(execFile),root='veri/b3-kanit/denetim',run='veri/calistirmalar/b3-denetim';
const schemas=new Semalar();
function request(extra:any={}){return {calistirma_klasoru:run,genislik:1080,yukseklik:1920,fps:30,
 parcalar:[{sahne_no:1,dosya:'red.png',tur:'gorsel',sure:3,gecis:'yok'}],
 ses_dosyasi:'ses-3.wav',altyazi:{kelimeler:[],en_fazla_kelime:3},ekran_yazilari:[],cikti_dosyasi:'out.mp4',...extra};}
async function produce(req:any,name:string,tani=true){
 schemas.kontrol('kurgu-istegi',req);
 const value=await kurgu(req,name,()=>{},tani?{tani:true}:{});
 try{
  schemas.kontrol('son-video',value.result);
  await copyFile(value.output,root+'/'+name+'.mp4');
  await writeFile(root+'/'+name+'.json',JSON.stringify({sonuc:value.result,diagnostic:value.diagnostic},null,2));
  return value;
 }finally{await value.cleanup();}
}
beforeAll(async()=>{
 await mkdir(root,{recursive:true});await mkdir(run,{recursive:true});
 await exec('python3',['/opt/kurgu/test/kanit.py','fixtures',run]);
});
test.each([0,.001,.01,.02,1/30])('sıfır/kısa/tam kare kelime gerçek FFmpeg: %s sn',async duration=>{
 const req=request({altyazi:{en_fazla_kelime:3,kelimeler:[
  {kelime:'İnce',baslangic:.101,bitis:.101+duration},
  {kelime:'güçlü',baslangic:.5,bitis:1}]}});
 const events=metinPlani(req,90);
 const normal=events.find(e=>e.metin==='güçlü');expect([normal?.ilk,normal?.son]).toEqual([15,30]);
 expect(events.some(e=>e.metin.includes('İnce'))).toBe(duration===1/30);
 const value=await produce(req,'kelime-'+duration);
 expect(value.result.sure).toBe(3);expect(value.diagnostic?.ffprobe.streams[0].nb_frames).toBe('90');
});
test('ardışık kısa kelimeler sıra ve diğer zamanları bozmaz',async()=>{
 const req=request({altyazi:{en_fazla_kelime:3,kelimeler:[
  {kelime:'ş',baslangic:.101,bitis:.102},{kelime:'ğ',baslangic:.102,bitis:.112},
  {kelime:'ı',baslangic:.112,bitis:.132},{kelime:'dört',baslangic:.5,bitis:1},
  {kelime:'güçlü',baslangic:1,bitis:1.5}]}});
 const events=metinPlani(req,90);
 expect(events[0]).toMatchObject({ilk:15,son:30,metin:'dört'});
 expect(events.every(e=>(e.kelimeler?.length??0)<=3)).toBe(true);
 expect(events.at(-1)?.metin).toBe('dört güçlü');
 await produce(req,'ardisik-kisa');
});
test('kare başlangıcındaki kısa sözcük örnekleme karesinde görünür',()=>{
 const events=metinPlani(request({altyazi:{kelimeler:[{kelime:'İş',baslangic:.1,bitis:.101}]}}),90);
 expect(events[0]).toMatchObject({ilk:3,son:4,metin:'İş'});
});
test.each([[2.5,5,75,90],[3,4,null,null],[4,5,null,null],[.5,1,15,30],[1,1,null,null]])(
 'ekran yazısı zaman çizelgesine kırpılır: %s–%s',async(start,end,first,last)=>{
 const req=request({ekran_yazilari:[{metin:'Türkçe güç',baslangic:start,bitis:end}]});
 const events=metinPlani(req,90);
 expect(events.map(e=>[e.ilk,e.son])).toEqual(first===null?[]:[[first,last]]);
 const value=await produce(req,'ekran-'+start+'-'+end);
 expect(value.result.sure).toBe(3);expect(value.diagnostic?.events.every(e=>e.son<=90&&e.son>e.ilk)).toBe(true);
 if(first!==null){
  // Aralıktan önce iz yok, ikinci karede belirmeye başlamış, giriş (6 kare) bitince tam beyaz.
  const {stdout}=await exec('python3',['-c',`import subprocess,io,json
from PIL import Image
def bolge(kare):
 p=subprocess.run(['ffmpeg','-v','error','-ss',str(kare/30),'-i','${root}/ekran-${start}-${end}.mp4','-frames:v','1','-f','image2pipe','-vcodec','png','-'],check=True,capture_output=True)
 return Image.open(io.BytesIO(p.stdout)).convert('RGB').crop((0,150,1080,600))
def fark(im):return max(b-a for a,b in im.getextrema())
def beyaz(im):return sum(min(px)>210 for px in im.getdata())
once=fark(bolge(${first}-2)) if ${first}>=2 else 0
print(json.dumps([once,fark(bolge(${first}+1)),beyaz(bolge(${first}+6))]))`]);
  const [once,ilk,tam]=JSON.parse(stdout);
  expect(once).toBeLessThan(10);expect(ilk).toBeGreaterThan(20);expect(tam).toBeGreaterThan(100);
 }
});
test.each([3,4])('solmada hareketli kaynağa dönülmez, kaynak süresi %s',async duration=>{
 await exec('python3',['/opt/kurgu/test/fade_kanit.py','fixtures',run,String(duration)]);
 const req=request({ses_dosyasi:'ses-6.wav',parcalar:[
  {sahne_no:1,dosya:'a.mp4',tur:'video',sure:3,gecis:'soldur'},
  {sahne_no:2,dosya:'b.mp4',tur:'video',sure:3,gecis:'yok'}]});
 const name='fade-'+duration;
 const value=await produce(req,name);
 expect(value.result.sure).toBe(6);
 const {stdout}=await exec('python3',['/opt/kurgu/test/fade_kanit.py','verify',run,root+'/'+name+'.mp4',root+'/'+name,String(duration)],{timeout:30000});
 const result=JSON.parse(stdout);expect(result.en_buyuk_hata).toBeLessThanOrEqual(6);expect(result.blend_var).toBe(true);
},45000);
test('tanı varsayılan kapalı; test açıkça istemedikçe bellekte de dönmez',async()=>{
 const value=await produce(request(),'tani-kapali',false);expect(value.diagnostic).toBeUndefined();
});
test('gerçek HTTP başarı ve hata işleri b3-kanit oluşturmaz',async()=>{
 const {stdout}=await exec(process.execPath,['/opt/kurgu/test/normal-http.mjs'],{timeout:30000});
 const result=JSON.parse(stdout);expect(result.sonuc).toBe('GEÇTİ');
 await writeFile(root+'/normal-http.json',JSON.stringify(result,null,2));
},35000);
