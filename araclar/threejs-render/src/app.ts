import Fastify from 'fastify';
import {randomUUID} from 'node:crypto';
import {Semalar,ayarOku,sinirlar,AracHatasi,type Istek} from './core.js';
import {GuvenliDosyalar} from './files.js';
import {render,onizleme} from './render.js';
export function uygulama(){
 const app=Fastify({bodyLimit:65536,logger:false}),semalar=new Semalar();
 // Önizlemeler de aynı sıradan geçer: ekran kartı ve tarayıcı aynı anda tek işe ayrılır.
 const jobs=new Map<string,any>(),queue:{job:any,r:Istek,zamanlar?:number[],bitti?:()=>void}[]=[];let running=false;
 async function consume(){
  if(running)return;running=true;
  try{
   while(queue.length){
    const {job,r,zamanlar,bitti}=queue.shift()!,files=new GuvenliDosyalar(),start=performance.now();
    Object.assign(job,{durum:'calisiyor',ilerleme:0.02,baslangic:new Date().toISOString()});
    try{
     if(zamanlar){
      files.kontrol(r.calistirma_klasoru,r.cikti_dosyasi);
      const kod=await files.oku(r.calistirma_klasoru,r.sahne_kodu_dosyasi);
      const o=await onizleme(r,kod,zamanlar);
      await files.yaz(r.calistirma_klasoru,r.cikti_dosyasi,o.bytes);
      Object.assign(job,{durum:'tamamlandi',ilerleme:1,sonuc:{dosya:r.cikti_dosyasi,zamanlar,donanim:o.diagnostic.etkin,
       uretim_suresi_sn:(performance.now()-start)/1000}});
      continue;
     }
     sinirlar(r);files.kontrol(r.calistirma_klasoru,r.cikti_dosyasi);
     const kod=await files.oku(r.calistirma_klasoru,r.sahne_kodu_dosyasi);
     const value=await render(r,kod,n=>{job.ilerleme=Math.max(job.ilerleme,n);});
     const m=value.meta;
     const result={dosya:r.cikti_dosyasi,genislik:m.genislik,yukseklik:m.yukseklik,tur:'video',
      sure:m.sure,fps:m.fps,uretici:'threejs-render',uretim_suresi_sn:(performance.now()-start)/1000};
     semalar.kontrol('video-sonucu',result);
     await files.yaz(r.calistirma_klasoru,r.cikti_dosyasi,value.bytes);
     await files.yaz(r.calistirma_klasoru,r.cikti_dosyasi+'.json',JSON.stringify(result,null,2)+'\n');
     Object.assign(job,{durum:'tamamlandi',ilerleme:1,sonuc:result});
    }catch(e){
     const error=e instanceof AracHatasi?e:new AracHatasi('BEKLENMEYEN_HATA','İş beklenmeyen hata ile durdu.');
     Object.assign(job,{durum:'hata',hata:{kod:error.kod,mesaj:error.message}});
    }finally{await files.kapat();job.bitis=new Date().toISOString();bitti?.();}
   }
  }finally{running=false;}
 }
 app.setErrorHandler((error:any,_req,reply)=>reply.code(error.statusCode>=400&&error.statusCode<500?422:500)
  .send({kod:error.statusCode>=400&&error.statusCode<500?'GECERSIZ_ISTEK':'SUNUCU_HATASI',mesaj:'İstek işlenemedi.'}));
 app.get('/saglik',async(_req,reply)=>{
  try{ayarOku(semalar);return {durum:'ok',arac:'threejs-render',surum:'1.0.0',mod:'yok'};}
  catch{return reply.code(503).send({kod:'AYARLAR_GECERSIZ',mesaj:'Ayarlar okunamadı veya geçersiz.'});}
 });
 app.post('/isler',async(req,reply)=>{
  if(semalar.hata('threejs-render-istegi',req.body))return reply.code(422).send({kod:'GECERSIZ_ISTEK',mesaj:'İstek ortak şemaya uymuyor.'});
  try{ayarOku(semalar);}catch{return reply.code(503).send({kod:'AYARLAR_GECERSIZ',mesaj:'Ayarlar okunamadı veya geçersiz.'});}
  if(queue.length>=32)return reply.code(503).send({kod:'KUYRUK_DOLU',mesaj:'Bekleyen iş sınırı doldu.'});
  // Biten geçmiş sınırlıdır; aktif/bekleyen işler silinmez.
  if(jobs.size>=512)for(const [id,j] of jobs){if(['hata','tamamlandi'].includes(j.durum)){jobs.delete(id);break;}}
  const job={is_id:'is-'+randomUUID(),arac:'threejs-render',durum:'bekliyor',ilerleme:0};
  jobs.set(job.is_id,job);queue.push({job,r:structuredClone(req.body) as Istek});
  setImmediate(()=>void consume());
  return reply.code(202).send({is_id:job.is_id,durum:'bekliyor'});
 });
 /**
  * Önizleme: sahnenin birkaç anını çizip yan yana tek JPEG'e yazar ve bitince yanıt verir (kısa iş).
  * Gövde: render isteği (cikti_dosyasi .jpg) + zamanlar (1-6 saniye değeri, 0 ≤ t < sure).
  */
 app.post('/onizleme',async(req,reply)=>{
  const g:any=req.body;
  const zamanlar=g?.zamanlar,istek={...g,cikti_dosyasi:String(g?.cikti_dosyasi??'').replace(/\.jpg$/,'.mp4')};delete istek.zamanlar;
  if(typeof g?.cikti_dosyasi!=='string'||!g.cikti_dosyasi.endsWith('.jpg')||semalar.hata('threejs-render-istegi',istek)||
     !Array.isArray(zamanlar)||zamanlar.length<1||zamanlar.length>6||
     !zamanlar.every((t:any)=>typeof t==='number'&&Number.isFinite(t)&&t>=0&&t<g.sure))
   return reply.code(422).send({kod:'GECERSIZ_ISTEK',mesaj:'Önizleme isteği geçersiz: render isteği, .jpg çıktı ve 1-6 zaman (0 ≤ t < süre) gerekir.'});
  if(queue.length>=32)return reply.code(503).send({kod:'KUYRUK_DOLU',mesaj:'Bekleyen iş sınırı doldu.'});
  const job:any={is_id:'onizleme-'+randomUUID(),arac:'threejs-render',durum:'bekliyor',ilerleme:0};
  const bitti=new Promise<void>(res=>queue.push({job,r:structuredClone(g) as Istek,zamanlar:[...zamanlar],bitti:res}));
  setImmediate(()=>void consume());
  await bitti;
  return job.durum==='tamamlandi'?job.sonuc:reply.code(422).send(job.hata);
 });
 app.get<{Params:{id:string}}>('/isler/:id',async(req,reply)=>{
  const job=jobs.get(req.params.id);
  return job?structuredClone(job):reply.code(404).send({kod:'IS_BULUNAMADI',mesaj:'İş bulunamadı.'});
 });
 app.addHook('onClose',async()=>{while(running||queue.length)await new Promise(resolve=>setTimeout(resolve,50));});
 return app;
}
