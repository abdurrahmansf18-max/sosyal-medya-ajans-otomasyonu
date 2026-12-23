"""Ortak sözleşme, ayarlar ve güvenli dosya işlemleri."""
import json
import shutil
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


def ayar_oku(calistirma_klasoru=None):
    dosya = ayar_dosyasi(calistirma_klasoru)
    try:
        ayarlar = json_yukle(dosya.read_text("utf-8-sig"))
        dogrula("ayarlar", ayarlar)
        return ayarlar["wan_uret"]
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
    if not hedef.is_relative_to(klasor) or hedef.suffix.lower() != ".mp4":
        raise AracHatasi("GECERSIZ_YOL", "MP4 çıktısı ilgili çalıştırma klasörü içinde olmalı.")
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
            shutil.copyfileobj(veri, f, 1024 * 1024) if hasattr(veri, "read") else f.write(veri)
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
from contextlib import contextmanager
import stat
import tempfile

@contextmanager
def girdi_gorseli(klasor, yol):
    """NOFOLLOW düzenli dosya okuması; üretim hatalarını dosya hatasına dönüştürmez."""
    if yol is None:
        yield None
        return
    p = goreli(yol)
    kaynak = Path.cwd() / p if p.parts[0] == "veri" else klasor / p
    if not kaynak.is_relative_to(klasor):
        raise AracHatasi("GECERSIZ_YOL", "Başlangıç görseli aynı çalıştırma klasörü içinde olmalı.")
    fd = None
    with tempfile.TemporaryDirectory(prefix="wan-gorsel-") as tmp:
        snapshot = Path(tmp) / "gorsel.png"
        try:
            fd = os.open(Path.cwd(), os.O_RDONLY | os.O_DIRECTORY)
            for parca in kaynak.parent.relative_to(Path.cwd()).parts:
                yeni = os.open(parca, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
                os.close(fd)
                fd = yeni
            data_fd = os.open(kaynak.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
            with os.fdopen(data_fd, "rb") as f:
                info = os.fstat(f.fileno())
                if not stat.S_ISREG(info.st_mode) or info.st_size > 32 * 1024 * 1024:
                    raise AracHatasi("GECERSIZ_YOL", "Başlangıç görseli en çok 32 MiB düzenli dosya olmalı.")
                with snapshot.open("wb") as out:
                    shutil.copyfileobj(f, out, 1024 * 1024)
        except FileNotFoundError:
            raise AracHatasi("GORSEL_BULUNAMADI", "Başlangıç görseli bulunamadı.") from None
        except OSError:
            raise AracHatasi("GECERSIZ_YOL", "Başlangıç görseli güvenli biçimde açılamadı.") from None
        finally:
            if fd is not None:
                os.close(fd)
        yield snapshot

def json_yukle(metin):
    def gecersiz_sayi(_):
        raise ValueError("JSON sonlu sayılar içermeli.")
    return json.loads(metin, parse_constant=gecersiz_sayi)
