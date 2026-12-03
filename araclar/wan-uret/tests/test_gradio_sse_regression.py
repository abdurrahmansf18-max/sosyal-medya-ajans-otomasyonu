"""Kurulu SDK'nin TAM SSE görev zinciriyle ağsız thread-starvation tekrarı."""
import threading
import time
from types import SimpleNamespace
from concurrent.futures import ThreadPoolExecutor
import concurrent.futures
import httpx
from gradio_client import Client, utils
import pytest
from app.providers import tani

@pytest.mark.parametrize("workers,ok",[(1,False),(2,False),(3,False),(4,True)])
def test_gercek_sdk_tam_sse_zinciri(monkeypatch,workers,ok):
    client=Client.__new__(Client)
    client.space_id=None
    client.headers={}
    client.cookies={}
    client.ssl_verify=True
    client.httpx_kwargs={}
    client.sse_data_url="https://example.hf.space/gradio_api/queue/join"
    client.stream_open=False
    client.streaming_future=None
    client.pending_messages_per_event={}
    client.executor=ThreadPoolExecutor(max_workers=workers)
    helper=SimpleNamespace(thread_complete=False)
    reader_ready=threading.Event()
    def reader(*a,**kw):
        reader_ready.set()
        while not helper.thread_complete: time.sleep(0.001)
    def cancellation(*a,**kw):
        while not helper.thread_complete: time.sleep(0.001)
    def parser(*a,**kw):
        assert reader_ready.wait(1)
        return {"data":["video"]}
    client.stream_messages=reader
    monkeypatch.setattr(utils,"check_for_cancel",cancellation)
    monkeypatch.setattr(utils,"stream_sse_v1plus",parser)
    monkeypatch.setattr(httpx,"post",lambda *a,**kw:httpx.Response(200,json={"event_id":"test"},
        request=httpx.Request("POST",client.sse_data_url)))
    real_wait=concurrent.futures.wait
    # Yalnızca testte: SDK iç wait'i sınırla, başarısız düzeni test sürecinde asılı bırakma.
    monkeypatch.setattr(concurrent.futures,"wait",lambda fs,**kw:real_wait(fs,timeout=0.2,**kw))
    def outer_job():
        event=Client.send_data(client,{},{"session_hash":"test"},"sse_v3",None)
        return utils.get_pred_from_sse_v1plus(helper,{},None,{},event,"sse_v3",True,client.executor)
    try:
        future=client.executor.submit(outer_job)
        if ok:
            assert future.result(timeout=2) == {"data":["video"]}
        else:
            with pytest.raises(ValueError,match="tasks to be done"):
                future.result(timeout=2)
    finally:
        helper.thread_complete=True
        client.executor.shutdown(wait=True)

def test_tani_sir_ve_ham_hata_yazmaz(tmp_path,monkeypatch):
    monkeypatch.setenv("HF_TOKEN","hf_secretValue123")
    path=tmp_path/"tani.jsonl"
    tani.baslat(path)
    tani.kayit("hata",kod="HF_URETIM_HATASI",durum="hf_secretValue123",token="hf_secretValue123",raw="private")
    text=path.read_text()
    assert "hf_secretValue123" not in text and "private" not in text and '"token"' not in text
    assert "[GIZLENDI]" in text

def test_tani_asama_hatasini_olcer(tmp_path):
    import json
    path=tmp_path/"tani.jsonl"
    tani.baslat(path)
    with pytest.raises(ValueError):
        with tani.olc("sdk_baslatma"):
            raise ValueError("ham hata loglanmaz")
    rows=[json.loads(line) for line in path.read_text().splitlines()]
    assert rows[0]["asama"] == "sdk_baslatma.baslangic"
    assert rows[1]["asama"] == "sdk_baslatma.hata"
    assert rows[1]["sure_sn"] >= 0 and rows[1]["sinif"] == "ValueError"

def test_tani_eszamanli_satirlar_gecerli_json(tmp_path):
    import json
    path=tmp_path/"paralel.jsonl"
    tani.baslat(path)
    with ThreadPoolExecutor(max_workers=4) as executor:
        list(executor.map(lambda n:tani.kayit("durum",adim=n),range(100)))
    rows=[json.loads(line) for line in path.read_text().splitlines()]
    assert len(rows)==100 and {row["adim"] for row in rows}==set(range(100))


def test_tani_hata_ozeti_sirlari_temizler(tmp_path,monkeypatch):
    monkeypatch.setenv("HF_TOKEN","hf_mySecretABC")
    path=tmp_path/"hata.jsonl"
    tani.baslat(path)
    tani.kayit("hata",mesaj="No GPU available hf_mySecretABC Bearer otherSecret https://hf.space/?token=secret")
    text=path.read_text()
    assert "No GPU available" not in text and '"mesaj"' not in text
    for secret in ("hf_mySecretABC","otherSecret","token=secret"):
        assert secret not in text
