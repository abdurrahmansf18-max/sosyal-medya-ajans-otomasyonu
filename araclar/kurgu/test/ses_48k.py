"""Tam bant 48 kHz PCM karşılaştırması; dinleme yapıldığı iddia edilmez."""
import array,hashlib,json,math,subprocess,sys,wave,os
from pathlib import Path
root=Path(os.getenv('B3_KANIT_KLASORU','veri/b3-kanit'))
reference=Path(sys.argv[1])
output=Path(sys.argv[2])
signals=[]
for name,path in [('referans',reference),('cikti',output)]:
    target=root/('ses-'+name+'-48k.wav')
    subprocess.run(['ffmpeg','-v','error','-i',str(path),'-map','0:a:0','-vn',
        '-ac','1','-ar','48000','-c:a','pcm_s16le','-y',str(target)],check=True,timeout=30)
    with wave.open(str(target),'rb') as f:
        assert f.getframerate()==48000 and f.getnchannels()==1
        data=f.readframes(f.getnframes())
    a=array.array('h');a.frombytes(data);signals.append(a)
a,b=signals
n=min(len(a),len(b))
dot=sum(x*y for x,y in zip(a,b))
ea=sum(x*x for x in a[:n]);eb=sum(y*y for y in b[:n])
gain=dot/max(1,eb)
noise=sum((x-gain*y)**2 for x,y in zip(a,b))
direct=sum((x-y)**2 for x,y in zip(a,b))
result={'ornekleme_hz':48000,'referans_ornek':len(a),'cikti_ornek':len(b),
    'referans_sure':len(a)/48000,'cikti_sure':len(b)/48000,
    'sure_farki':abs(len(a)-len(b))/48000,
    'korelasyon':dot/math.sqrt(max(1,ea*eb)),
    'snr_db':10*math.log10(max(1,ea)/max(1e-30,noise)),
    'dogrudan_snr_db':10*math.log10(max(1,ea)/max(1,direct)),
    'kazanc':gain,'dinleme_yapildi':False}
(root/'ses-48k-karsilastirma.json').write_text(json.dumps(result,indent=2))
print(json.dumps(result,indent=2))
assert result['sure_farki']<=.1
assert result['korelasyon']>.99
assert result['dogrudan_snr_db']>20
