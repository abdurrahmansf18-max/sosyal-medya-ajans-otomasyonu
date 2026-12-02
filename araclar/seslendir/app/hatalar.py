"""Aracın hata kodları. Liste README.md → "Hata kodları" bölümündedir."""

# Şemaya uymayan istek gövdesi için HTTP kodu.
# sozlesme/README.md → "Ortak HTTP hata kuralları": 422. (Issue #10 metni 400 diyor;
# ekip liderinin yanıtına göre yalnızca bu satır değişir.)
GECERSIZ_ISTEK_HTTP = 422


class AracHatasi(Exception):
    """İşi `durum: hata` ile bitiren, kodu ve Türkçe mesajı olan hata."""

    def __init__(self, kod: str, mesaj: str):
        super().__init__(f"{kod}: {mesaj}")
        self.kod = kod
        self.mesaj = mesaj
