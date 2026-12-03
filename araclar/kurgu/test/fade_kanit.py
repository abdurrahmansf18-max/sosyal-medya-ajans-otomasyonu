"""Gerçek kare renk rampaları: kaynak zamanı ve blend sayısal doğrulaması."""
import json, subprocess, sys, shutil
from pathlib import Path
from PIL import Image, ImageStat

def run(args):
    return subprocess.run(args,check=True,capture_output=True).stdout

def fixtures(root,duration):
    root.mkdir(parents=True,exist_ok=True)
    marker='between(X,2*N,2*N+1)'
    for name,color,length in [('a',["50+N","0","0"],duration),('b',["0","0","50+N"],3)]:
        expr=':'.join(f"{channel}='if({marker},255,{value})'" for channel,value in zip('rgb',color))
        run(['ffmpeg','-v','error','-f','lavfi','-i','nullsrc=s=320x96:r=30,geq='+expr,
             '-t',str(length),'-c:v','libx264','-crf','0','-pix_fmt','yuv420p','-y',str(root/(name+'.mp4'))])

def sample(path,index,target):
    run(['ffmpeg','-v','error','-i',str(path),'-vf',f'select=eq(n\,{index})',
         '-frames:v','1','-y',str(target)])
    im=Image.open(target).convert('RGB')
    cx,cy=im.width//2,im.height//2
    return ImageStat.Stat(im.crop((cx-10,cy-10,cx+10,cy+10))).mean

def verify(root,output,proof,duration):
    proof.mkdir(parents=True,exist_ok=True)
    identities={}
    for name,length in [('a',duration),('b',3)]:
        shutil.copyfile(root/(name+'.mp4'),proof/('kaynak-'+name+'.mp4'))
        hashes=run(['ffmpeg','-v','error','-i',str(root/(name+'.mp4')),'-f','framemd5','-']).decode()
        (proof/('kaynak-'+name+'.framemd5')).write_text(hashes)
        values=[line.split(',')[-1].strip() for line in hashes.splitlines() if not line.startswith('#')]
        assert len(values)==round(length*30) and len(set(values))==len(values), 'Kaynak kareleri ayırt edilemiyor'
        identities[name]={'kare':len(values),'benzersiz':len(set(values))}
    rows=[]
    for f in [87,89,90,93,96,99,102,105]:
        alpha=min(1,max(0,(f-90)/12))
        ai=min(f,round(duration*30)-1)
        bi=max(0,f-90)
        a=sample(root/'a.mp4',ai,proof/f'kaynak-a-{ai}.png')
        b=sample(root/'b.mp4',bi,proof/f'kaynak-b-{bi}.png')
        actual=sample(output,f,proof/f'cikti-{f}.png')
        expected=[(1-alpha)*x+alpha*y for x,y in zip(a,b)]
        error=max(abs(x-y) for x,y in zip(actual,expected))
        rows.append({'cikti_kare':f,'zaman':f/30,'a_kaynak_kare':ai,'b_kaynak_kare':bi,
                     'blend':alpha,'beklenen_rgb':expected,'olculen_rgb':actual,'en_buyuk_hata':error})
    result={'kaynak_kimlikleri':identities,'satirlar':rows,'en_buyuk_hata':max(r['en_buyuk_hata'] for r in rows),
            'blend_var':any(0<r['blend']<1 and r['olculen_rgb'][0]>15 and r['olculen_rgb'][2]>10 for r in rows)}
    (proof/'sureklilik.json').write_text(json.dumps(result,indent=2))
    print(json.dumps(result))
    assert result['en_buyuk_hata']<=6, 'Kaynak zaman sırası veya blend yanlış; başa sarma olabilir'
    assert result['blend_var'], 'Gerçek iki kaynak karışımı yok'

if sys.argv[1]=='fixtures':fixtures(Path(sys.argv[2]),float(sys.argv[3]))
else:verify(Path(sys.argv[2]),Path(sys.argv[3]),Path(sys.argv[4]),float(sys.argv[5]))
