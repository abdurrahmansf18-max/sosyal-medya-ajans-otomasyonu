#!/usr/bin/env bash
# Sosyal Medya Ajans Otomasyonu — Tek Komutla Kurulum Betiği (Linux / WSL2 / macOS)
# Kullanım:
#   ./kur.sh                          # Otomatik GPU tespiti + FastWan2.2 (8 GB) ile tam kurulum
#   ./kur.sh --model LTX-2.5-Fast     # 24 GB ekran kartı (RTX 3090) için LTX-2.5 ile kurulum
#   ./kur.sh --cpu                    # Ekran kartsız kurulum (uzak/sahte mod)
#   ./kur.sh --model-atla             # Model indirmeyi atla (modeller zaten önbellekteyse)
#   ./kur.sh --claude-atla            # Claude giriş adımını atla (.env sonradan doldurulacaksa)
set -euo pipefail

KOK="$(cd "$(dirname "$0")" && pwd)"
cd "$KOK"

GPU_MODU="otomatik"
MODEL_SECIMI=""
MODEL_ATLA=0
CLAUDE_ATLA=0

kullanim() {
  cat <<'EOF'
Kullanım: ./kur.sh [seçenekler]

Seçenekler:
  --model <ad>     Video modeli: FastWan2.2-TI2V-5B (varsayılan, 8 GB GPU),
                   LTX-2.5-Fast (RTX 3090 24 GB) veya Wan2.2-TI2V-5B
  --gpu            NVIDIA GPU katmanlarını zorla etkinleştir
  --cpu            GPU olmadan kur (uzak veya sahte mod için)
  --model-atla     Yerel model indirme adımını atla
  --claude-atla    Claude Code giriş adımını atla
  -h, --yardim     Bu yardımı göster
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --model)
      [ $# -ge 2 ] || { echo "HATA: --model için model adı gerekir." >&2; exit 1; }
      MODEL_SECIMI="$2"
      shift 2
      ;;
    --gpu) GPU_MODU="gpu"; shift ;;
    --cpu) GPU_MODU="cpu"; shift ;;
    --model-atla) MODEL_ATLA=1; shift ;;
    --claude-atla) CLAUDE_ATLA=1; shift ;;
    -h|--yardim|--help) kullanim; exit 0 ;;
    *) echo "Bilinmeyen seçenek: $1" >&2; kullanim; exit 1 ;;
  esac
done

if [ -n "$MODEL_SECIMI" ]; then
  case "$MODEL_SECIMI" in
    LTX-2.5-Fast|FastWan2.2-TI2V-5B|Wan2.2-TI2V-5B) ;;
    *)
      echo "HATA: Geçersiz model: $MODEL_SECIMI" >&2
      echo "Geçerli modeller: LTX-2.5-Fast, FastWan2.2-TI2V-5B, Wan2.2-TI2V-5B" >&2
      exit 1
      ;;
  esac
fi

bilgi() { printf '\n==> %s\n' "$1"; }
uyari() { printf 'UYARI: %s\n' "$1" >&2; }

env_oku() {
  local anahtar="$1"
  [ -f .env ] || return 0
  awk -F= -v k="$anahtar" '
    $0 ~ "^[[:space:]]*" k "=" {
      sub(/^[^=]*=/, "", $0)
      gsub(/\r$/, "", $0)
      val = $0
    }
    END { print val }
  ' .env
}

env_yaz() {
  local anahtar="$1" deger="$2" tmp
  tmp="$(mktemp)"
  awk -v k="$anahtar" -v v="$deger" '
    BEGIN { yazildi = 0 }
    $0 ~ "^[[:space:]]*#?[[:space:]]*" k "=" {
      if (!yazildi) {
        print k "=" v
        yazildi = 1
      }
      next
    }
    { print }
    END { if (!yazildi) print k "=" v }
  ' .env > "$tmp"
  mv "$tmp" .env
}

bilgi "1/7 — Docker ve donanım denetleniyor"
command -v docker >/dev/null 2>&1 || {
  echo "HATA: Docker bulunamadı. Önce Docker Engine veya Docker Desktop kurun." >&2
  exit 1
}
docker info >/dev/null 2>&1 || {
  echo "HATA: Docker servisi çalışmıyor veya erişim izni yok." >&2
  exit 1
}
docker compose version >/dev/null 2>&1 || {
  echo "HATA: Docker Compose v2 (v2.20+) gerekli." >&2
  exit 1
}

if [ "$GPU_MODU" = "otomatik" ]; then
  if command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi -L >/dev/null 2>&1; then
    GPU_MODU="gpu"
    echo "NVIDIA GPU tespit edildi:"
    nvidia-smi --query-gpu=name,memory.total --format=csv,noheader 2>/dev/null || true
  else
    GPU_MODU="cpu"
    uyari "NVIDIA GPU tespit edilmedi; CPU modunda devam ediliyor."
  fi
fi

bilgi "2/7 — Klasörler, .env ve ayarlar.json hazırlanıyor"
mkdir -p veri gizli/claude
if [ ! -f .env ]; then
  cp .env.example .env
  echo ".env dosyası .env.example üzerinden oluşturuldu."
fi

MEVCUT_UID="$(id -u)"
MEVCUT_GID="$(id -g)"
env_yaz "UID" "$MEVCUT_UID"
env_yaz "GID" "$MEVCUT_GID"
env_yaz "COMPOSE_PATH_SEPARATOR" ":"

if [ "$GPU_MODU" = "gpu" ]; then
  env_yaz "COMPOSE_FILE" "docker-compose.yml:araclar/wan-uret/compose.gpu.yml:araclar/gorsel-uret/compose.gpu.yml:araclar/threejs-render/compose.gpu.yml"
  [ -n "$(env_oku LTX_QUANT)" ] || env_yaz "LTX_QUANT" "4bit"
else
  env_yaz "COMPOSE_FILE" "docker-compose.yml"
fi

if [ -n "$MODEL_SECIMI" ]; then
  sed -i.bak -E 's/"yerel_model"[[:space:]]*:[[:space:]]*"[^"]+"/"yerel_model": "'"$MODEL_SECIMI"'"/' ayarlar.json
  rm -f ayarlar.json.bak
fi

AKTIF_MODEL="$(sed -nE 's/.*"yerel_model"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p' ayarlar.json | head -n 1)"
AKTIF_MODEL="${AKTIF_MODEL:-FastWan2.2-TI2V-5B}"
echo "Seçili yerel video modeli: $AKTIF_MODEL (mod: $GPU_MODU)"

bilgi "3/7 — Kimlik bilgileri kontrol ediliyor"
CLAUDE_OAUTH="$(env_oku CLAUDE_CODE_OAUTH_TOKEN)"
CLAUDE_API="$(env_oku ANTHROPIC_API_KEY)"
if [ "$CLAUDE_ATLA" -eq 0 ] && [ -z "$CLAUDE_OAUTH" ] && [ -z "$CLAUDE_API" ]; then
  if [ -t 0 ]; then
    echo "Claude Code anahtarı .env içinde boş."
    printf "Şimdi tarayıcı üzerinden Claude aboneliği girişi yapmak ister misiniz? [E/h]: "
    read -r YANIT
    case "${YANIT:-E}" in
      [Hh]*)
        uyari "Claude girişi atlandı; daha sonra .env içindeki CLAUDE_CODE_OAUTH_TOKEN satırını doldurun."
        ;;
      *)
        docker compose build orkestrator
        echo "Açılan bağlantıda giriş yapıp ekrana çıkan anahtarı kopyalayın:"
        docker compose run --rm -it orkestrator claude setup-token || true
        printf "Çıkan CLAUDE_CODE_OAUTH_TOKEN değerini yapıştırın (boş bırakıp Enter ile geçebilirsiniz): "
        read -rs YENI_CLAUDE_TOKEN
        printf '\n'
        if [ -n "$YENI_CLAUDE_TOKEN" ]; then
          env_yaz "CLAUDE_CODE_OAUTH_TOKEN" "$YENI_CLAUDE_TOKEN"
          echo "CLAUDE_CODE_OAUTH_TOKEN .env içine kaydedildi."
        fi
        ;;
    esac
  else
    uyari "CLAUDE_CODE_OAUTH_TOKEN boş (etkileşimsiz kabuk). Kurulum sonrası .env içine ekleyin."
  fi
fi

if [ "$GPU_MODU" = "gpu" ] && [ "$MODEL_ATLA" -eq 0 ] && [ "$AKTIF_MODEL" = "LTX-2.5-Fast" ]; then
  HF_MEVCUT="$(env_oku HF_TOKEN)"
  if [ -z "$HF_MEVCUT" ] && [ -t 0 ]; then
    echo "LTX-2.5-Fast modelini indirmek için ücretsiz Hugging Face hesabı, model sayfasında lisans onayı"
    echo "ve okuma yetkili bir HF_TOKEN gerekir: https://huggingface.co/Lightricks/LTX-2.5-Diffusers"
    printf "HF_TOKEN değerini yapıştırın (boş bırakılırsa model indirilemez): "
    read -rs YENI_HF_TOKEN
    printf '\n'
    if [ -n "$YENI_HF_TOKEN" ]; then
      env_yaz "HF_TOKEN" "$YENI_HF_TOKEN"
      echo "HF_TOKEN .env içine kaydedildi."
    else
      uyari "HF_TOKEN boş; LTX-2.5-Fast indirilemezse kurulum 5/7 adımında durur. .env içine ekleyip yeniden çalıştırın."
    fi
  fi
fi

bilgi "4/7 — Docker imajları derleniyor (ilk kurulumda birkaç dakika sürebilir)"
docker compose build

if [ "$GPU_MODU" = "gpu" ] && [ "$MODEL_ATLA" -eq 0 ]; then
  bilgi "5/7 — Yerel yapay zekâ modelleri hazırlanıyor ($AKTIF_MODEL + Z-Image-Turbo)"
  docker compose run --rm --no-deps --user 0 --entrypoint sh wan-uret -c "mkdir -p /modeller/hub && chown -R ${MEVCUT_UID}:${MEVCUT_GID} /modeller"
  docker compose run --rm --no-deps --entrypoint python wan-uret /opt/wan-uret/betikler/model_hazirla.py --model "$AKTIF_MODEL" --indir

  docker compose run --rm --no-deps --user 0 --entrypoint sh gorsel-uret -c "mkdir -p /modeller/Z-Image-Turbo /modeller/hf && chown -R ${MEVCUT_UID}:${MEVCUT_GID} /modeller"
  docker compose run --rm --no-deps --entrypoint python gorsel-uret -c '
from pathlib import Path
from huggingface_hub import snapshot_download
hedef = Path("/modeller/Z-Image-Turbo")
if (hedef / "model_index.json").is_file():
    print("Z-Image-Turbo zaten önbellekte hazır:", hedef)
else:
    snapshot_download(
        "Tongyi-MAI/Z-Image-Turbo",
        revision="8baca7f",
        local_dir=str(hedef),
        allow_patterns=["model_index.json","transformer/*","text_encoder/*","vae/*","tokenizer/*","scheduler/*","LICENSE*","README.md"],
    )
    print("Z-Image-Turbo indirildi:", hedef)
'
else
  bilgi "5/7 — Yerel model indirme adımı atlandı"
fi

bilgi "6/7 — Tüm servisler başlatılıyor"
docker compose up -d --wait

bilgi "7/7 — n8n akışları yüklenip etkinleştiriliyor"
N8N_HAZIR=0
for _ in $(seq 1 30); do
  if docker compose exec -T n8n node -e 'fetch("http://127.0.0.1:5678/healthz").then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))' >/dev/null 2>&1; then
    N8N_HAZIR=1
    break
  fi
  sleep 2
done

if [ "$N8N_HAZIR" -eq 1 ]; then
  sh n8n/akis.sh ice-aktar
else
  uyari "n8n sağlık kontrolüne 60 sn içinde yanıt vermedi; hazır olunca 'sh n8n/akis.sh ice-aktar' çalıştırın."
fi

PANEL_PORT="$(env_oku PANEL_PORT)"
N8N_PORT="$(env_oku N8N_PORT)"
PANEL_PORT="${PANEL_PORT:-3000}"
N8N_PORT="${N8N_PORT:-5678}"

printf '\n============================================================\n'
printf 'Kurulum tamamlandı!\n'
printf '============================================================\n'
printf 'Panel            : http://127.0.0.1:%s\n' "$PANEL_PORT"
printf 'n8n Editörü      : http://127.0.0.1:%s  (ilk açılışta sahip hesabı oluşturun)\n' "$N8N_PORT"
printf 'Video Modeli     : %s (LTX_QUANT=%s)\n' "$AKTIF_MODEL" "$(env_oku LTX_QUANT)"
printf 'İlk Video Testi  : docker compose exec orkestrator baslat icerik\n'
printf 'Durum Özeti      : docker compose ps\n'
printf '============================================================\n'
