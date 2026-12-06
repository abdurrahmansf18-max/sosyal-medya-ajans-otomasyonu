FROM node:22.23.5-bookworm-slim

ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /opt/panel
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY . .
RUN npm run build \
 # Konteyner ana bilgisayar kullanıcısıyla (UID/GID) çalışır: Next önbelleği ve vitest geçici
 # dosyaları yazılabilsin diye yalnızca bu klasörler yazılabilir yapılır.
 && mkdir -p node_modules/.vite node_modules/.vitest-cache \
 && chmod -R a+rwX .next \
 && chmod a+rwx /opt/panel node_modules/.vite node_modules/.vitest-cache

# Sözleşme ("Çalışma ortamı"): çalışma dizini /app; veri/ → /app/veri, ayarlar.json → /app/ayarlar.json
# (panel için yazılabilir), sozlesme/ → /app/sozlesme (salt okunur, şemalar).
ENV CALISMA_DIZINI=/app \
    AYARLAR_DOSYASI=/app/ayarlar.json \
    SOZLESME_KLASORU=/app/sozlesme \
    UV_THREADPOOL_SIZE=16 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
WORKDIR /app
EXPOSE 3000
CMD ["node", "/opt/panel/node_modules/next/dist/bin/next", "start", "/opt/panel", "-p", "3000", "-H", "0.0.0.0"]
