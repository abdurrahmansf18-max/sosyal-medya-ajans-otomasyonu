"""Sağlayıcı modülü yalnızca seçildiğinde yüklenir; GPU paketleri isteğe bağlıdır."""
import importlib
import os
import re

from app.core import AracHatasi


def sec(mod):
    ad = {"sahte": "sahte", "yerel": "yerel", "uzak": os.getenv("UZAK_SAGLAYICI", "cloudflare")}[mod]
    if not re.fullmatch(r"[a-z][a-z0-9_]*", ad):
        raise AracHatasi("SAGLAYICI_YOK", "Geçersiz sağlayıcı adı.")
    try:
        return importlib.import_module(f"app.providers.{ad}").uret
    except ImportError:
        raise AracHatasi("SAGLAYICI_YOK", "Seçilen sağlayıcı yüklenemedi.") from None
