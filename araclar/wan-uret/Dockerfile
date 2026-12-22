# Paketler bir kez indirilir; son imaja yalnızca gerekli CPU medya kütüphaneleri alınır.
FROM python:3.12-slim AS dependencies
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/opt/wan-uret \
    GRADIO_ANALYTICS_ENABLED=False HF_HUB_DISABLE_TELEMETRY=1
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/wan-uret
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
WORKDIR /app
RUN python - <<'PY'
import pathlib, re, shutil, subprocess
root = pathlib.Path("/media-root")
paths = {"/usr/bin/ffmpeg", "/usr/bin/ffprobe"}
for binary in tuple(paths):
    output = subprocess.check_output(["ldd", binary], text=True)
    paths.update(re.findall(r"(/[^\s]+)", output))
paths.update(str(p) for p in pathlib.Path("/usr/share/doc").glob("*/copyright"))
for path in paths:
    src = pathlib.Path(path)
    if src.is_file() and not src.name.startswith("ld-linux"):
        relative = str(src.relative_to("/"))
        if relative.startswith("usr/share/doc/"):
            relative = "usr/share/licenses/wan-media/" + src.parent.name + "/copyright"
        dst = root / ("usr/" + relative if relative.startswith("lib/") else relative)
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
PY

FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/opt/wan-uret \
    GRADIO_ANALYTICS_ENABLED=False HF_HUB_DISABLE_TELEMETRY=1
COPY --from=dependencies /media-root/ /
COPY --from=dependencies /usr/local/lib/python3.12/site-packages/ /usr/local/lib/python3.12/site-packages/
WORKDIR /app
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]

FROM base AS test
COPY requirements.txt requirements-gpu.txt requirements-test.txt /opt/wan-uret/
RUN pip install --no-cache-dir -r /opt/wan-uret/requirements-test.txt
COPY app /opt/wan-uret/app
COPY tests /opt/wan-uret/tests
CMD ["python", "-m", "pytest", "-q", "-p", "no:cacheprovider", "/opt/wan-uret/tests"]

FROM base AS runtime
COPY app /opt/wan-uret/app
