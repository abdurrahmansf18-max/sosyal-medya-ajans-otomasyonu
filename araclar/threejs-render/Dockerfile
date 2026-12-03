FROM node:22.23.5-bookworm-slim AS base
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
WORKDIR /opt/threejs-render
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
# Yalnızca headless Chromium; Firefox/WebKit ve GPU/CUDA imajı indirilmez.
RUN npx playwright install --with-deps --only-shell chromium \
 && apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core python3 python3-venv \
 && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /opt/validator && /opt/validator/bin/pip install --no-cache-dir 'jsonschema[format-nongpl]==4.26.0'
COPY tsconfig.json vitest.config.mjs ./
COPY src ./src
RUN npm run build
COPY test ./test
RUN mkdir -p node_modules/.vite && chmod a+rwx node_modules/.vite
ENV AYARLAR_DOSYASI=/app/ayarlar.json SOZLESME_KLASORU=/app/sozlesme
WORKDIR /app
EXPOSE 8000
CMD ["node","/opt/threejs-render/dist/index.js"]
