import Fastify from 'fastify';
import {randomUUID} from 'node:crypto';
import {Semalar,ayarOku,AracHatasi,type Istek} from './core.js';
import {kurgu} from './compose.js';
import {sesAyari} from './ses.js';

export function uygulama(){
  const app=Fastify({bodyLimit:1048576,logger:false}),semalar=new Semalar();
  const jobs=new Map<string,any>(),queue:{job:any;r:Istek}[]=[];
  let running=false;
  async function consume(){
    if(running)return;
    running=true;
    try {
      while(queue.length){
        const {job,r}=queue.shift()!;
        Object.assign(job,{durum:'calisiyor',ilerleme:0.01,baslangic:new Date().toISOString()});
        try {
          const value=await kurgu(r,job.is_id,n=>{job.ilerleme=Math.max(job.ilerleme,n);},{ses:sesAyari(ayarOku(semalar,r.calistirma_klasoru))});
          try {
            semalar.kontrol('son-video',value.result);
            await value.files.yaz(r.calistirma_klasoru,r.cikti_dosyasi,{dosya:value.output});
            await value.files.yaz(r.calistirma_klasoru,r.cikti_dosyasi.replace(/[^/]+$/,'kontrol-kareleri.jpg'),{dosya:value.kontrol});
            if(value.kalite){
              // Şefin sahne kareleri ve kalite raporu (sozlesme/README.md → "Kalite denetimi"); yollar çalıştırma klasörüne göreli.
              const {rapor,sahneGorselleri}=value.kalite,klasor=r.cikti_dosyasi.replace(/[^/]*$/,'');
              for(const g of sahneGorselleri){
                const yol=klasor+'kontrol/'+g.ad.replace(/^kontrol-/,'');
                await value.files.yaz(r.calistirma_klasoru,yol,{dosya:g.dosya});
                rapor.kontrol_kareleri.push(yol);
              }
              semalar.kontrol('kalite-raporu',rapor);
              await value.files.yaz(r.calistirma_klasoru,klasor+'kalite-raporu.json',JSON.stringify(rapor,null,2)+'\n');
            }
            await value.files.yaz(r.calistirma_klasoru,r.cikti_dosyasi.replace(/\.mp4$/,'.json'),
              JSON.stringify(value.result,null,2)+'\n');

          }finally{await value.cleanup();}
          Object.assign(job,{durum:'tamamlandi',ilerleme:1,sonuc:value.result,bitis:new Date().toISOString()});
        }catch(e){
          const error=e instanceof AracHatasi?e:new AracHatasi('BEKLENMEYEN_HATA','İş beklenmeyen hata ile durdu.');
          Object.assign(job,{durum:'hata',hata:{kod:error.kod,mesaj:error.message},bitis:new Date().toISOString()});
        }
      }
    }finally{running=false;}
  }
  app.setErrorHandler((error:any,_req,reply)=>{
    const client=error.statusCode>=400&&error.statusCode<500;
    return reply.code(client?422:500).send({kod:client?'GECERSIZ_ISTEK':'SUNUCU_HATASI',mesaj:'İstek işlenemedi.'});
  });
  app.get('/saglik',async(_req,reply)=>{
    try{ayarOku(semalar);return {durum:'ok',arac:'kurgu',surum:'1.0.0',mod:'yok'};}
    catch{return reply.code(503).send({kod:'AYARLAR_GECERSIZ',mesaj:'Ayarlar okunamadı veya geçersiz.'});}
  });
  app.post('/isler',async(req,reply)=>{
    if(semalar.hata('kurgu-istegi',req.body))
      return reply.code(422).send({kod:'GECERSIZ_ISTEK',mesaj:'İstek ortak şemaya uymuyor.'});
    try{ayarOku(semalar);}catch{
      return reply.code(503).send({kod:'AYARLAR_GECERSIZ',mesaj:'Ayarlar okunamadı veya geçersiz.'});
    }
    if(queue.length>=32)return reply.code(503).send({kod:'KUYRUK_DOLU',mesaj:'Bekleyen iş sınırı doldu.'});
    if(jobs.size>=512)for(const [id,j] of jobs){
      if(['hata','tamamlandi'].includes(j.durum)){jobs.delete(id);break;}
    }
    const job={is_id:'is-'+randomUUID(),arac:'kurgu',durum:'bekliyor',ilerleme:0};
    jobs.set(job.is_id,job);
    queue.push({job,r:structuredClone(req.body) as Istek});
    setImmediate(()=>void consume());
    return reply.code(202).send({is_id:job.is_id,durum:'bekliyor'});
  });
  app.get<{Params:{id:string}}>('/isler/:id',async(req,reply)=>{
    const job=jobs.get(req.params.id);
    return job?structuredClone(job):reply.code(404).send({kod:'IS_BULUNAMADI',mesaj:'İş bulunamadı.'});
  });
  app.addHook('onClose',async()=>{
    while(running||queue.length)await new Promise(resolve=>setTimeout(resolve,50));
  });
  return app;
}
