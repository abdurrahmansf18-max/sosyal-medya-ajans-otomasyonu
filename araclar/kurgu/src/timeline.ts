import {AracHatasi,type Istek} from './core.js';
const FPS=30;
export function zamanPlani(r:Istek,audioDuration:number){
  if(r.parcalar.length>32||r.altyazi.kelimeler.length>4000||(r.ekran_yazilari?.length??0)>100)
    throw new AracHatasi('KURGU_SINIRI','Parça/metin/kelime sayısı kaynak sınırını aştı.');
  let cursor=0,requested=0;
  const slots=r.parcalar.map(p=>{
    requested+=p.sure;
    const end=Math.round(requested*FPS),frames=end-cursor;
    if(frames<1)throw new AracHatasi('GECERSIZ_ZAMANLAMA','Her parça en az bir kare sürmeli.');
    const value={baslangic_kare:cursor,kare:frames,gecis_kare:0,islenen_kare:frames};
    cursor=end;return value;
  });
  const total=Math.max(cursor,Math.ceil(audioDuration*FPS-1e-7));
  if(!Number.isFinite(total)||total<90||total>27000||!(audioDuration>0&&audioDuration<=900))
    throw new AracHatasi('KURGU_SINIRI','Anlatım ve çıktı süresi 3–900 saniyelik çıktıya uygun olmalı.');
  slots.at(-1)!.kare+=total-cursor;
  for(let i=0;i<slots.length-1;i++){
    if(r.parcalar[i].gecis==='soldur'){
      const n=Math.min(12,Math.floor(slots[i].kare/2),Math.floor(slots[i+1].kare/2));
      if(n<2)throw new AracHatasi('GECERSIZ_ZAMANLAMA','Soldurma için komşu parçalar en az dört kare sürmeli.');
      slots[i].gecis_kare=n;
    }
  }
  for(const slot of slots)slot.islenen_kare=slot.kare+slot.gecis_kare;
  return {fps:FPS,toplam_kare:total,sure:total/FPS,parcalar:slots};
}

export interface MetinOlayi {
  ilk:number;son:number;metin:string;tur:'altyazi'|'ekran';lane:number;
  kelimeler?:number[];aktif_kelimeler?:number[];
}
export function metinPlani(r:Istek,totalFrames:number):MetinOlayi[]{
  const limit=r.altyazi.en_fazla_kelime??3;
  const words=r.altyazi.kelimeler;
  const changes=new Map<number,{start:number[];end:number[]}>();
  const group:number[]=[];
  let g=0,n=0,lastStart=-1,lastEnd=0;
  const frame=(time:number)=>Math.ceil(time*30-1e-7);
  function entry(i:number){
    if(!changes.has(i))changes.set(i,{start:[],end:[]});
    return changes.get(i)!;
  }
  words.forEach((w,i)=>{
    if(w.baslangic<lastStart||w.bitis<w.baslangic||
      w.bitis>totalFrames/30+1e-7||w.kelime.length>100||w.kelime.trim().split(/\s+/).length!==1)
      throw new AracHatasi('ALTYAZI_ZAMANI','Kelimeler sıralı, tek sözcük ve çıktı içinde zamanlanmalı; bitiş başlangıçtan önce olamaz.');
    lastStart=w.baslangic;
    // [başlangıç,bitiş) içinde örnekleme karesi yoksa görünmez; diğer zamanlar kaydırılmaz.
    if(frame(w.bitis)<=frame(w.baslangic))return;
    if(n===limit||w.baslangic-lastEnd>0.35){g++;n=0;}
    group[i]=g;n++;lastStart=w.baslangic;lastEnd=w.bitis;
    entry(frame(w.baslangic)).start.push(i);entry(frame(w.bitis)).end.push(i);
  });
  const events:MetinOlayi[]=[],active=new Set<number>();
  let seen:number[]=[],currentGroup=-1;
  const points=[...changes.keys()].sort((a,b)=>a-b);
  points.forEach((k,pos)=>{
    const e=changes.get(k)!;
    for(const i of e.end)active.delete(i);
    for(const i of e.start){
      if(group[i]!==currentGroup){seen=[];currentGroup=group[i];}
      seen.push(i);active.add(i);
    }
    if(active.size>limit)throw new AracHatasi('ALTYAZI_ZAMANI','Aynı karede zorunlu aktif kelimeler sınırı aşıyor.');
    const next=points[pos+1];
    if(next===undefined||next<=k)return;
    // En çok 150 ms arada son grup korunur; kısa fonetik boşluklarda titreşmez.
    if(!active.size){
      const previous=events.at(-1);
      if(previous?.son===k&&next-k<=4)previous.son=next;
      return;
    }
    const selected=[...active];
    for(const i of [...seen].reverse())if(!active.has(i)&&selected.length<limit)selected.push(i);
    selected.sort((a,b)=>a-b);
    const aktifIdx=selected.map((wi,idx)=>active.has(wi)?idx:-1).filter(idx=>idx>=0);
    const text=selected.map(i=>words[i].kelime).join(' ');
    const previous=events.at(-1);
    const ayniAktif=previous?.aktif_kelimeler?.length===aktifIdx.length
      &&previous.aktif_kelimeler.every((v,idx)=>v===aktifIdx[idx]);
    if(previous?.son===k&&previous.metin===text&&ayniAktif)previous.son=next;
    else events.push({ilk:k,son:next,metin:text,tur:'altyazi',lane:0,kelimeler:selected,aktif_kelimeler:aktifIdx});
  });
  const laneEnd:number[]=[];
  const screens=[...(r.ekran_yazilari??[])].sort((a,b)=>a.baslangic-b.baslangic);
  for(const s of screens){
    if(s.bitis<s.baslangic||s.metin.length>500)
      throw new AracHatasi('EKRAN_YAZISI_ZAMANI','Ekran yazısı zamanı veya uzunluğu geçersiz.');
    const start=frame(s.baslangic),end=Math.min(totalFrames,frame(s.bitis));
    if(end<=start)continue;
    let lane=laneEnd.findIndex(t=>t<=start);
    if(lane<0)lane=laneEnd.length;
    if(lane>=4)throw new AracHatasi('METIN_SINIRI','Aynı anda en çok dört ekran yazısı desteklenir.');
    laneEnd[lane]=end;
    events.push({ilk:start,son:end,metin:s.metin,tur:'ekran',lane});
  }
  for(const e of events)if(/[\x00-\x08\x0b-\x1f\x7f]/.test(e.metin))
    throw new AracHatasi('METIN_GECERSIZ','Metin desteklenmeyen kontrol karakteri içeriyor.');
  return events;
}
