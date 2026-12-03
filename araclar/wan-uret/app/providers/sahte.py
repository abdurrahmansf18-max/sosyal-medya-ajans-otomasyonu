from pathlib import Path
from app.core import AracHatasi, sozlesme

def uret(istek, ayar, gorsel, gecici, ilerle):
    kaynak = sozlesme() / "ornekler/calistirma/2026-12-04-1/sahneler/sahne-1.mp4"
    if not kaynak.is_file():
        raise AracHatasi("ORNEK_BULUNAMADI", "Resmî örnek MP4 bulunamadı.")
    ilerle(0.6)
    return kaynak, "sahte"
