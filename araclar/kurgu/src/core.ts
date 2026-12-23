import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import type {Muzik} from './ses.js';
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
      delete schema.$id;
      this.cache.set(name,this.ajv.compile(schema));
    }
    return !this.cache.get(name)(value);
  }
  kontrol(name:string,value:unknown){
    if(this.hata(name,value))throw new AracHatasi('SEMA_HATASI','Üretilen veri ortak şemaya uymuyor.');
  }
}
export interface Kelime {kelime:string;baslangic:number;bitis:number;}
export interface EkranYazisi {metin:string;baslangic:number;bitis:number;}
export interface Parca {
  sahne_no:number;dosya:string;tur:'video'|'gorsel';sure:number;
  efekt?:'yok'|'yakinlastir';gecis?:'yok'|'soldur';
}
export interface Istek {
  calistirma_klasoru:string;genislik:1080;yukseklik:1920;fps:30;
  parcalar:Parca[];ses_dosyasi:string;fon_muzigi?:Muzik;
  altyazi:{kelimeler:Kelime[];en_fazla_kelime?:number};
  ekran_yazilari?:EkranYazisi[];cikti_dosyasi:string;
}
/** Videoya özel ayar (<calistirma_klasoru>/ayarlar.json) varsa o, yoksa genel ayarlar (sözleşme → "Videoya özel ayar"). */
export function ayarOku(semalar:Semalar,calistirmaKlasoru?:string){
  try {
    const ozel=calistirmaKlasoru&&/^veri\/calistirmalar\/[\w-]+$/.test(calistirmaKlasoru)&&join(calistirmaKlasoru,'ayarlar.json');
    const ayar=JSON.parse(readFileSync(ozel&&existsSync(ozel)?ozel:process.env.AYARLAR_DOSYASI??'/app/ayarlar.json','utf8'));
    semalar.kontrol('ayarlar',ayar);
    return ayar;
  }catch{throw new AracHatasi('AYARLAR_GECERSIZ','Ayarlar okunamadı veya şemaya uymuyor.');}
}
