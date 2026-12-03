import json
import tempfile
import time
from pathlib import Path

from app import media, providers
from app.core import atomik_yaz, dogrula, yollar, girdi_gorseli

def uret(istek, ayar, ilerle):
    baslangic = time.monotonic()
    klasor, hedef = yollar(istek)
    # Sahte mod dahil bütün modlarda önce varlık ve yol güvenliği kontrol edilir.
    with girdi_gorseli(klasor, istek.get("baslangic_gorseli")) as gorsel:
        with tempfile.TemporaryDirectory(prefix="wan-is-") as tmp:
            gecici = Path(tmp)
            kaynak, uretici = providers.sec(ayar["mod"])(istek, ayar, gorsel, gecici, ilerle)
            if ayar["mod"] == "sahte":
                meta = media.olc(kaynak)
            else:
                son = gecici / "son.mp4"
                meta = media.normallestir(kaynak, son, istek["sure"], minimum=2 if ayar["mod"] == "uzak" else 0)
                kaynak = son
            sonuc = {"dosya": hedef.relative_to(klasor).as_posix(), "tur": "video", "uretici": uretici,
                **{k: meta[k] for k in ("genislik", "yukseklik", "sure", "fps")},
                "uretim_suresi_sn": round(time.monotonic() - baslangic, 3)}
            dogrula("video-sonucu", sonuc)
            ilerle(0.95)
            with kaynak.open("rb") as f:
                atomik_yaz(hedef, f)
            atomik_yaz(Path(str(hedef) + ".json"), (json.dumps(sonuc, ensure_ascii=False, indent=2) + "\n").encode())
            return sonuc
