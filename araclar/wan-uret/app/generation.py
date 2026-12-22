import json
import logging
import tempfile
import time
from pathlib import Path

from app import media, providers
from app.core import AracHatasi, atomik_yaz, dogrula, yollar, girdi_gorseli

log = logging.getLogger("uvicorn.error")

def _uret_ve_olc(istek, ayar, gorsel, gecici, ilerle):
    kaynak, uretici = providers.sec(ayar["mod"])(istek, ayar, gorsel, gecici, ilerle)
    if ayar["mod"] == "sahte":
        return kaynak, uretici, media.olc(kaynak)
    son = gecici / "son.mp4"
    meta = media.normallestir(kaynak, son, istek["sure"], minimum=2 if ayar["mod"] == "uzak" else 0)
    return son, uretici, meta

def _higgsfield_veya_yerel(istek, ayar, gorsel, gecici, ilerle):
    """Higgsfield kullanılamazsa iş durmaz: ücretsiz yerel modelle üretilir, neden sonuca yazılır."""
    try:
        return *_uret_ve_olc(istek, ayar, gorsel, gecici, ilerle), None
    except AracHatasi as e:
        if e.kod == "GORSEL_GECERSIZ":  # girdi hatası; yerel model de aynı görseli açamaz
            raise
        neden = e
    except Exception:
        # Ayrıntı sır içerebilir; loga ve yanıta taşınmaz.
        neden = AracHatasi("HIGGSFIELD_HATASI", "Higgsfield üretiminde beklenmeyen bir hata oluştu.")
    log.warning("Higgsfield kullanılamadı (%s); yerel modelle devam ediliyor", neden.kod)
    try:
        sonuc = _uret_ve_olc(istek, dict(ayar, mod="yerel"), gorsel, gecici, ilerle)
    except AracHatasi as e:
        raise AracHatasi(e.kod, f"Higgsfield kullanılamadı ({neden.mesaj}) ve yerel modele dönülemedi: {e.mesaj}") from None
    return *sonuc, {"istenen": "higgsfield", "kod": neden.kod,
                    "mesaj": f"Higgsfield yerine yerel model kullanıldı: {neden.mesaj}"}

def uret(istek, ayar, ilerle):
    baslangic = time.monotonic()
    klasor, hedef = yollar(istek)
    # Sahte mod dahil bütün modlarda önce varlık ve yol güvenliği kontrol edilir.
    with girdi_gorseli(klasor, istek.get("baslangic_gorseli")) as gorsel:
        with tempfile.TemporaryDirectory(prefix="wan-is-") as tmp:
            gecici = Path(tmp)
            yedek = None
            if ayar["mod"] == "higgsfield":
                kaynak, uretici, meta, yedek = _higgsfield_veya_yerel(istek, ayar, gorsel, gecici, ilerle)
            else:
                kaynak, uretici, meta = _uret_ve_olc(istek, ayar, gorsel, gecici, ilerle)
            sonuc = {"dosya": hedef.relative_to(klasor).as_posix(), "tur": "video", "uretici": uretici,
                **{k: meta[k] for k in ("genislik", "yukseklik", "sure", "fps")},
                "uretim_suresi_sn": round(time.monotonic() - baslangic, 3),
                **({"yedek": yedek} if yedek else {})}
            dogrula("video-sonucu", sonuc)
            ilerle(0.95)
            with kaynak.open("rb") as f:
                atomik_yaz(hedef, f)
            atomik_yaz(Path(str(hedef) + ".json"), (json.dumps(sonuc, ensure_ascii=False, indent=2) + "\n").encode())
            return sonuc
