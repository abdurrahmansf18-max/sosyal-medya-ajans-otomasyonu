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
 if(parts.some(p=>!p||p==='.'||p==='..'))throw new AracHatasi('GECERSIZ_YOL','Yol bileşeni reddedildi.');
 return parts;
}
/** Linux dir_fd eşdeğeri: açık dizin FD üzerinden yürünür; bağlantı yarışını engeller. */
export class GuvenliDosyalar {
 private handles:FileHandle[]=[];
 constructor(private cwd=process.cwd()){}
 private async dizin(parts:string[],create=false){
  let fd=await open(resolve(this.cwd),constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
  this.handles.push(fd);
  for(const p of parts){
   const path='/proc/self/fd/'+fd.fd+'/'+p;
   if(create)await mkdir(path).catch((e:any)=>{if(e.code!=='EEXIST')throw e;});
   fd=await open(path,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);this.handles.push(fd);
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
 async oku(run:string,path:string){
  const parts=this.parts(run,path),name=parts.pop()!;
  try{
   const dir=await this.dizin(parts);
   const f=await open(dir+'/'+name,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
   try{
    const st=await f.stat();
    if(!st.isFile()||st.size>1048576)throw new AracHatasi('SAHNE_SINIRI','Sahne en çok 1 MiB düzenli dosya olmalı.');
    return await f.readFile('utf8');
   }finally{await f.close();}
  }catch(e:any){
   if(e instanceof AracHatasi)throw e;
   if(e.code==='ENOENT')throw new AracHatasi('SAHNE_BULUNAMADI','Sahne dosyası bulunamadı.');
   throw new AracHatasi('GECERSIZ_YOL','Sahne yolu güvenli açılamadı.');
  }
 }
 async yaz(run:string,path:string,data:Buffer|string){
  const parts=this.parts(run,path),name=parts.pop()!;
  let temp:string|undefined;
  try{
   const dir=await this.dizin(parts,true);
   temp=dir+'/.b2-'+randomUUID()+'.tmp';
   const f=await open(temp,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o644);
   try{await f.writeFile(data);await f.sync();}finally{await f.close();}
   await rename(temp,dir+'/'+name);temp=undefined;
  }catch(e:any){
   if(e instanceof AracHatasi)throw e;
   throw new AracHatasi('DOSYA_YAZILAMADI','Çıktı güvenli ve atomik yazılamadı.');
  }finally{if(temp)await unlink(temp).catch(()=>{});}
 }
 async kapat(){for(const fd of this.handles.reverse())await fd.close();this.handles=[];}
}
