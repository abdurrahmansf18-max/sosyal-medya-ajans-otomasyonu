"""Yol çözme (veri/ dışına çıkılmaz) ve atomik yazma."""
import os
import uuid
from pathlib import Path

from .hatalar import AracHatasi


def veri_koku() -> Path:
    # Sözleşme: çalışma dizini /app, veri klasörü /app/veri; "veri/..." yolları buna göre çözülür.
    return (Path.cwd() / "veri").resolve()


def calistirma_klasoru(yol: str) -> Path:
    klasor = (Path.cwd() / yol).resolve()
    if not klasor.is_relative_to(veri_koku()):
        raise AracHatasi("GECERSIZ_YOL", f"calistirma_klasoru veri/ klasörünün içinde olmalı: {yol}")
    return klasor


def cikti_yolu(klasor: Path, goreli: str) -> Path:
    yol = (klasor / goreli).resolve()
    if not yol.is_relative_to(klasor):
        raise AracHatasi("GECERSIZ_YOL", f"cikti_dosyasi çalıştırma klasörünün içinde olmalı: {goreli}")
    if yol.suffix.lower() != ".mp3":
        raise AracHatasi("GECERSIZ_YOL", f"cikti_dosyasi .mp3 uzantılı olmalı: {goreli}")
    return yol


def atomik_yaz(yol: Path, veri: bytes) -> None:
    """Önce geçici dosyaya yazar, sonra yeniden adlandırır; okuyan yarım dosya görmez."""
    yol.parent.mkdir(parents=True, exist_ok=True)
    gecici = yol.with_name(f".{yol.name}.{uuid.uuid4().hex}.tmp")
    try:
        with open(gecici, "wb") as f:
            f.write(veri)
            f.flush()
            os.fsync(f.fileno())
        os.replace(gecici, yol)
    except OSError as e:
        gecici.unlink(missing_ok=True)
        raise AracHatasi("DOSYA_YAZILAMADI", f"{yol.name} yazılamadı: {e.strerror or e}") from e
