"""ayarlar.json → seslendir.saglayici okuması. Okunamazsa güvenli varsayılan: sahte."""
import json
import os
from pathlib import Path

SAGLAYICILAR = ("edge-tts", "azure", "cevrimdisi", "sahte")

# /saglik → mod. Sözleşme ("/saglik → mod değeri"): ağır modelli olmayan araçlar
# sahte moddaysa "sahte", değilse "yok" yazar.
SAGLIK_MODU = {"edge-tts": "yok", "azure": "yok", "cevrimdisi": "yok", "sahte": "sahte"}


def ayarlar_dosyasi() -> Path:
    return Path(os.environ.get("AYARLAR_DOSYASI", "/app/ayarlar.json"))


def saglayici() -> str:
    """Her istekte yeniden okunur; böylece panelden yapılan değişiklik hemen geçerli olur."""
    try:
        deger = json.loads(ayarlar_dosyasi().read_text(encoding="utf-8"))["seslendir"]["saglayici"]
    except (OSError, ValueError, KeyError, TypeError):
        return "sahte"
    return deger if deger in SAGLAYICILAR else "sahte"


def saglik_modu() -> str:
    return SAGLIK_MODU[saglayici()]
