"""Dockerfile.gpu iki gereksinim dosyasını birlikte kurar; ortak paketlerin sürümleri çelişmemeli."""
from pathlib import Path

from packaging.requirements import Requirement

KOK = Path(__file__).resolve().parent.parent


def oku(ad):
    satirlar = (s.split("#")[0].strip() for s in (KOK / ad).read_text("utf-8").splitlines())
    return {r.name.lower().replace("_", "-"): r.specifier for r in map(Requirement, filter(None, satirlar))}


def surum(kisit):
    return next((s.version for s in kisit if s.operator == "=="), None)


def test_gpu_ve_temel_gereksinimler_celismez():
    temel, gpu = oku("requirements.txt"), oku("requirements-gpu.txt")
    assert "huggingface-hub" in temel.keys() & gpu.keys()
    for ad in temel.keys() & gpu.keys():
        assert surum(temel[ad]) and gpu[ad].contains(surum(temel[ad])), f"{ad}: {temel[ad]} ile {gpu[ad]} birlikte kurulamaz"


def test_gpu_paketleri_tam_surume_sabit():
    assert [ad for ad, kisit in oku("requirements-gpu.txt").items() if surum(kisit) is None] == []
