import base64
import io
import json
from pathlib import Path

import httpx
import pytest
from PIL import Image, ImageDraw

from app.core import AracHatasi
from app.providers import cloudflare
from conftest import bitir


@pytest.fixture
def mock_cf(monkeypatch):
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "a" * 32)
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "secret-token")
    gercek = httpx.Client

    def kur(handler):
        monkeypatch.setattr(cloudflare.httpx, "Client", lambda **kw: gercek(transport=httpx.MockTransport(handler), **kw))
    return kur


def test_uzak_png_boyut_oran_ve_metadata(client, istek, mock_cf):
    img = Image.new("RGB", (1000, 1000), "white")
    ImageDraw.Draw(img).ellipse((400, 400, 600, 600), fill="black")
    buf = io.BytesIO()
    img.save(buf, format="JPEG")

    def handle(req):
        assert req.headers["authorization"] == "Bearer secret-token"
        assert str(req.url).endswith(cloudflare.MODEL)
        p = json.loads(req.content)
        assert "no text" in p["prompt"] and p["steps"] == 4
        assert set(p) == {"prompt", "steps"}
        return httpx.Response(200, json={"success": True, "result": {"image": base64.b64encode(buf.getvalue()).decode()}})
    mock_cf(handle)
    kayit = bitir(client, dict(istek, mod="uzak"))
    assert kayit["durum"] == "tamamlandi", kayit
    assert cloudflare.MODEL in kayit["sonuc"]["uretici"]
    with Image.open(Path(istek["calistirma_klasoru"]) / istek["cikti_dosyasi"]) as output:
        assert output.format == "PNG" and output.size == (1080, 1920)
        bbox = output.convert("L").point(lambda x: 255 if x < 100 else 0).getbbox()
        assert abs((bbox[2] - bbox[0]) - (bbox[3] - bbox[1])) <= 3  # daire elipse dönüşmez


@pytest.mark.parametrize("status,kod", [(401, "CLOUDFLARE_YETKI"), (403, "CLOUDFLARE_YETKI"),
    (429, "CLOUDFLARE_KOTA"), (402, "CLOUDFLARE_KOTA"), (500, "CLOUDFLARE_SERVIS")])
def test_http_hatalari(client, istek, mock_cf, status, kod):
    mock_cf(lambda req: httpx.Response(status, text="secret-token"))
    kayit = bitir(client, dict(istek, mod="uzak"))
    assert kayit["hata"]["kod"] == kod
    assert "secret-token" not in str(kayit)


@pytest.mark.parametrize("body,kod", [({}, "CLOUDFLARE_YANIT"), ([], "CLOUDFLARE_YANIT"),
    ({"success": False}, "CLOUDFLARE_SERVIS"),
    ({"result": {"image": "%%%"}}, "CLOUDFLARE_YANIT"),
    ({"result": {"image": "eA=="}}, "GECERSIZ_GORSEL")])
def test_gecersiz_yanit(client, istek, mock_cf, body, kod):
    mock_cf(lambda req: httpx.Response(200, json=body))
    assert bitir(client, dict(istek, mod="uzak"))["hata"]["kod"] == kod


@pytest.mark.parametrize("exc,kod", [(httpx.ReadTimeout, "CLOUDFLARE_ZAMAN_ASIMI"),
                                       (httpx.ConnectError, "CLOUDFLARE_AG")])
def test_ag_hatasi(client, istek, mock_cf, exc, kod):
    def handle(req):
        raise exc("secret-token", request=req)
    mock_cf(handle)
    assert bitir(client, dict(istek, mod="uzak"))["hata"]["kod"] == kod


def test_yanit_boyut_siniri(client, istek, mock_cf, monkeypatch):
    monkeypatch.setattr(cloudflare, "MAX_YANIT", 8)
    mock_cf(lambda req: httpx.Response(200, content=b"x" * 9))
    assert bitir(client, dict(istek, mod="uzak"))["hata"]["kod"] == "CLOUDFLARE_YANIT"
