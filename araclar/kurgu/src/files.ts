import {constants} from 'node:fs';
import {open,mkdir,rename,unlink} from 'node:fs/promises';
import type {FileHandle} from 'node:fs/promises';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {AracHatasi} from './core.js';

function parcalar(s:string):string[]{
  if(!s||s.includes('\\')||s.includes(':')||s.includes('\0')||s.startsWith('/'))
    throw new AracHatasi('GECERSIZ_YOL','Mutlak veya güvensiz yol reddedildi.');
  const parts=s.split('/');
  if(parts.some(p=>!p||p==='.'||p==='..'))
    throw new AracHatasi('GECERSIZ_YOL','Yol bileşeni reddedildi.');
  return parts;
}
/** Linux açık dizin FD'leri: girdi/ebeveyn symlink yarışlarını takip etmez. */
export class GuvenliDosyalar {
  private handles:FileHandle[]=[];
  private inputBytes=0;
  constructor(private cwd=process.cwd()){}
  private async dizin(parts:string[],create=false){
    let fd=await open(resolve(this.cwd),constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
    this.handles.push(fd);
    for(const p of parts){
      const path='/proc/self/fd/'+fd.fd+'/'+p;
      if(create)await mkdir(path).catch((e:any)=>{if(e.code!=='EEXIST')throw e;});
      fd=await open(path,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
      this.handles.push(fd);
    }
    return '/proc/self/fd/'+fd.fd;
  }
  private parts(run:string,path:string){
    const root=parcalar(run);
    if(root.length<3||root[0]!=='veri'||root[1]!=='calistirmalar')
      throw new AracHatasi('GECERSIZ_YOL','Çalıştırma klasörü veri/calistirmalar altında olmalı.');
    const input=parcalar(path),full=input[0]==='veri'?input:[...root,...input];
    if(full.length<=root.length||root.some((p,i)=>full[i]!==p))
      throw new AracHatasi('GECERSIZ_YOL','Dosya çalıştırma klasöründen çıkamaz.');
    return full;
  }
  kontrol(run:string,path:string){this.parts(run,path);}
  async snapshot(run:string,path:string,target:string){
    const parts=this.parts(run,path),name=parts.pop()!;
    try {
      const dir=await this.dizin(parts);
      const input=await open(dir+'/'+name,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
      try {
        const st=await input.stat();
        if(!st.isFile()||st.size>536870912||this.inputBytes+st.size>1073741824)
          throw new AracHatasi('GIRDI_SINIRI','Düzenli dosya, tek girdi 512 MiB ve toplam 1 GiB sınırı gerekir.');
        const output=await open(target,'wx',0o600);
        let size=0;
        try {
          for await(const chunk of input.createReadStream({autoClose:false})){
            size+=chunk.length;
            if(size>st.size)throw new AracHatasi('GIRDI_SINIRI','Okuma sırasında girdi büyüdü.');
            await output.writeFile(chunk);
          }
        }finally{await output.close();}
        this.inputBytes+=size;
        return target;
      }finally{await input.close();}
    }catch(e:any){
      if(e instanceof AracHatasi)throw e;
      if(e.code==='ENOENT')throw new AracHatasi('DOSYA_BULUNAMADI','Girdi dosyası bulunamadı.');
      throw new AracHatasi('GECERSIZ_YOL','Girdi yolu güvenli açılamadı.');
    }
  }
  async yaz(run:string,path:string,data:{dosya:string}|string){
    const parts=this.parts(run,path),name=parts.pop()!;
    let temp:string|undefined;
    try {
      const dir=await this.dizin(parts,true);
      temp=dir+'/.b3-'+randomUUID()+'.tmp';
      const output=await open(temp,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o644);
      try {
        if(typeof data==='string')await output.writeFile(data,'utf8');
        else {
          const input=await open(data.dosya,'r');
          try{for await(const chunk of input.createReadStream({autoClose:false}))await output.writeFile(chunk);}
          finally{await input.close();}
        }
        await output.sync();
      }finally{await output.close();}
      await rename(temp,dir+'/'+name);
      temp=undefined;
    }catch(e:any){
      if(e instanceof AracHatasi)throw e;
      throw new AracHatasi('DOSYA_YAZILAMADI','Çıktı güvenli ve atomik yazılamadı.');
    }finally{if(temp)await unlink(temp).catch(()=>{});}
  }
  async kapat(){
    for(const fd of this.handles.reverse())await fd.close().catch(()=>{});
    this.handles=[];
  }
}
