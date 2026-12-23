# Orkestratör: Claude Code (sabit sürüm) + çalıştırıcı servisi.
# Derleme bağlamı depo köküdür (compose.yml → build.context: ..); hangi dosyaların
# bağlama gireceği Dockerfile.dockerignore'dadır.
FROM node:22.23.5-bookworm-slim AS temel
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl jq procps tzdata python3 python3-venv \
 && rm -rf /var/lib/apt/lists/*
# Orkestratör ve alt ajanlar çıktılarını sozlesme/dogrula.py ile doğrulayabilsin diye.
RUN python3 -m venv /opt/py && /opt/py/bin/pip install --no-cache-dir 'jsonschema[format-nongpl]==4.23.0'
ENV PATH=/opt/py/bin:$PATH

FROM temel AS derleme
WORKDIR /opt/calistirici
COPY orkestrator/package.json orkestrator/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY orkestrator/tsconfig.json ./
COPY orkestrator/src ./src
RUN npm run build

# Testler: docker build -f orkestrator/Dockerfile --target test -t orkestrator-test . && docker run --rm orkestrator-test
FROM derleme AS test
COPY orkestrator/vitest.config.mjs ./
COPY orkestrator/test ./test
COPY sozlesme /opt/sozlesme
# Yaşayan hafızanın başlangıç şablonu (çalışmada /app/hafiza-sablonu; testlerde buradan).
COPY ajans/hafiza-sablonu /opt/hafiza-sablonu
# Ekibin varsayılan içerik alanı kartı (çalışmada /app/alanlar; testlerde buradan).
COPY ajans/alanlar /opt/alanlar
ENV SOZLESME_KLASORU=/opt/sozlesme HAFIZA_SABLONU=/opt/hafiza-sablonu ALANLAR_KLASORU=/opt/alanlar TZ=Europe/Istanbul
RUN chown -R node:node /opt/calistirici
USER node
CMD ["npx", "vitest", "run"]

FROM temel AS calisma
ARG CLAUDE_CODE_SURUMU=2.1.314
RUN npm install -g @anthropic-ai/claude-code@${CLAUDE_CODE_SURUMU} && npm cache clean --force
WORKDIR /opt/calistirici
COPY orkestrator/package.json orkestrator/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=derleme /opt/calistirici/dist ./dist
# Deneme için: sahte Claude komutu (CLAUDE_KOMUTU ile seçilir) ve sözleşmedeki sahte mod davranışıyla yedi sahte araç.
COPY orkestrator/test/sahte-claude.mjs orkestrator/test/sahte-araclar.mjs ./sahte/
# baslat: terminalden tek komutla çalıştırma; ajans: orkestratörün defter tutma komutları; sohbet: şefle konuşma
RUN printf '#!/bin/sh\nexec node /opt/calistirici/dist/cli.js "$@"\n' > /usr/local/bin/baslat \
 && printf '#!/bin/sh\nexec node /opt/calistirici/dist/ajans-cli.js "$@"\n' > /usr/local/bin/ajans \
 && printf '#!/bin/sh\nexec node /opt/calistirici/dist/sohbet-cli.js "$@"\n' > /usr/local/bin/sohbet \
 && chmod +x /usr/local/bin/baslat /usr/local/bin/ajans /usr/local/bin/sohbet ./sahte/sahte-claude.mjs \
 && mkdir -p /home/ajans && chmod 1777 /home/ajans
# HOME her UID için yazılabilir olsun (compose.yml ana bilgisayardaki UID/GID ile çalıştırır).
ENV HOME=/home/ajans \
    DISABLE_AUTOUPDATER=1 \
    CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1 \
    CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 \
    BASH_DEFAULT_TIMEOUT_MS=580000 \
    BASH_MAX_TIMEOUT_MS=600000 \
    TZ=Europe/Istanbul
USER node
WORKDIR /app
EXPOSE 8000
CMD ["node", "/opt/calistirici/dist/index.js"]
