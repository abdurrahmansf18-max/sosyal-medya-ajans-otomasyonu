"""Yalnızca font ölçümü/kelime sarma; istek metni kod veya filtre olarak yorumlanmaz."""
import json,sys
from PIL import ImageFont
FONT='/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf'
def layout(event):
    text=event['metin']
    initial=58 if event['tur']=='altyazi' else 64
    for size in range(initial,35,-1):
        font=ImageFont.truetype(FONT,size)
        lines=[]
        ok=True
        for paragraph in text.split('\n'):
            line=''
            for word in paragraph.split():
                if font.getlength(word)>900:
                    ok=False;break
                candidate=(line+' '+word).strip()
                if line and font.getlength(candidate)>900:
                    lines.append(line);line=word
                else:line=candidate
            lines.append(line)
            if not ok:break
        if ok and len(lines)<=3:
            return {'text':'\n'.join(lines),'font':size,'satir':len(lines),
                    'genislik':max((font.getlength(line) for line in lines),default=0),
                    'y':1530 if event['tur']=='altyazi' else 180+event['lane']*270}
    raise ValueError('METIN_SINIRI')
try:
    print(json.dumps([layout(e) for e in json.load(sys.stdin)],ensure_ascii=False))
except (ValueError,KeyError):
    sys.exit(2)
