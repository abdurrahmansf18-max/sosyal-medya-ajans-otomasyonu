# cloudflared (Cloudflare Quick Tunnel) resmî imajdan alınır; bilgisayara kurulmaz.
FROM cloudflare/cloudflared:2026.11.0 AS cloudflared

FROM node:22.23.5-bookworm-slim

COPY --from=cloudflared /usr/local/bin/cloudflared /usr/local/bin/cloudflared
# node:*-slim kök sertifika paketi içermez; cloudflared Cloudflare'e bağlanırken sistem sertifikalarını kullanır.
COPY --from=cloudflared /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt

WORKDIR /opt/dis-erisim
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY tsconfig.json vitest.config.mjs ./
COPY src ./src
COPY test ./test
# Konteyner ana bilgisayar kullanıcısıyla çalışır; vitest önbelleğini yazabilsin.
RUN npm run build \
 && mkdir -p node_modules/.vite node_modules/.vitest-cache \
 && chmod a+rwx /opt/dis-erisim node_modules/.vite node_modules/.vitest-cache \
 && cloudflared --version

EXPOSE 8000
CMD ["node", "/opt/dis-erisim/dist/index.js"]
