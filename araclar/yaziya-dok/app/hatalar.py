"""Aracın hata kodları. Liste README.md → "Hata kodları" bölümündedir."""


class AracHatasi(Exception):
    """HTTP durumu, kodu ve Türkçe mesajı olan hata."""

    def __init__(self, http: int, kod: str, mesaj: str):
        super().__init__(f"{kod}: {mesaj}")
        self.http = http
        self.kod = kod
        self.mesaj = mesaj
