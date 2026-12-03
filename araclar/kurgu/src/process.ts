import {spawn} from 'node:child_process';
import {AracHatasi} from './core.js';

export interface Sonuc {stdout:string;stderr:string;}
export function calistir(bin:string,args:string[],options:{
  timeout:number;signal?:AbortSignal;input?:string;kod?:string;progress?:(line:string)=>void;
}):Promise<Sonuc>{
  return new Promise((resolve,reject)=>{
    let stdout='',stderr='',pending='',done=false;
    const child=spawn(bin,args,{detached:true,stdio:['pipe','pipe','pipe'],
      env:{PATH:process.env.PATH,HOME:'/tmp',LANG:'C.UTF-8'}});
    const kill=()=>{try{process.kill(-child.pid!,'SIGKILL');}catch{}};
    let failure:AracHatasi|undefined;
    const abort=()=>{
      failure=new AracHatasi('KURGU_ZAMAN_ASIMI','Medya işlemi zaman sınırını aştı.');
      kill();
    };
    const timer=setTimeout(abort,options.timeout);
    options.signal?.addEventListener('abort',abort,{once:true});
    const finish=(error?:AracHatasi)=>{
      if(done)return;done=true;
      clearTimeout(timer);options.signal?.removeEventListener('abort',abort);
      if(error){
        // Yalnızca ignored iş kanıtı için tutulur; API'ye ham stderr aktarılmaz.
        Object.assign(error,{tani:stderr.slice(-16000)});
        reject(error);
      }else resolve({stdout,stderr});
    };
    child.on('error',()=>finish(new AracHatasi(options.kod??'FFMPEG_HATASI','Medya aracı başlatılamadı.')));
    child.on('close',code=>finish(failure??(code===0?undefined:
      new AracHatasi(options.kod??'FFMPEG_HATASI','Medya aracı başarısız oldu.'))));
    child.stdout.on('data',data=>{
      stdout+=data.toString();
      if(stdout.length>2097152){
        failure=new AracHatasi('MEDYA_SINIRI','Medya aracı yanıt sınırını aştı.');kill();
      }
      if(options.progress){
        pending+=data.toString();
        let i;
        while((i=pending.indexOf('\n'))>=0){
          options.progress(pending.slice(0,i));pending=pending.slice(i+1);
        }
      }
    });
    child.stderr.on('data',data=>{stderr=(stderr+data.toString()).slice(-65536);});
    child.stdin.on('error',()=>{});
    child.stdin.end(options.input);
    if(options.signal?.aborted)abort();
  });
}
