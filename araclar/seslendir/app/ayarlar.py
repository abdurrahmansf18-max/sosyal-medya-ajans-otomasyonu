"""ayarlar.json → seslendir.saglayici okuması. Okunamazsa güvenli varsayılan: sahte."""
import json
import os
from pathlib import Path

SAGLAYICILAR = ("edge-tts", "elevenlabs", "azure", "cevrimdisi", "sahte")

# /saglik → mod. Sözleşme ("/saglik → mod değeri"): ağır modelli olmayan araçlar
# sahte moddaysa "sahte", değilse "yok" yazar.
SAGLIK_MODU = {"edge-tts": "yok", "elevenlabs": "yok", "azure": "yok", "cevrimdisi": "yok", "sahte": "sahte"}


def ayarlar_dosyasi(klasor: Path | None = None) -> Path:
    """Videoya özel ayar (<çalıştırma klasörü>/ayarlar.json) varsa o, yoksa genel ayarlar (sözleşme → "Videoya özel ayar")."""
    if klasor and (klasor / "ayarlar.json").is_file():
        return klasor / "ayarlar.json"
    return Path(os.environ.get("AYARLAR_DOSYASI", "/app/ayarlar.json"))


def saglayici(klasor: Path | None = None) -> str:
    """Her istekte yeniden okunur; böylece panelden yapılan değişiklik hemen geçerli olur."""
    try:
        deger = json.loads(ayarlar_dosyasi(klasor).read_text(encoding="utf-8"))["seslendir"]["saglayici"]
    except (OSError, ValueError, KeyError, TypeError):
        return "sahte"
    return deger if deger in SAGLAYICILAR else "sahte"


def elevenlabs_ayari(klasor: Path | None = None) -> dict:
    """seslendir.elevenlabs (isteğe bağlı): model, emel_ses_id, ahmet_ses_id."""
    try:
        deger = json.loads(ayarlar_dosyasi(klasor).read_text(encoding="utf-8"))["seslendir"].get("elevenlabs")
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return {}
    return deger if isinstance(deger, dict) else {}


def saglik_modu() -> str:
    return SAGLIK_MODU[saglayici()]
