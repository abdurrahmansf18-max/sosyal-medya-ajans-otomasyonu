# Yerel sesin modelleri (yaklaşık 1,6 GB). Ayrı aşama: uygulama kodu değişince yeniden inmez.
FROM python:3.12-slim AS modeller
COPY model_indir.py .
RUN python model_indir.py /modeller

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/opt/seslendir \
    HF_HUB_OFFLINE=1 \
    HF_HOME=/tmp/hf \
    SES_MODELLERI=/modeller \
    AYARLAR_DOSYASI=/app/ayarlar.json \
    SOZLESME_KLASORU=/app/sozlesme

WORKDIR /opt/seslendir
COPY requirements-yerel.txt .
RUN pip install --no-cache-dir -r requirements-yerel.txt
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY --from=modeller /modeller /modeller
COPY app ./app
COPY tests ./tests
COPY pytest.ini .

# Sözleşme ("Çalışma ortamı"): çalışma dizini /app; veri/, ayarlar.json ve sozlesme/
# compose.yml ile bağlanır (/app/veri, /app/ayarlar.json:ro, /app/sozlesme:ro).
WORKDIR /app
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
