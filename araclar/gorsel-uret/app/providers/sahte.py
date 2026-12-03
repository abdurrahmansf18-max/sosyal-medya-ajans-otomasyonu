from app.core import AracHatasi, sozlesme


def uret(istek, ilerle):
    try:
        veri = (sozlesme() / "ornekler/calistirma/2026-12-04-1/sahneler/sahne-3.png").read_bytes()
    except OSError:
        raise AracHatasi("ORNEK_BULUNAMADI", "Resmî örnek PNG okunamadı.") from None
    ilerle(0.7)
    return veri, "sahte"
