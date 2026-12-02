"""sozlesme/semalar/ altındaki JSON şemalarıyla doğrulama."""
import json
import os
from functools import lru_cache
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker


def sozlesme_klasoru() -> Path:
    return Path(os.environ.get("SOZLESME_KLASORU", "/app/sozlesme"))


@lru_cache(maxsize=None)
def _dogrulayici(sema_adi: str) -> Draft202012Validator:
    yol = sozlesme_klasoru() / "semalar" / f"{sema_adi}.schema.json"
    sema = json.loads(yol.read_text(encoding="utf-8"))
    return Draft202012Validator(sema, format_checker=FormatChecker())


def dogrula(sema_adi: str, veri) -> list[str]:
    """Hata yoksa boş liste döner (sozlesme/dogrula.py ile aynı kurallar)."""
    return [
        f"{'/'.join(map(str, h.absolute_path)) or '(kök)'}: {h.message}"
        for h in _dogrulayici(sema_adi).iter_errors(veri)
    ]
