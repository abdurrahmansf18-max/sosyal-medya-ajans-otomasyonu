import io
import json
import time

from PIL import Image, ImageOps, UnidentifiedImageError

from app import providers
from app.core import AracHatasi, atomik_yaz, dogrula, yollar

Image.MAX_IMAGE_PIXELS = 16_777_216


def uret(istek, mod, ilerle):
    baslangic = time.monotonic()
    klasor, hedef = yollar(istek)
    w, h = istek["genislik"], istek["yukseklik"]
    if w * h > Image.MAX_IMAGE_PIXELS or max(w, h) > 8192:
        raise AracHatasi("BOYUT_SINIRI", "Çıktı en çok 16 megapiksel ve kenar başına 8192 piksel olabilir.")
    veri, uretici = providers.sec(mod)(istek, ilerle)
    try:
        with Image.open(io.BytesIO(veri)) as img:
            if img.width * img.height > Image.MAX_IMAGE_PIXELS:
                raise AracHatasi("GECERSIZ_GORSEL", "Kaynak görsel 16 megapiksel sınırını aşıyor.")
            img.load()
            if mod == "sahte":
                if img.format != "PNG":
                    raise AracHatasi("GECERSIZ_GORSEL", "Resmî örnek PNG olmalı.")
                w, h = img.size  # Kopyanın baytları ve gerçek metaverisi korunur.
            else:
                sonuc_img = ImageOps.fit(ImageOps.exif_transpose(img).convert("RGB"), (w, h), method=Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                sonuc_img.save(buf, format="PNG")
                veri = buf.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise AracHatasi("GECERSIZ_GORSEL", "Sağlayıcının görseli okunamadı veya güvenli boyut sınırını aştı.") from None
    sonuc = {"dosya": hedef.relative_to(klasor).as_posix(), "genislik": w, "yukseklik": h,
             "tur": "gorsel", "uretici": uretici, "uretim_suresi_sn": round(time.monotonic() - baslangic, 3)}
    dogrula("gorsel-sonucu", sonuc)
    ilerle(0.9)
    atomik_yaz(hedef, veri)
    atomik_yaz(type(hedef)(str(hedef) + ".json"), (json.dumps(sonuc, ensure_ascii=False, indent=2) + "\n").encode())
    return sonuc
