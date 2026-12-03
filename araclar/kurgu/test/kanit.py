"""Gerçek FFmpeg/Pillow kabul kanıtları. Üretim kodu bu betiğe bağlı değildir."""
import array,json,math,subprocess,sys,os
from pathlib import Path
from PIL import Image,ImageFont,ImageDraw
ROOT=Path(os.getenv('B3_KANIT_KLASORU','veri/b3-kanit'))
def run(args,**kwargs):
    result=subprocess.run(args,capture_output=True,**kwargs)
    if result.returncode:
        print(result.stderr.decode(errors='replace') if isinstance(result.stderr,bytes) else result.stderr,file=sys.stderr)
        result.check_returncode()
    return result
def audio_compare(reference,output):
    def decode(path):
        data=run(['ffmpeg','-v','error','-i',str(path),'-map','0:a:0','-vn','-ac','1','-ar','8000','-f','f32le','-']).stdout
        a=array.array('f');a.frombytes(data);return a
    a,b=decode(reference),decode(output)
    n=min(len(a),len(b))
    aa=a[:n];bb=b[:n]
    dot=sum(x*y for x,y in zip(aa,bb));ea=sum(x*x for x in aa);eb=sum(y*y for y in bb)
    corr=dot/math.sqrt(max(ea*eb,1e-30))
    gain=dot/max(eb,1e-30)
    noise=sum((x-gain*y)**2 for x,y in zip(aa,bb))
    snr=10*math.log10(max(ea,1e-30)/max(noise,1e-30))
    da=list(a[::8]);db=list(b[::8])
    def lag_corr(lag):
        start=max(0,lag);stop=min(len(da),len(db)+lag)
        x=da[start:stop];y=db[start-lag:stop-lag]
        xy=sum(i*j for i,j in zip(x,y));xx=sum(i*i for i in x);yy=sum(j*j for j in y)
        return xy/math.sqrt(max(xx*yy,1e-30))
    best=max(range(-100,101),key=lag_corr)
    blocks=[]
    for start in range(0,n-7999,8000):
        x=aa[start:start+8000];y=bb[start:start+8000]
        xx=sum(i*i for i in x);yy=sum(j*j for j in y)
        if xx>0.00001:blocks.append(sum(i*j for i,j in zip(x,y))/math.sqrt(max(xx*yy,1e-30)))
    def amplitude(freq):
        samples=b[8000:16000]
        re=sum(x*math.cos(2*math.pi*freq*i/8000) for i,x in enumerate(samples))
        im=sum(x*math.sin(2*math.pi*freq*i/8000) for i,x in enumerate(samples))
        return math.sqrt(re*re+im*im)/max(1,len(samples))
    return {'referans_cozulmus_sure':len(a)/8000,'cikti_cozulmus_sure':len(b)/8000,
            'sure_farki':abs(len(a)-len(b))/8000,'korelasyon':corr,'snr_db':snr,
            'en_iyi_kayma_ms':best,'en_dusuk_bir_saniye_korelasyonu':min(blocks,default=1),
            'genlik_440hz':amplitude(440),'genlik_1000hz':amplitude(1000),'dinleme_yapildi':False}
def frame(path,time,target):
    run(['ffmpeg','-v','error','-ss',str(time),'-i',str(path),'-frames:v','1','-y',str(target)])
    return Image.open(target).convert('RGB')
def white_bbox(image):
    points=[]
    # Sentetik kırmızı zemin üzerindeki beyaz daire.
    for y in range(image.height):
        for x in range(image.width):
            r,g,b=image.getpixel((x,y))
            if min(r,g,b)>220:points.append((x,y))
    if not points:return None
    xs,ys=zip(*points);return [min(xs),min(ys),max(xs),max(ys)]
def official(path):
    folder=ROOT/'kareler';folder.mkdir(parents=True,exist_ok=True)
    times={'2':2,'7':7,'11':11,'15-5':15.5,'gecis-1':5.2,'gecis-2':10.2,
        'milimetrenin':1.6,'disliyi':1.1,'hassaslikla':2.9,'yerlestiriyor':3.6,
        'Sirri':5.4,'kucuk':6.9,'dort':7.5,'guclu':14.3}
    images={name:frame(path,t,folder/(name+'.png')) for name,t in times.items()}
    # Kanıtın tamamı ayrıca PNG olarak korunur; bu panel yalnızca inceleme için crop.
    words=['milimetrenin','disliyi','hassaslikla','yerlestiriyor','Sirri','kucuk','dort','guclu']
    panel=Image.new('RGB',(1080,len(words)*260),(245,245,245))
    draw=ImageDraw.Draw(panel);font=ImageFont.truetype('/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf',28)
    for i,name in enumerate(words):
        draw.text((20,i*260+5),name+' / t='+str(times[name]),font=font,fill='black')
        panel.paste(images[name].crop((0,1480,1080,1700)),(0,i*260+40))
    panel.save(folder/'kelime-paneli.png')
    zoom={}
    for name in ['11','15-5']:
        im=images[name]
        ys=[]
        for y in range(100,1400):
            for x in range(0,1080,2):
                r,g,b=im.getpixel((x,y))
                if r>190 and 70<g<210 and b<90:ys.append(y)
        zoom[name]={'turuncu_bant_yuksekligi':max(ys)-min(ys)+1}
    zoom['oran']=zoom['15-5']['turuncu_bant_yuksekligi']/zoom['11']['turuncu_bant_yuksekligi']
    (ROOT/'yakinlastirma.json').write_text(json.dumps(zoom,indent=2))
    result=audio_compare(os.getenv('B3_REFERANS_SES','veri/calistirmalar/2026-12-04-1/ses/anlatim.mp3'),path)
    (ROOT/'ses-karsilastirma.json').write_text(json.dumps(result,indent=2))
    print(json.dumps({'ses':result,'zoom':zoom},indent=2))
if __name__=='__main__':
    if sys.argv[1]=='audio':
        result=audio_compare(sys.argv[2],sys.argv[3]);print(json.dumps(result))
        if len(sys.argv)>4:Path(sys.argv[4]).write_text(json.dumps(result,indent=2))
    elif sys.argv[1]=='official':official(sys.argv[2])
    elif sys.argv[1]=='fixtures':
        folder=Path(sys.argv[2]);folder.mkdir(parents=True,exist_ok=True)
        for name,color in [('red','red'),('blue','blue'),('green','green')]:
            run(['ffmpeg','-v','error','-f','lavfi','-i','color=c='+color+':s=160x90','-frames:v','1','-y',str(folder/(name+'.png'))])
        im=Image.new('RGB',(200,100),'red');draw=ImageDraw.Draw(im);draw.ellipse((90,40,110,60),fill='white');im.save(folder/'circle.png')
        run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=size=160x90:rate=12','-f','lavfi',
             '-i','sine=frequency=1000:sample_rate=48000','-t','1','-c:v','libx264','-pix_fmt','yuv420p',
             '-c:a','aac','-y',str(folder/'motion.mp4')])
        for duration in [3,6]:
            run(['ffmpeg','-v','error','-f','lavfi','-i','sine=frequency=440:sample_rate=48000',
                 '-t',str(duration),'-c:a','pcm_s16le','-y',str(folder/('ses-'+str(duration)+'.wav'))])
    elif sys.argv[1]=='pixel':
        path,time=sys.argv[2],float(sys.argv[3])
        data=run(['ffmpeg','-v','error','-ss',str(time),'-i',path,'-vf','crop=100:100:490:910,scale=1:1','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-']).stdout
        print(json.dumps(list(data[:3])))
    elif sys.argv[1]=='bbox':
        path,time,target=sys.argv[2],float(sys.argv[3]),sys.argv[4]
        im=frame(path,time,target)
        # Eşik maskesinin bbox'ı Pillow C kodunda hesaplanır.
        mask=im.point(lambda x:255 if x>220 else 0)
        r,g,b=mask.split()
        import PIL.ImageChops
        box=PIL.ImageChops.multiply(PIL.ImageChops.multiply(r,g),b).getbbox()
        print(json.dumps(box))
