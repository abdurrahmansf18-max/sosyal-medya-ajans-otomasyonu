FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/opt/seslendir \
    AYARLAR_DOSYASI=/app/ayarlar.json \
    SOZLESME_KLASORU=/app/sozlesme

WORKDIR /opt/seslendir
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY tests ./tests
COPY pytest.ini .

# Sözleşme ("Çalışma ortamı"): çalışma dizini /app; veri/, ayarlar.json ve sozlesme/
# compose.yml ile bağlanır (/app/veri, /app/ayarlar.json:ro, /app/sozlesme:ro).
WORKDIR /app
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
