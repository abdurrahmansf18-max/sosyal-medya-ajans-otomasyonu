"""Lider bulguları: gerçek exception tipleri, geçici/sınırlı tanı, varsayılan yan etkisizlik."""
import json
import socket
import ssl
import subprocess
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
from gradio_client.exceptions import AppError, AuthenticationError
from app.core import AracHatasi
from app.providers import tani, zerogpu as hf


def wrapped(inner):
    outer = httpx.ConnectError("quota exceeded / Space unavailable")
    outer.__cause__ = inner
    return outer


@pytest.mark.parametrize("exc,kod", [
    (wrapped(socket.gaierror(-2, "quota exceeded")), "HF_DNS"),
    (wrapped(ConnectionRefusedError(111, "quota exceeded")), "HF_BAGLANTI_REDDEDILDI"),
    (httpx.ReadError("quota exceeded"), "HF_BAGLANTI_KESILDI"),
    (httpx.RemoteProtocolError("quota exceeded"), "HF_BAGLANTI_KESILDI"),
    (wrapped(ssl.SSLCertVerificationError("quota exceeded")), "HF_TLS"),
    (httpx.ConnectTimeout("quota exceeded"), "HF_ZAMAN_ASIMI"),
    (httpx.ReadTimeout("quota exceeded"), "HF_ZAMAN_ASIMI"),
    (httpx.ConnectError("quota exceeded"), "HF_BAGLANTI"),
    (AppError("GPU quota exceeded"), "HF_KOTA"),
    (AppError("No GPU was available after 60s."), "HF_GPU_MESGUL"),
    (AppError("Space unavailable"), "HF_SPACE_KAPALI"),
    (AuthenticationError("Invalid token"), "HF_YETKI"),
    (ValueError("maximum connection attempts exceeded"), "HF_URETIM_HATASI"),
    (RuntimeError("GPU quota exceeded"), "HF_URETIM_HATASI"),
])
def test_ag_ve_saglayici_hatalari_ayri(exc, kod):
    error = hf.hata_cevir(exc)
    assert error.kod == kod and error.mesaj
    assert "quota exceeded" not in error.mesaj


@pytest.mark.parametrize("status,kod", [(401,"HF_YETKI"),(403,"HF_YETKI"),(429,"HF_KOTA"),(503,"HF_SPACE_KAPALI")])
def test_http_durumu_mesajdan_once(status, kod):
    req = httpx.Request("GET", "https://example.hf.space")
    exc = httpx.HTTPStatusError("GPU quota exceeded", request=req, response=httpx.Response(status, request=req))
    assert hf.hata_cevir(exc).kod == kod


@pytest.mark.parametrize("success", [True, False])
def test_tani_kapali_alt_surec_kanit_olusturmaz(tmp_path, monkeypatch, istek, success, capsys):
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("WAN_TANI", raising=False)
    monkeypatch.setenv("HF_TOKEN", "hf_private")
    def run(*args, **kw):
        payload = json.loads(kw["input"])
        assert payload["diagnostik"] is None
        result = {"dosya": str(tmp_path/"uzak.mp4")} if success else {"hata": {"kod":"HF_GPU_MESGUL","mesaj":"GPU bulunamadı."}}
        (tmp_path/"hf-sonuc.json").write_text(json.dumps(result))
        return SimpleNamespace(returncode=0)
    monkeypatch.setattr(subprocess, "run", run)
    if success:
        hf.uret(istek, {}, None, tmp_path, lambda n: None)
    else:
        with pytest.raises(AracHatasi):
            hf.uret(istek, {}, None, tmp_path, lambda n: None)
    assert not (tmp_path/"veri/b1-kanit").exists()
    assert not list(tmp_path.rglob("*.jsonl"))
    assert not capsys.readouterr().out


def test_tani_acik_is_gecici_dizinini_kullanir(tmp_path, monkeypatch, istek):
    monkeypatch.setenv("HF_TOKEN", "secret")
    monkeypatch.setenv("WAN_TANI", "1")
    def run(*args, **kw):
        assert json.loads(kw["input"])["diagnostik"] == str(tmp_path/"hf-tani.jsonl")
        (tmp_path/"hf-sonuc.json").write_text(json.dumps({"dosya":str(tmp_path/"uzak.mp4")}))
        return SimpleNamespace(returncode=0)
    monkeypatch.setattr(subprocess, "run", run)
    hf.uret(istek, {}, None, tmp_path, lambda n: None)


def test_tani_boyut_siniri_ve_kisisel_veri_yok(tmp_path):
    path = tmp_path/"tani.jsonl"
    tani.baslat(path)
    for n in range(2000):
        tani.kayit("hata", adim=n, durum="Ayşe Yılmaz", protokol="ad@example.org", gradio="Authorization: Basic secret", mesaj="Authorization: Basic secret; ad@example.org; Ayşe Yılmaz")
    assert 0 < path.stat().st_size <= tani.MAX_BAYT
    rows = [json.loads(line) for line in path.read_text().splitlines()]
    assert all("mesaj" not in row for row in rows)
    assert "secret" not in path.read_text() and "Ayşe" not in path.read_text()


def test_tani_symlink_hedefini_degistirmez(tmp_path):
    target = tmp_path/"private"
    target.write_text("koru")
    link = tmp_path/"tani.jsonl"
    link.symlink_to(target)
    tani.baslat(link)
    tani.kayit("hata", kod="HF_TLS")
    assert target.read_text() == "koru"


def test_gecersiz_saglayici_yaniti():
    with pytest.raises(AracHatasi) as error:
        hf.video_url({"video": None}, "https://example.hf.space")
    assert error.value.kod == "HF_YANIT_GECERSIZ"


@pytest.mark.parametrize("success", [True, False])
def test_acik_tani_is_sonunda_temizlenir(client, istek, monkeypatch, success):
    from app import providers
    from app.core import sozlesme
    from conftest import bitir
    paths = []
    def provider(req, ayar, image, temp, ilerle):
        path = temp/"hf-tani.jsonl"
        tani.baslat(path)
        tani.kayit("hata", kod="HF_GPU_MESGUL")
        assert path.exists()
        paths.append(path)
        if not success:
            raise AracHatasi("HF_GPU_MESGUL", "GPU bulunamadı.")
        return sozlesme()/"ornekler/calistirma/2026-12-04-1/sahneler/sahne-1.mp4", "sahte"
    monkeypatch.setattr(providers, "sec", lambda mode: provider)
    job = bitir(client, istek)
    assert job["durum"] == ("tamamlandi" if success else "hata")
    assert paths and not paths[0].exists()
    assert not Path("veri/b1-kanit").exists()
