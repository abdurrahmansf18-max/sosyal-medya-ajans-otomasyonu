"""Ücretsiz Workers AI FLUX.1 schnell. Tek çağrı; otomatik kota artırımı/tekrar yok."""
import base64
import binascii
import os
import re

import httpx

from app.core import AracHatasi

MODEL = "@cf/black-forest-labs/flux-1-schnell"
MAX_YANIT = 32 * 1024 * 1024


def uret(istek, ilerle):
    hesap, token = os.getenv("CLOUDFLARE_ACCOUNT_ID", ""), os.getenv("CLOUDFLARE_API_TOKEN", "")
    if not hesap or not token:
        raise AracHatasi("CLOUDFLARE_ANAHTAR_YOK", "CLOUDFLARE_ACCOUNT_ID ve CLOUDFLARE_API_TOKEN .env içinde tanımlanmalı.")
    if not re.fullmatch(r"[a-fA-F0-9]{32}", hesap):
        raise AracHatasi("CLOUDFLARE_KIMLIK_GECERSIZ", "Cloudflare hesap kimliği 32 onaltılık karakter olmalı.")
    prompt = istek["istem_en"] + ", no text, no letters, no watermark, keep the subject centered for a vertical crop"
    if len(prompt) > 2048:
        raise AracHatasi("SAGLAYICI_SINIRI", "Cloudflare istemi ek yönlendirmeyle birlikte 2048 karakteri aşamaz.")
    payload = {"prompt": prompt, "steps": 4}
    # FLUX.1-schnell input schema only accepts prompt and steps; seed is local-only.
    try:
        with httpx.Client(timeout=httpx.Timeout(120, connect=10), follow_redirects=False, trust_env=False) as client:
            with client.stream("POST", f"https://api.cloudflare.com/client/v4/accounts/{hesap}/ai/run/{MODEL}",
                               headers={"Authorization": f"Bearer {token}"}, json=payload) as r:
                if r.status_code in (401, 403):
                    raise AracHatasi("CLOUDFLARE_YETKI", "Cloudflare erişimi reddetti; Workers AI yetkilerini kontrol edin.")
                if r.status_code in (429, 402):
                    raise AracHatasi("CLOUDFLARE_KOTA", "Cloudflare kota veya hız sınırı doldu; tekrar denemeden önce paneli kontrol edin.")
                if r.status_code != 200:
                    raise AracHatasi("CLOUDFLARE_SERVIS", f"Cloudflare HTTP {r.status_code} döndürdü.")
                data = bytearray()
                for chunk in r.iter_bytes():
                    data.extend(chunk)
                    if len(data) > MAX_YANIT:
                        raise AracHatasi("CLOUDFLARE_YANIT", "Cloudflare yanıtı boyut sınırını aştı.")
        import json
        body = json.loads(data)
        if not isinstance(body, dict):
            raise AracHatasi("CLOUDFLARE_YANIT", "Cloudflare yanıtı JSON nesnesi değil.")
        if body.get("success") is False:
            raise AracHatasi("CLOUDFLARE_SERVIS", "Cloudflare başarılı HTTP yanıtında başarısız işlem bildirdi.")
        veri = base64.b64decode(body["result"]["image"], validate=True)
    except httpx.TimeoutException:
        raise AracHatasi("CLOUDFLARE_ZAMAN_ASIMI", "Cloudflare yanıt süresi aşıldı.") from None
    except httpx.HTTPError:
        raise AracHatasi("CLOUDFLARE_AG", "Cloudflare bağlantısı kurulamadı.") from None
    except (ValueError, KeyError, TypeError, binascii.Error):
        raise AracHatasi("CLOUDFLARE_YANIT", "Cloudflare geçerli base64 görsel döndürmedi.") from None
    ilerle(0.75)
    return veri, f"Cloudflare Workers AI / {MODEL}"
