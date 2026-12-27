"""Yalnızca font ölçümü/kelime sarma; istek metni kod veya filtre olarak yorumlanmaz."""
import json,sys
from pathlib import Path
from PIL import ImageFont
FONT=str(Path(__file__).resolve().parent.parent/'yazi-tipi/Montserrat-ExtraBold.ttf')
GENISLIK=900
def tepe(font,text):
    """Yazının en üst noktasının satır çizgisine uzaklığı (piksel)."""
    return -font.getbbox(text,anchor='ls')[1]
def sar(font,words,limit):
    """Açgözlü sarma: satıra sığan kelimeleri ekler; (satır, kelimeler) listesi döner."""
    lines=[];line='';ws=[]
    for word in words:
        candidate=(line+' '+word).strip()
        if line and font.getlength(candidate)>limit:
            lines.append((line,ws));line=word;ws=[word]
        else:
            line=candidate;ws.append(word)
    lines.append((line,ws))
    return lines
def dengeli_sar(font,words):
    """Aynı satır sayısını veren en dar genişlikle sarar: satırlar yakın uzunlukta olur,
    ikinci satırda tek kelime kalmaz ("Bardakta renksiz, denizde / mavi?" yerine
    "Bardakta renksiz, / denizde mavi?")."""
    lines=sar(font,words,GENISLIK)
    if len(lines)<2:return lines
    lo=int(max(font.getlength(w) for w in words)) if words else 0
    hi=GENISLIK
    while lo<hi:
        mid=(lo+hi)//2
        if len(sar(font,words,mid))<=len(lines):hi=mid
        else:lo=mid+1
    return sar(font,words,hi)
def ortala(font,lines):
    """drawtext çok satırlı yazıyı sola yaslar; kısa satırların başına ince ve kıl boşluk
    (U+2009, U+200A) eklenerek her satır kutunun ortasına gelir. Kutu en uzun satır kadar kalır."""
    if len(lines)<2:return lines
    ince,kil=font.getlength('\u2009'),font.getlength('\u200a')
    enuzun=max(font.getlength(l) for l in lines)
    sonuc=[]
    for l in lines:
        hedef=(enuzun-font.getlength(l))/2
        secim=min(((max(0,round((hedef-b*kil)/ince)),b) for b in range(4)),
                  key=lambda ab:abs(ab[0]*ince+ab[1]*kil-hedef))
        sonuc.append('\u2009'*secim[0]+'\u200a'*secim[1]+l)
    return sonuc
def layout(event):
    text=event['metin']
    is_sub=event['tur']=='altyazi'
    initial=66 if is_sub else 60
    line_gap=16 if is_sub else 10
    aktif_set=set(event.get('aktif_kelimeler') or [])
    for size in range(initial,35,-1):
        font=ImageFont.truetype(FONT,size)
        lines=[]
        line_words=[]
        ok=True
        for paragraph in text.split('\n'):
            words=paragraph.split()
            if any(font.getlength(word)>GENISLIK for word in words):
                ok=False;break
            for line,ws in dengeli_sar(font,words):
                lines.append(line);line_words.append(ws)
        if ok and len(lines)<=3:
            base_y=1520 if is_sub else 220+event['lane']*240
            total_words=sum(len(w) for w in line_words)
            parcalar=[]
            # drawtext y'yi yazının en üst noktasına koyar; "su" ile "İki" aynı satır çizgisinde dursun
            satir_y=lambda yazi,y:int(y+tepe(font,'l')-tepe(font,yazi))
            if is_sub and total_words>=2 and aktif_set:
                wi=0
                space_w=font.getlength(' ')
                for li,(ln,ws) in enumerate(zip(lines,line_words)):
                    ln_w=font.getlength(ln)
                    cur_x=(1080.0-ln_w)/2.0
                    cur_y=base_y+li*(size+line_gap)
                    for idx,w in enumerate(ws):
                        if idx>0:cur_x+=space_w
                        parcalar.append({
                            'text':w,
                            'x':int(round(cur_x)),
                            'y':satir_y(w,cur_y),
                            'aktif':wi in aktif_set,
                        })
                        cur_x+=font.getlength(w)
                        wi+=1
            res={'text':'\n'.join(ortala(font,lines)),'font':size,'satir':len(lines),
                 'genislik':max((font.getlength(line) for line in lines),default=0),
                 'y':satir_y(lines[0],base_y) if is_sub else base_y}
            if parcalar:res['parcalar']=parcalar
            return res
    raise ValueError('METIN_SINIRI')
try:
    print(json.dumps([layout(e) for e in json.load(sys.stdin)],ensure_ascii=False))
except (ValueError,KeyError):
    sys.exit(2)
