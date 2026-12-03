FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/opt/gorsel-uret
WORKDIR /opt/gorsel-uret
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
WORKDIR /app
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]

FROM base AS test
COPY requirements-test.txt /opt/gorsel-uret/
RUN pip install --no-cache-dir -r /opt/gorsel-uret/requirements-test.txt
COPY app /opt/gorsel-uret/app
COPY tests /opt/gorsel-uret/tests
CMD ["pytest", "-q", "-p", "no:cacheprovider", "/opt/gorsel-uret/tests"]

FROM base AS runtime
COPY app /opt/gorsel-uret/app
