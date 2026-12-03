// Yalnızca açık test çağrısı: gerçek donanım render denemesi ve ölçümü.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {render} from '/opt/threejs-render/dist/render.js';
const root=process.env.B2_KANIT_KLASORU??'/app/veri/b2-kanit/lider-denetimi/gpu';
await mkdir(root,{recursive:true});
const base='/app/sozlesme/ornekler/calistirma/2026-12-04-1';
const req=JSON.parse(await readFile(base+'/istekler/sahne-2.json','utf8'));
const code=await readFile(base+'/sahneler/sahne-2.js','utf8');
const start=performance.now();
let result;
try{
 const value=await render(req,code,()=>{},{...process.env,RENDER_BACKEND:'gpu'});
 result={durum:'tamamlandi',sure_sn:(performance.now()-start)/1000,diagnostic:value.diagnostic,meta:value.meta};
 await writeFile(root+'/gpu.mp4',value.bytes);
}catch(error){
 result={durum:'hata',sure_sn:(performance.now()-start)/1000,kod:error.kod,mesaj:error.message,renderer:null};
 process.exitCode=1;
}
await writeFile(root+'/sonuc.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
