# cloudflared (Cloudflare Quick Tunnel) resmî imajdan alınır; bilgisayara kurulmaz.
FROM cloudflare/cloudflared:2026.11.0 AS cloudflared

FROM node:22.23.5-bookworm-slim

COPY --from=cloudflared /usr/local/bin/cloudflared /usr/local/bin/cloudflared
# node:*-slim kök sertifika paketi içermez (Node kendi listesini taşır); cloudflared Cloudflare'e
# TLS ile bağlanırken sistem sertifikalarını kullanır. Paket kurmadan aynı imajdaki liste alınır.
COPY --from=cloudflared /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt

WORKDIR /opt/instagram-yayinla
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY tsconfig.json vitest.config.mjs ./
COPY src ./src
COPY test ./test
RUN npm run build \
 # Konteyner ana bilgisayar kullanıcısıyla (UID/GID) çalışır; vitest geçici yapılandırma ve
 # önbellek dosyalarını yazabilsin diye yalnızca bu klasörler yazılabilir yapılır.
 && mkdir -p node_modules/.vite node_modules/.vitest-cache \
 && chmod a+rwx /opt/instagram-yayinla node_modules/.vite node_modules/.vitest-cache \
 && cloudflared --version

# Sözleşme ("Çalışma ortamı"): çalışma dizini /app; veri/, ayarlar.json ve sozlesme/
# compose.yml ile bağlanır (/app/veri, /app/ayarlar.json:ro, /app/sozlesme:ro).
ENV AYARLAR_DOSYASI=/app/ayarlar.json \
    SOZLESME_KLASORU=/app/sozlesme
WORKDIR /app
EXPOSE 8000
CMD ["node", "/opt/instagram-yayinla/dist/index.js"]
