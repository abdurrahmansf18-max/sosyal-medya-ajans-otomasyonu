#!/bin/sh
# Depodaki n8n akışlarını n8n'e yükler veya n8n'deki akışları depoya geri yazar.
# Kullanım (depo kökünden, n8n çalışırken):
#   sh n8n/akis.sh ice-aktar    n8n/akislar/*.json -> n8n ("active": true olanlar yayınlanır)
#   sh n8n/akis.sh disa-aktar   n8n'deki bütün akışlar -> n8n/akislar/*.json
#   sh n8n/akis.sh yedekle      n8n verisinin (akışlar, çalışma geçmişi, hesap) yedeği -> n8n/yedek/
set -eu
cd "$(dirname "$0")/.."
DC="docker compose"
calistir() { $DC exec -T n8n sh -c "$1" 2>&1 | grep -v '^\[license SDK\]' || true; }

case "${1:-}" in
  ice-aktar)
    $DC exec -T n8n node /n8n-betikler/akislar.mjs denetle /akislar
    calistir "n8n import:workflow --separate --input=/akislar"
    for id in $($DC exec -T n8n node /n8n-betikler/akislar.mjs etkinler /akislar); do
      calistir "n8n publish:workflow --id=$id"
    done
    echo "n8n yayınlanan akışları birkaç saniye içinde etkinleştirir; bekleniyor..."
    sleep 15
    ;;
  disa-aktar)
    calistir "rm -rf /tmp/akislar-ham /tmp/akislar-disa && n8n export:workflow --all --separate --output=/tmp/akislar-ham/ && node /n8n-betikler/akislar.mjs duzenle /tmp/akislar-ham /tmp/akislar-disa"
    $DC cp n8n:/tmp/akislar-disa/. n8n/akislar/
    $DC exec -T n8n node /n8n-betikler/akislar.mjs denetle /tmp/akislar-disa || echo "UYARI: Yukarıdaki HTTP kutularında yanıt biçimini JSON yapın (Türkçe harfler bozulur)."
    echo "Depoya yazıldı: n8n/akislar/ (değişiklikleri git diff ile görün)"
    ;;
  yedekle)
    # Tutarlı kopya için n8n kısa süre durdurulur; yedek gizli bilgi (şifreleme anahtarı, hesap) içerir, depoya girmez.
    hedef="n8n/yedek/$(date +%Y%m%d-%H%M%S)"
    mkdir -p n8n/yedek
    $DC stop n8n
    $DC cp n8n:/home/node/.n8n "$hedef"
    $DC start n8n
    echo "Yedek: $hedef (geri yükleme: n8n/README.md -> Yedekleme)"
    ;;
  *)
    sed -n '2,7p' "$0"; exit 1 ;;
esac
