"""Kurgunun fon müziklerini ve ses efektlerini üretir.

Besteler bu dosyada nota olarak yazılıdır; hazır kayıt, örnek müzik veya yapay zekâ modeli kullanılmaz.
Sesler MuseScore_General ses bankasıyla (MIT) FluidSynth'te çalınır, efektler doğrudan hesaplanır.
Çalıştırma: uret/Dockerfile (README.md → "Fon müziği"). Kullanım: bestele.py <çıktı klasörü>
"""
import json
import random
import struct
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

HZ = 48000
BANKA = "/usr/share/sounds/sf3/MuseScore_General.sf3"
VURUS = 480  # MIDI çözünürlüğü (bir vuruş)
MUZIK_LUFS = -20.0  # bütün parçalar aynı düzeyde; kurgu yalnızca konuşmaya göre kazanç uygular

# --- MIDI ------------------------------------------------------------------------------------


class Parca:
    """Notaları vuruş cinsinden toplar, küçük insan sapmalarıyla MIDI dosyasına yazar."""

    def __init__(self, tempo: float, tohum: int):
        self.tempo, self.rastgele, self.olaylar, self.kanallar = tempo, random.Random(tohum), [], 0

    def calgi(self, program: int, ses: int, yon: int = 64, yanki: int = 45) -> int:
        kanal = self.kanallar if self.kanallar < 9 else self.kanallar + 1  # 9: davul
        self.kanallar += 1
        self._kur(kanal, program, ses, yon, yanki)
        return kanal

    def davul(self, takim: int, ses: int, yanki: int = 25) -> int:
        self._kur(9, takim, ses, 64, yanki)
        return 9

    def _kur(self, kanal, program, ses, yon, yanki):
        self.olaylar.append((0, 0, bytes([0xC0 | kanal, program])))
        for denetim, deger in ((7, ses), (10, yon), (91, yanki), (93, 0)):
            self.olaylar.append((0, 1, bytes([0xB0 | kanal, denetim, deger])))

    def nota(self, kanal: int, vurus: float, sure: float, perde: int, siddet: int):
        kayma = self.rastgele.gauss(0, 0.006) if vurus else 0
        bas = max(0, round((vurus + kayma) * VURUS))
        siddet = max(1, min(127, siddet + self.rastgele.randint(-5, 5)))
        self.olaylar.append((bas, 3, bytes([0x90 | kanal, perde, siddet])))
        self.olaylar.append((max(bas + 30, round((vurus + sure) * VURUS)), 2, bytes([0x80 | kanal, perde, 0])))

    def yaz(self, yol: Path):
        veri, onceki = bytearray(), 0
        mikro = round(60_000_000 / self.tempo)
        veri += b"\x00\xff\x51\x03" + mikro.to_bytes(3, "big")
        for zaman, _, olay in sorted(self.olaylar, key=lambda o: (o[0], o[1])):
            veri += _degisken(zaman - onceki) + olay
            onceki = zaman
        veri += b"\x00\xff\x2f\x00"
        yol.write_bytes(b"MThd" + struct.pack(">IHHH", 6, 0, 1, VURUS) + b"MTrk" + struct.pack(">I", len(veri)) + veri)


def _degisken(n: int) -> bytes:
    cikti = [n & 0x7F]
    while n := n >> 7:
        cikti.append((n & 0x7F) | 0x80)
    return bytes(reversed(cikti))


# --- Besteler --------------------------------------------------------------------------------
# Her besteci (tempo, ölçü sayısı) döndürür. Akorlar MIDI perdeleridir (60 = orta do).
# Bütün parçalar 4/4 ve 16 ölçüdür; ilk iki ölçü seyrektir, böylece ilk cümle öne çıkar.


def merak(p: Parca):
    """Merak: re majör, lidyen renk. Marimba dizileri, pizzicato bas, seyrek çelesta."""
    akorlar = [(50, [62, 66, 69, 73]), (50, [64, 68, 71, 74]), (47, [62, 66, 69, 71]), (43, [62, 66, 67, 71])]
    marimba, bas, zemin = p.calgi(12, 92, 50), p.calgi(45, 96, 64), p.calgi(89, 62, 64, 80)
    celesta, davul = p.calgi(8, 84, 84, 80), p.davul(0, 62)
    ezgi = [[(0, 1.5, 81), (1.5, .5, 78), (2, 2, 76)], [(0, 1, 80), (1, 1, 78), (2.5, 1.5, 76)],
            [(0, 1.5, 78), (1.5, .5, 81), (2, 2, 85)], [(0, 1, 83), (1, 1, 81), (2, 2, 78)]]
    for o in range(16):
        kok, akor = akorlar[o % 4]
        b = o * 4
        dizi = [0, 2, 1, 3, 2, 1, 3, 2] if o % 2 == 0 else [0, 1, 2, 3, 1, 3, 2, 1]
        for i, k in enumerate(dizi):
            p.nota(marimba, b + i / 2, .45, akor[k] + (12 if o >= 8 and i in (3, 6) else 0), 74 if i % 4 == 0 else 58)
        for nota in akor:
            p.nota(zemin, b, 3.95, nota - 12, 48 if o < 2 else 56)
        p.nota(bas, b, .9, kok, 88)
        if o >= 2:
            p.nota(bas, b + 2.5, .8, kok + 7 if o % 4 != 3 else kok + 12, 72)
            for i in range(8):
                p.nota(davul, b + i / 2, .2, 70, 46 if i % 2 else 30)
        if o >= 4:
            p.nota(davul, b, .5, 36, 62)
            p.nota(davul, b + 2, .2, 37, 50)
            for z, s, n in ezgi[o % 4]:
                p.nota(celesta, b + z, s, n, 66)


def enerjik(p: Parca):
    """Enerjik: do majör, dört vuruş davul, oktav bas, kısa gitar ve piyano vuruşları."""
    akorlar = [(36, [60, 64, 67]), (43, [59, 62, 67]), (45, [60, 64, 69]), (41, [60, 65, 69])]
    bas, gitar, piyano = p.calgi(33, 96), p.calgi(28, 84, 40, 30), p.calgi(0, 74, 84)
    zil, davul = p.calgi(11, 78, 72, 60), p.davul(0, 88)
    ezgi = [[(0, .5, 79), (.75, .5, 76), (1.5, 1, 72), (3, .5, 74)], [(0, .5, 74), (.75, .5, 71), (1.5, 1.5, 67)],
            [(0, .5, 76), (.75, .5, 72), (1.5, 1, 69), (3, .5, 71)], [(0, .5, 72), (.75, .5, 69), (1.5, 2, 72)]]
    for o in range(16):
        kok, akor = akorlar[o % 4]
        b = o * 4
        for i in range(8):
            p.nota(bas, b + i / 2, .42, kok + (12 if i % 2 else 0), 84 if i % 2 == 0 else 68)
        for z in (0, .75, 1.5, 2.5, 3.25):
            for nota in akor:
                p.nota(gitar, b + z, .22, nota, 66)
        for i in range(4):
            if o >= 2:
                p.nota(davul, b + i, .3, 36, 84)
            p.nota(davul, b + i + .5, .2, 42, 52)
        if o >= 2:
            p.nota(davul, b + 1, .3, 39, 58)
            p.nota(davul, b + 3, .3, 39, 58)
        if o in (2, 8):
            p.nota(davul, b, 2, 49, 54)
        if o % 4 == 3:
            for i, n in enumerate((3.5, 3.75)):
                p.nota(davul, b + n, .2, 45 - 2 * i, 60)
        if o >= 4:
            for nota in akor:
                p.nota(piyano, b, 1.4, nota + 12, 56)
                p.nota(piyano, b + 2.5, 1.2, nota + 12, 48)
        if o >= 4 and (o // 4) % 2 == 1:
            for z, s, n in ezgi[o % 4]:
                p.nota(zil, b + z, s, n + 12, 64)


def sakin(p: Parca):
    """Sakin: fa majör, elektrikli piyano, sıcak zemin, seyrek vibrafon."""
    akorlar = [(41, [57, 60, 64, 67]), (45, [55, 60, 64, 67]), (38, [57, 60, 65, 69]), (46, [57, 62, 65, 69])]
    ep, zemin, bas = p.calgi(4, 92, 58, 60), p.calgi(89, 66, 64, 90), p.calgi(32, 88)
    vib, davul = p.calgi(11, 74, 80, 90), p.davul(40, 54)
    ezgi = [[(1, 1, 81), (2, 2, 79)], [(1.5, .5, 76), (2, 2, 79)], [(1, 1, 77), (2, 1, 81), (3, 1, 84)], [(0, 1, 82), (1, 3, 81)]]
    for o in range(16):
        kok, akor = akorlar[o % 4]
        b = o * 4
        for i, nota in enumerate(akor):
            p.nota(ep, b + i * .04, 1.9, nota, 60)
            p.nota(zemin, b, 3.95, nota, 46)
        for z, k in ((1.5, 2), (2, 3), (2.5, 1), (3, 2), (3.5, 3)):
            p.nota(ep, b + z, .8, akor[k] + 12, 46)
        p.nota(bas, b, 1.8, kok, 72)
        if o >= 2:
            p.nota(bas, b + 2.5, 1.2, kok + 7, 58)
            for i in range(4):
                p.nota(davul, b + i + .5, .2, 42, 34)
            p.nota(davul, b + 1, .3, 38, 34)
            p.nota(davul, b + 3, .3, 38, 38)
            p.nota(davul, b, .3, 36, 50)
        if o >= 4:
            for z, s, n in ezgi[o % 4]:
                p.nota(vib, b + z, s, n, 56)


def teknoloji(p: Parca):
    """Teknoloji: la minör, on altılık sentez dizisi, elektronik davul, derin bas."""
    akorlar = [(33, [57, 60, 64, 69]), (29, [57, 60, 65, 69]), (36, [55, 60, 64, 67]), (31, [55, 59, 62, 67])]
    dizi, bas, zemin = p.calgi(90, 70, 46, 55), p.calgi(38, 92), p.calgi(95, 60, 64, 90)
    isilti, davul = p.calgi(98, 58, 86, 90), p.davul(25, 86)
    for o in range(16):
        kok, akor = akorlar[o % 4]
        b = o * 4
        for i in range(16):
            k = [0, 2, 1, 3, 2, 0, 3, 1][i % 8]
            p.nota(dizi, b + i / 4, .2, akor[k] + (12 if i % 8 in (3, 6) else 0), 70 if i % 4 == 0 else 48)
        for nota in akor[:3]:
            p.nota(zemin, b, 3.95, nota, 52)
        for z, s in ((0, .7), (.75, .5), (1.5, .4), (2.5, .7), (3.25, .5)):
            p.nota(bas, b + z, s, kok + (12 if z == 3.25 else 0), 80)
        if o >= 2:
            p.nota(davul, b, .3, 36, 84)
            p.nota(davul, b + 2.5, .3, 36, 74)
            p.nota(davul, b + 1, .3, 40, 62)
            p.nota(davul, b + 3, .3, 40, 62)
            for i in range(8):
                p.nota(davul, b + i / 2, .1, 42, 50 if i % 2 else 36)
        if o >= 6 and o % 2 == 0:
            for i, n in enumerate((akor[3] + 12, akor[2] + 12, akor[1] + 12)):
                p.nota(isilti, b + i * 1.5, 1.4, n, 54)


def ilham(p: Parca):
    """İlham: sol majör, piyano dizileri, yavaşça açılan yaylılar."""
    akorlar = [(43, [59, 62, 67, 71]), (42, [57, 62, 66, 69]), (40, [59, 64, 67, 71]), (36, [60, 64, 67, 72])]
    piyano, yayli, cello = p.calgi(0, 90, 58, 60), p.calgi(49, 72, 70, 85), p.calgi(42, 80, 50, 75)
    can, davul = p.calgi(9, 56, 84, 90), p.davul(48, 66)
    ezgi = [(0, 3, 74), (3, 1, 76), (4, 3, 78), (7, 1, 74), (8, 2, 79), (10, 2, 78), (12, 4, 76)]
    for o in range(16):
        kok, akor = akorlar[o % 4]
        b = o * 4
        for i, k in enumerate([0, 1, 2, 3, 2, 1, 2, 1]):
            p.nota(piyano, b + i / 2, .9, akor[k], (72 if i % 4 == 0 else 58) + min(o, 8) // 2)
        p.nota(piyano, b, 3.8, kok, 64)
        p.nota(cello, b, 3.9, kok, 60 + min(o, 10))
        if o >= 2:
            for nota in akor[:3]:
                p.nota(yayli, b, 3.95, nota, 54 + min(o, 10))
        if o >= 8:
            p.nota(davul, b, 1, 36, 60)
            p.nota(davul, b + 2, 1, 36, 46)
            p.nota(can, b + 1.5, 1, akor[3] + 12, 48)
            p.nota(can, b + 3, 1, akor[2] + 12, 42)
        if o % 4 == 0 and o >= 4:
            for z, s, n in ezgi:
                p.nota(yayli, b + z, s * .97, n, 68 + min(o, 10))


def oyunbaz(p: Parca):
    """Oyunbaz: sol majör, pizzicato, fagot bas, ksilofon ezgisi, tahta blok."""
    akorlar = [(43, [59, 62, 67]), (40, [59, 64, 67]), (45, [60, 64, 69]), (38, [57, 62, 66])]
    pizz, fagot, ksil = p.calgi(45, 92, 48, 45), p.calgi(70, 72, 64), p.calgi(13, 70, 82, 45)
    can, davul = p.calgi(9, 48, 90, 70), p.davul(0, 62)
    ezgi = [[(0, .4, 74), (.5, .4, 71), (1, .4, 74), (1.5, .8, 79), (3, .4, 78)], [(0, .4, 76), (.5, .4, 71), (1, .9, 67), (2.5, .4, 71), (3, .4, 74)],
            [(0, .4, 72), (.5, .4, 76), (1, .4, 72), (1.5, .8, 69), (3, .4, 71)], [(0, .4, 74), (.5, .4, 78), (1, .4, 74), (2, 1, 69)]]
    for o in range(16):
        kok, akor = akorlar[o % 4]
        b = o * 4
        for z, n in ((0, kok), (1, kok + 7), (2, kok), (3, kok + 7 if o % 4 != 3 else kok + 9)):
            p.nota(fagot, b + z, .35, n, 70 if z % 2 == 0 else 56)
        for z in (.5, 1.5, 2.5, 3.5):
            for nota in akor:
                p.nota(pizz, b + z, .3, nota, 64)
        if o >= 2:
            p.nota(davul, b + 1, .2, 76, 50)
            p.nota(davul, b + 3, .2, 77, 50)
            p.nota(davul, b + 3.5, .2, 76, 36)
            for z, s, n in ezgi[o % 4]:
                p.nota(ksil, b + z, s, n, 66)
                if o >= 8:
                    p.nota(can, b + z, s, n + 12, 42)
        if o >= 4:
            p.nota(davul, b, .3, 36, 58)
            p.nota(davul, b + 2, .3, 36, 50)
            for i in range(4):
                p.nota(davul, b + i + .5, .1, 42, 34)


BESTELER = {"merak": (merak, 100), "enerjik": (enerjik, 120), "sakin": (sakin, 80),
            "teknoloji": (teknoloji, 112), "ilham": (ilham, 92), "oyunbaz": (oyunbaz, 116)}

# --- Efektler --------------------------------------------------------------------------------


def gecis_efekti() -> np.ndarray:
    """Sahne geçişi: süpürülen bant gürültüsü, tepe tam ortada, soldan sağa."""
    n = int(.7 * HZ)
    t = np.linspace(0, 1, n)
    gurultu = np.random.default_rng(7).standard_normal(n)
    merkez = 350 * (8 ** np.sin(np.pi * t))  # 350 Hz -> 2,8 kHz -> 350 Hz
    alt = bant = 0.0
    cikti = np.empty(n)
    for i in range(n):  # durum değişkenli süzgeç; merkez her örnekte değişir
        f = 2 * np.sin(np.pi * merkez[i] / HZ)
        alt += f * bant
        yuksek = gurultu[i] - alt - .9 * bant
        bant += f * yuksek
        cikti[i] = bant
    cikti *= np.sin(np.pi * t) ** 2.5
    return np.stack([cikti * np.cos(t * np.pi / 2 * .7 + .25), cikti * np.sin(t * np.pi / 2 * .7 + .25)], 1)


def yazi_efekti() -> np.ndarray:
    """Ekran yazısı: kısa, yumuşak "pıt" (yükselen sinüs, hızlı sönüm)."""
    t = np.arange(int(.16 * HZ)) / HZ
    perde = 420 + 520 * (1 - np.exp(-t / .018))
    dalga = np.sin(2 * np.pi * np.cumsum(perde) / HZ) * np.exp(-t / .032) * np.minimum(1, t / .003)
    return np.stack([dalga, dalga], 1)


# --- Dosya -----------------------------------------------------------------------------------


def wav_yaz(yol: Path, x: np.ndarray):
    with wave.open(str(yol), "wb") as f:
        f.setnchannels(2), f.setsampwidth(2), f.setframerate(HZ)
        f.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())


def ffmpeg(*args):
    return subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-y", *map(str, args)], check=True, capture_output=True, text=True).stderr


def lufs(yol: Path) -> tuple[float, float]:
    cikti = ffmpeg("-i", yol, "-af", "loudnorm=print_format=json", "-f", "null", "-")
    j = json.loads(cikti[cikti.rindex("{"):cikti.rindex("}") + 1])
    return float(j["input_i"]), float(j["input_tp"])


def main(klasor: Path):
    klasor.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as g:
        gecici = Path(g)
        for tohum, (ad, (beste, tempo)) in enumerate(BESTELER.items(), 1):
            p = Parca(tempo, tohum)
            beste(p)
            p.yaz(gecici / f"{ad}.mid")
            subprocess.run(["fluidsynth", "-ni", "-q", "-r", str(HZ), "-g", "0.5", "-O", "s16", "-T", "wav", "-F",
                            gecici / f"{ad}.wav", BANKA, gecici / f"{ad}.mid"], check=True, capture_output=True)
            sure = 16 * 4 * 60 / tempo
            ham, tepe = lufs(gecici / f"{ad}.wav")
            kazanc = min(MUZIK_LUFS - ham, -1.5 - tepe + 3)  # sınırlayıcı en çok 3 dB çalışır
            ffmpeg("-i", gecici / f"{ad}.wav", "-af",
                   f"highpass=f=45,volume={kazanc:.2f}dB,alimiter=limit=0.84:level=false,apad,atrim=end={sure + 2:.3f},"
                   f"afade=t=out:st={sure:.3f}:d=2", "-c:a", "libvorbis", "-q:a", "5", "-map_metadata", "-1",
                   "-fflags", "+bitexact", "-flags:a", "+bitexact", klasor / f"{ad}.ogg")
            print(ad, f"{sure + 2:.1f} sn", *lufs(klasor / f"{ad}.ogg"))
        for ad, x in (("gecis", gecis_efekti()), ("yazi", yazi_efekti())):
            wav_yaz(gecici / f"{ad}.wav", x / np.abs(x).max() * .5)  # tepe -6 dBFS
            ffmpeg("-i", gecici / f"{ad}.wav", "-c:a", "libvorbis", "-q:a", "6", "-map_metadata", "-1",
                   "-fflags", "+bitexact", "-flags:a", "+bitexact", klasor / f"efekt-{ad}.ogg")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
