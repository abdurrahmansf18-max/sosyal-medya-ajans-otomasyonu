FROM node:22.23.5-bookworm-slim
WORKDIR /opt/kurgu
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
# Chromium/CUDA/model yok.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 python3-pil python3-venv \
 && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /opt/validator && /opt/validator/bin/pip install --no-cache-dir 'jsonschema[format-nongpl]==4.26.0'
COPY tsconfig.json vitest.config.mjs ./
COPY src ./src
COPY betikler ./betikler
# Montserrat ExtraBold (SIL OFL 1.1; lisans aynı klasörde)
COPY yazi-tipi ./yazi-tipi
# Projeye özel fon müzikleri ve efektler; nasıl üretildikleri: muzik/uret/bestele.py
COPY muzik/*.ogg ./muzik/
RUN npm run build
COPY test ./test
RUN mkdir -p node_modules/.vite && chmod a+rwx node_modules/.vite
ENV AYARLAR_DOSYASI=/app/ayarlar.json SOZLESME_KLASORU=/app/sozlesme
WORKDIR /app
EXPOSE 8000
CMD ["node","/opt/kurgu/dist/index.js"]
