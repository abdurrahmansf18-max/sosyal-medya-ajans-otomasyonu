import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
const require=createRequire(import.meta.url);
const Ajv=require('ajv/dist/2020').default;
const formats=require('ajv-formats');
export class AracHatasi extends Error {
  constructor(public kod:string,mesaj:string){super(mesaj);}
}
export class Semalar {
  private ajv:any=new Ajv({allErrors:true,strict:false,strictNumbers:true});
  private cache=new Map<string,any>();
  constructor(public root=process.env.SOZLESME_KLASORU??'/app/sozlesme'){formats(this.ajv);}
  hata(name:string,value:unknown):boolean {
    if(!this.cache.has(name)){
      const schema=JSON.parse(readFileSync(join(this.root,'semalar',name+'.schema.json'),'utf8'));
      delete schema.$id;this.cache.set(name,this.ajv.compile(schema));
    }
    return !this.cache.get(name)(value);
  }
  kontrol(name:string,value:unknown){if(this.hata(name,value))throw new AracHatasi('SEMA_HATASI','Üretilen veri ortak şemaya uymuyor.');}
}
export interface Istek {
 calistirma_klasoru:string;sahne_no:number;sahne_kodu_dosyasi:string;
 sure:number;genislik:number;yukseklik:number;fps:number;cikti_dosyasi:string;
}
export function ayarOku(semalar:Semalar){
 try{
  const ayar=JSON.parse(readFileSync(process.env.AYARLAR_DOSYASI??'/app/ayarlar.json','utf8'));
  semalar.kontrol('ayarlar',ayar);return ayar;
 }catch{throw new AracHatasi('AYARLAR_GECERSIZ','Ayarlar okunamadı veya şemaya uymuyor.');}
}
export function kareSayisi(sure:number,fps:number):number{
 const raw=sure*fps,rounded=Math.round(raw);
 // Çarpımın birkaç ULP'lik temsil hatasına izin ver; kesirli kareyi yuvarlama.
 const tolerance=8*Number.EPSILON*Math.max(1,Math.abs(raw));
 if(!Number.isFinite(sure)||sure<=0||!Number.isInteger(fps)||fps<=0||
    !Number.isSafeInteger(rounded)||rounded<1||rounded>1200||Math.abs(raw-rounded)>tolerance)
  throw new AracHatasi('RENDER_SINIRI','Pozitif tam kare sayısı ve en çok 1200 kare gerekir.');
 return rounded;
}
export function sinirlar(r:Istek){
 kareSayisi(r.sure,r.fps);
 if(r.genislik%2||r.yukseklik%2||r.genislik*r.yukseklik>8294400||
    r.genislik>3840||r.yukseklik>3840){
  throw new AracHatasi('RENDER_SINIRI','H.264 için çift boyut, en çok 3840 kenar/8294400 piksel ve tam kare sayısı gerekir.');
 }
 if(!r.cikti_dosyasi.endsWith('.mp4'))throw new AracHatasi('RENDER_SINIRI','Çıktı uzantısı .mp4 olmalı.');
}
