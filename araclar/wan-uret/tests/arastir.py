"""Yalnızca küçük metadata/API şeması okur; GPU işi başlatmaz."""
import json
import urllib.request
import urllib.error
from pathlib import Path
root = Path("/app/veri/b1-kanit")
root.mkdir(parents=True, exist_ok=True)
for name in ("zerogpu-aoti/wan2-2-fp8da-aoti-faster", "KingNish/wan2-2-fast"):
    result = {"space": name}
    for label, url in (("metadata", "https://huggingface.co/api/spaces/" + name),
                       ("info", "https://" + name.lower().replace("/", "-").replace("_", "-") + ".hf.space/gradio_api/info")):
        try:
            with urllib.request.urlopen(url, timeout=20) as response:
                data = response.read(512000)
                obj = json.loads(data)
                (root / (name.replace("/", "_") + "-" + label + ".json")).write_text(json.dumps(obj, indent=2), encoding="utf-8")
                if label == "metadata":
                    result[label] = {k: obj.get(k) for k in ("sha", "host", "runtime")}
                else:
                    result[label] = obj.get("named_endpoints", obj)
        except Exception as e:
            result[label] = {"error": type(e).__name__, "status": getattr(e, "code", None)}
    print(json.dumps(result), flush=True)
    (root / (name.replace("/", "_") + "-ozet.json")).write_text(json.dumps(result, indent=2), encoding="utf-8")
