"""ffprobe ölçümü ve ffmpeg ile oranı koruyan H.264 normalleştirme."""
import json
import math
import subprocess
from fractions import Fraction
from pathlib import Path

from app.core import AracHatasi

def komut(args, timeout=120):
    try:
        return subprocess.run(args, check=True, capture_output=True, timeout=timeout).stdout
    except subprocess.TimeoutExpired:
        raise AracHatasi("MEDYA_ZAMAN_ASIMI", "Medya ölçümü veya kodlama zaman sınırını aştı.") from None
    except (OSError, subprocess.CalledProcessError):
        raise AracHatasi("MEDYA_HATASI", "Video ölçülemedi veya H.264 kodlaması başarısız.") from None

def olc(yol):
    try:
        raw = json.loads(komut(["ffprobe", "-v", "error", "-protocol_whitelist", "file,pipe",
            "-select_streams", "v:0", "-show_entries",
            "stream=width,height,avg_frame_rate,codec_name,duration:format=duration,format_name",
            "-of", "json", str(yol)], 20))
        s = raw["streams"][0]
        fps = float(Fraction(s["avg_frame_rate"]))
        sure = float(s.get("duration", raw["format"]["duration"]))
        if not math.isfinite(sure) or not math.isfinite(fps) or sure <= 0 or fps <= 0:
            raise ValueError()
        if s["width"] <= 0 or s["height"] <= 0 or s["width"] * s["height"] > 16777216:
            raise ValueError()
        return {"genislik": s["width"], "yukseklik": s["height"], "fps": fps,
                "sure": sure, "codec": s["codec_name"], "format": raw["format"]["format_name"]}
    except (ValueError, KeyError, IndexError, TypeError, ZeroDivisionError):
        raise AracHatasi("MEDYA_HATASI", "Video geçerli süre, boyut ve kare hızı taşımıyor.") from None

def normallestir(kaynak, hedef, sure, minimum=2):
    if sure < minimum:
        raise AracHatasi("UZAK_SURE_DESTEKLENMIYOR", "Gerçek üretim en az 2 saniye ister.")
    once = olc(kaynak)
    if once["sure"] < minimum:
        raise AracHatasi("VIDEO_COK_KISA", "Sağlayıcı 2 saniyeden kısa video döndürdü.")
    # Kare/ses uzatma yok; kısa gerçek sonuç kısa kalır. Kareler orantılı küçültülüp kırpılır.
    komut(["ffmpeg", "-nostdin", "-v", "error", "-y", "-protocol_whitelist", "file,pipe",
        "-i", str(kaynak), "-map", "0:v:0", "-an", "-t", str(sure),
        "-vf", "scale=704:1280:force_original_aspect_ratio=increase,crop=704:1280,setsar=1,fps=24",
        "-c:v", "libx264", "-preset", "fast", "-crf", "20", "-pix_fmt", "yuv420p",
        "-threads", "2", "-movflags", "+faststart", str(hedef)], 180)
    meta = olc(hedef)
    if (meta["codec"] != "h264" or "mp4" not in meta["format"]
        or not 0.54 <= meta["genislik"] / meta["yukseklik"] <= 0.58
        or not minimum <= meta["sure"] <= sure + 0.2):
        raise AracHatasi("VIDEO_SOZLESME_HATASI", "Gerçek çıktı codec, dikey oran veya süre koşulunu sağlamadı.")
    return meta
