"""Yalnızca font ölçümü/kelime sarma; istek metni kod veya filtre olarak yorumlanmaz."""
import json,sys
from PIL import ImageFont
FONT='/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf'
def layout(event):
    text=event['metin']
    is_sub=event['tur']=='altyazi'
    initial=66 if is_sub else 60
    line_gap=12 if is_sub else 10
    aktif_set=set(event.get('aktif_kelimeler') or [])
    for size in range(initial,35,-1):
        font=ImageFont.truetype(FONT,size)
        lines=[]
        line_words=[]
        ok=True
        for paragraph in text.split('\n'):
            line=''
            words_in_line=[]
            for word in paragraph.split():
                if font.getlength(word)>900:
                    ok=False;break
                candidate=(line+' '+word).strip()
                if line and font.getlength(candidate)>900:
                    lines.append(line);line_words.append(words_in_line)
                    line=word;words_in_line=[word]
                else:
                    line=candidate;words_in_line.append(word)
            lines.append(line);line_words.append(words_in_line)
            if not ok:break
        if ok and len(lines)<=3:
            base_y=1520 if is_sub else 220+event['lane']*240
            total_words=sum(len(w) for w in line_words)
            parcalar=[]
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
                            'y':int(cur_y),
                            'aktif':wi in aktif_set,
                        })
                        cur_x+=font.getlength(w)
                        wi+=1
            res={'text':'\n'.join(lines),'font':size,'satir':len(lines),
                 'genislik':max((font.getlength(line) for line in lines),default=0),
                 'y':base_y}
            if parcalar:res['parcalar']=parcalar
            return res
    raise ValueError('METIN_SINIRI')
try:
    print(json.dumps([layout(e) for e in json.load(sys.stdin)],ensure_ascii=False))
except (ValueError,KeyError):
    sys.exit(2)
