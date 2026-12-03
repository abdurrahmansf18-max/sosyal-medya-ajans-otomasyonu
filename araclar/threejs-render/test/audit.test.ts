import {test,expect} from 'vitest';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {kareSayisi,sinirlar,Semalar} from '../dist/core.js';
import {render} from '../dist/render.js';
const exec=promisify(execFile),root='veri/b2-kanit';
test.each([[4.1,30,123],[4.2,30,126],[0.1,30,3],[20,60,1200],[1/30,30,1]])('kare hesabı %s × %s = %s',(sure,fps,kare)=>{
 expect(kareSayisi(sure,fps)).toBe(kare);
});
test.each([[4.11,30],[0.11,30],[4.100000001,30],[0,30],[-1,30],[Infinity,30],[NaN,30],[21,60]])('kesirli/geçersiz/aşırı kare reddi %s × %s',(sure,fps)=>{
 expect(()=>kareSayisi(sure,fps)).toThrow();
});
test('ortak şema ve kaynak sınırları korunur',async()=>{
 const req=JSON.parse(await readFile('sozlesme/ornekler/calistirma/2026-12-04-1/istekler/sahne-2.json','utf8'));
 const schemas=new Semalar();
 for(const sure of [0.1,4.1,4.2,20]){expect(schemas.hata('threejs-render-istegi',{...req,sure})).toBe(false);expect(()=>sinirlar({...req,sure})).not.toThrow();}
 for(const change of [{sure:0},{sure:20.1},{fps:22},{fps:61}])expect(schemas.hata('threejs-render-istegi',{...req,...change})).toBe(true);
 for(const change of [{genislik:65},{genislik:4000},{genislik:3840,yukseklik:3840},{sure:4.11}])expect(()=>sinirlar({...req,...change})).toThrow();
});
test('4.1 saniye 30 FPS gerçek Chromium/FFmpeg ile 123 kare',async()=>{
 await mkdir(root,{recursive:true});
 const req=JSON.parse(await readFile('sozlesme/ornekler/calistirma/2026-12-04-1/istekler/sahne-2.json','utf8'));
 const code=await readFile('sozlesme/ornekler/calistirma/2026-12-04-1/sahneler/sahne-2.js','utf8');
 const start=performance.now();
 const value=await render({...req,sure:4.1},code,()=>{},{...process.env,RENDER_BACKEND:'software'});
 expect(value.meta.kare).toBe(123);expect(value.meta.sure).toBe(4.1);expect(value.diagnostic.kare).toBe(123);
 await writeFile(root+'/kesir-4.1.mp4',value.bytes);
 await writeFile(root+'/kesir-4.1.json',JSON.stringify({meta:value.meta,diagnostic:value.diagnostic,sure_sn:(performance.now()-start)/1000},null,2));
},180000);
test('varsayılan gerçek HTTP başarı/hata/timeout ve kurtarma kanıt klasörü oluşturmaz',async()=>{
 const {stdout}=await exec(process.execPath,['/opt/threejs-render/test/normal-http.mjs'],{timeout:40000});
 const result=JSON.parse(stdout);expect(result.sonuc).toBe('GEÇTİ');
 await mkdir(root,{recursive:true});await writeFile(root+'/normal-http.json',JSON.stringify(result,null,2));
},45000);
