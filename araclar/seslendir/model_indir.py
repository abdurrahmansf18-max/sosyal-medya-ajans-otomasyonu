"""Yerel sesin modellerini indirir; sürümler sabittir, her dosya sha256 özetiyle doğrulanır.

Yalnızca imaj derlenirken çalışır (Dockerfile → modeller aşaması). Hesap veya anahtar gerekmez.
"""
import hashlib
import sys
import time
import urllib.request
from pathlib import Path

YAZGI = "https://huggingface.co/muhammedekinci/yazgi-tts-1-safe/resolve/3a1333b771391e97c443466a1fb5c73954518bbb"  # Apache-2.0
TANIYICI = "https://huggingface.co/mpoyraz/wav2vec2-xls-r-300m-cv7-turkish/resolve/708639f50559d7970f462e13ec64d3f059ca89f6"  # CC BY 4.0
DOSYALAR = [  # (klasör, kaynak, dosya, sha256; küçük ayar dosyalarında None: sürüm zaten sabit)
    ("yazgi", YAZGI, "model.safetensors", "5102fda876e285aca5cadf4a60d49843aabfcc819077c9cb2a325cf32499e330"),
    ("yazgi", YAZGI, "codec.safetensors", "770ad74ce8903ae685c04bb268d24125f954ad9d9489a410fbbf65e5b9f92b16"),
    ("yazgi", YAZGI, "voices.safetensors", "eee14252195a6cafcd5f7405050293587273f6e58f745b7dc339017b4a70ed08"),
    ("yazgi", YAZGI, "SHA256SUMS", None),
    ("yazgi", YAZGI, "config.json", None),
    ("taniyici", TANIYICI, "pytorch_model.bin", "008d69c82bf45c82ec5485e550abc86ddabefe75080f22e1ebfdc1699889d82e"),
    ("taniyici", TANIYICI, "config.json", None),
    ("taniyici", TANIYICI, "preprocessor_config.json", None),
    ("taniyici", TANIYICI, "special_tokens_map.json", None),
    ("taniyici", TANIYICI, "tokenizer_config.json", None),
    ("taniyici", TANIYICI, "vocab.json", None),
]


def indir(adres: str, hedef: Path, ozet: str | None) -> None:
    hesap = hashlib.sha256()
    with urllib.request.urlopen(adres, timeout=60) as yanit, hedef.open("wb") as dosya:
        while parca := yanit.read(1 << 20):
            hesap.update(parca)
            dosya.write(parca)
    if ozet and hesap.hexdigest() != ozet:
        raise ValueError(f"{hedef.name}: sha256 uyuşmadı")


def main(kok: Path) -> None:
    for klasor, kaynak, ad, ozet in DOSYALAR:
        hedef = kok / klasor / ad
        hedef.parent.mkdir(parents=True, exist_ok=True)
        for deneme in range(1, 5):
            try:
                indir(f"{kaynak}/{ad}", hedef, ozet)
                break
            except (OSError, ValueError) as e:
                print(f"{ad}: {e} (deneme {deneme}/4)", flush=True)
                if deneme == 4:
                    raise
                time.sleep(5 * deneme)
        print(f"{klasor}/{ad}: {hedef.stat().st_size / 1e6:.1f} MB", flush=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
