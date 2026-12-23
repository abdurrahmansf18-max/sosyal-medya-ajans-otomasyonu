FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/opt/yaziya-dok \
    SOZLESME_KLASORU=/app/sozlesme \
    MODEL_KLASORU=/modeller \
    HF_HUB_DISABLE_TELEMETRY=1 \
    HF_HOME=/tmp/huggingface

WORKDIR /opt/yaziya-dok
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY tests ./tests
COPY pytest.ini .

# Konteyner kullanıcısının ev klasörü yok (HOME=/): indirme aracının geçici dosyaları /tmp'ye yazılır (HF_HOME).
# Boş Docker birimi ilk bağlandığında bu klasörün iznini alır; servis ana bilgisayar kullanıcısıyla (UID/GID) yazar.
RUN mkdir -p /modeller && chmod 0777 /modeller

WORKDIR /app
EXPOSE 8000
# Erişim kaydı kapalı: konuşma içeriğiyle ilgili hiçbir şey günlüğe düşmez.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
