"""Kullanıcının bağladığı hesabın anahtarı: önce panelin yazdığı gizli/.env, yoksa ortam (kökteki .env).

Dosya her çağrıda yeniden okunur; panelden girilen anahtar yeniden başlatmadan geçerli olur.
"""
import os
import re
from pathlib import Path

# Başlığa yazılabilir ASCII. Uymayan değer HTTP kitaplığına verilmez: onun hata iletisi değeri içerebilir.
GECERLI = re.compile(r"[!-~]{8,256}")


def gizli_dosyasi() -> Path:
    return Path(os.environ.get("GIZLI_DOSYASI", "/app/gizli/.env"))


def _dosyadan(ad: str) -> str:
    try:
        satirlar = gizli_dosyasi().read_text(encoding="utf-8").splitlines()
    except (OSError, ValueError):
        return ""
    for satir in satirlar:
        anahtar, ayrac, deger = satir.partition("=")
        if ayrac and anahtar.strip() == ad:
            return deger.strip()
    return ""


def oku(*adlar: str) -> tuple[tuple[str, ...] | None, str | None]:
    """(değerler, kaynak). Adların hepsi aynı kaynakta dolu olmalıdır; değilse (None, None)."""
    for kaynak, bul in (("panel", _dosyadan), ("env", lambda ad: os.environ.get(ad, "").strip())):
        degerler = tuple(bul(ad) for ad in adlar)
        if all(degerler):
            return degerler, kaynak
    return None, None


def durum(saglayici: str, *adlar: str) -> dict:
    """`baglanti` şeması. Anahtarın yalnızca son 4 karakteri gösterilir."""
    degerler, kaynak = oku(*adlar)
    ilk = degerler[0] if degerler else ""
    ipucu = "…" + ilk[-4:] if len(ilk) >= 16 and GECERLI.fullmatch(ilk) else None
    return {"saglayici": saglayici, "bagli": degerler is not None, "kaynak": kaynak, "ipucu": ipucu}
