"""Ortak sözleşme, ayarlar ve güvenli dosya işlemleri."""
import json
import os
import uuid
from functools import lru_cache
from pathlib import Path, PurePosixPath

from jsonschema import Draft202012Validator, FormatChecker


class AracHatasi(Exception):
    def __init__(self, kod, mesaj):
        self.kod, self.mesaj = kod, mesaj
        super().__init__(kod)


def sozlesme():
    return Path(os.getenv("SOZLESME_KLASORU", "/app/sozlesme"))


@lru_cache
def validator(ad):
    return Draft202012Validator(
        json.loads((sozlesme() / "semalar" / f"{ad}.schema.json").read_text("utf-8")),
        format_checker=FormatChecker(),
    )


def dogrula(ad, veri):
    validator(ad).validate(veri)


def ayar_dosyasi(calistirma_klasoru=None):
    """Videoya özel ayar (<calistirma_klasoru>/ayarlar.json) varsa o, yoksa genel ayarlar (sözleşme → "Videoya özel ayar")."""
    if calistirma_klasoru:
        ozel = Path.cwd() / goreli(calistirma_klasoru) / "ayarlar.json"
        if ozel.is_file():
            return ozel
    return Path(os.getenv("AYARLAR_DOSYASI", "/app/ayarlar.json"))


def etkin_mod(calistirma_klasoru=None):
    dosya = ayar_dosyasi(calistirma_klasoru)
    try:
        ayarlar = json.loads(dosya.read_text("utf-8-sig"))
        dogrula("ayarlar", ayarlar)
        return ayarlar["gorsel_uret"]["mod"]
    except Exception:
        raise AracHatasi("AYARLAR_GECERSIZ", "Ayar dosyası okunamadı veya ortak şemaya uymuyor.") from None


def goreli(yol):
    p = PurePosixPath(yol)
    if p.is_absolute() or "\\" in yol or ":" in yol or "\x00" in yol or any(x in ("", ".", "..") for x in yol.split("/")):
        raise AracHatasi("GECERSIZ_YOL", "Yol mutlak, boş veya üst dizin bileşeni içeremez.")
    return p


def yollar(istek):
    cal = goreli(istek["calistirma_klasoru"])
    if len(cal.parts) < 3 or cal.parts[:2] != ("veri", "calistirmalar"):
        raise AracHatasi("GECERSIZ_YOL", "Çalıştırma klasörü veri/calistirmalar/ altında olmalı.")
    klasor = Path.cwd() / cal
    cikti = goreli(istek["cikti_dosyasi"])
    hedef = (Path.cwd() / cikti) if cikti.parts[0] == "veri" else klasor / cikti
    if not hedef.is_relative_to(klasor) or hedef.suffix.lower() != ".png":
        raise AracHatasi("GECERSIZ_YOL", "PNG çıktısı ilgili çalıştırma klasörü içinde olmalı.")
    for p in (hedef, *hedef.parents, Path(str(hedef) + ".json")):
        if p.is_symlink():
            raise AracHatasi("GECERSIZ_YOL", "Sembolik bağlantı üzerinden çıktı yazılamaz.")
    return klasor, hedef


def atomik_yaz(yol, veri):
    """Dizinleri no-follow ile açar; symlink değiştirme yarışında da dışarı yazmaz."""
    fd = None
    gecici = "." + uuid.uuid4().hex + ".tmp"
    try:
        fd = os.open(Path.cwd(), os.O_RDONLY | os.O_DIRECTORY)
        for parca in yol.parent.relative_to(Path.cwd()).parts:
            try:
                os.mkdir(parca, dir_fd=fd)
            except FileExistsError:
                pass
            yeni = os.open(parca, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = yeni
        out = os.open(gecici, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o664, dir_fd=fd)
        with os.fdopen(out, "wb") as f:
            f.write(veri)
            f.flush()
            os.fsync(f.fileno())
        os.replace(gecici, yol.name, src_dir_fd=fd, dst_dir_fd=fd)
        os.fsync(fd)
    except OSError:
        raise AracHatasi("DOSYA_YAZILAMADI", "Çıktı güvenli biçimde yazılamadı; yol ve izinleri kontrol edin.") from None
    finally:
        if fd is not None:
            try:
                os.unlink(gecici, dir_fd=fd)
            except FileNotFoundError:
                pass
            os.close(fd)
