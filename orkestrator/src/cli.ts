/**
 * Terminalden tek komutla çalıştırma başlatır (çalıştırıcının POST /calistir ucunu çağırır)
 * ve bitene kadar olayları gösterir. Kullanım (konteyner içinde):
 *   baslat icerik [--not "..."]
 *   baslat yayin --video-id v-2026-12-04-1
 *   baslat analiz
 * Seçenek: --izleme-yok (yalnızca başlatır, olayları beklemez)
 */
const TURLER = ["icerik", "yayin", "analiz"];
const KULLANIM = 'Kullanım: baslat <icerik|yayin|analiz> [--video-id <id>] [--not "<metin>"] [--izleme-yok]';

function argumanlariOku(argv: string[]) {
  const [tur, ...kalan] = argv;
  if (!tur || !TURLER.includes(tur)) throw new Error(KULLANIM);
  const istek: Record<string, string> = { tur };
  let izle = true;
  for (let i = 0; i < kalan.length; i++) {
    const a = kalan[i];
    if (a === "--video-id") istek.video_id = kalan[++i] ?? "";
    else if (a === "--not") istek.not = kalan[++i] ?? "";
    else if (a === "--izleme-yok") izle = false;
    else throw new Error(`Bilinmeyen seçenek: ${a}\n${KULLANIM}`);
  }
  return { istek, izle };
}

function saat(zaman: string): string {
  return new Date(zaman).toLocaleTimeString("tr-TR", { hour12: false });
}

function satirYaz(olay: any): void {
  const etiket = olay.adim ? `[${olay.adim}]` : olay.ajan ? `[${olay.ajan}]` : "";
  console.log(`${saat(olay.zaman)} ${olay.tur.padEnd(11)} ${etiket} ${olay.mesaj}`.replace(/\s+$/, ""));
}

async function olaylariIzle(adres: string, id: string): Promise<void> {
  const yanit = await fetch(`${adres}/calistirmalar/${id}/olaylar`);
  if (!yanit.ok || !yanit.body) throw new Error(`Olay akışı açılamadı (HTTP ${yanit.status}).`);
  const cozucu = new TextDecoder();
  let tampon = "";
  for await (const parca of yanit.body as unknown as AsyncIterable<Uint8Array>) {
    tampon += cozucu.decode(parca, { stream: true });
    let ayrac: number;
    while ((ayrac = tampon.indexOf("\n\n")) >= 0) {
      const mesaj = tampon.slice(0, ayrac);
      tampon = tampon.slice(ayrac + 2);
      for (const satir of mesaj.split("\n")) {
        if (!satir.startsWith("data: ")) continue;
        const olay = JSON.parse(satir.slice(6));
        satirYaz(olay);
        if (olay.tur === "bitis") return;
      }
    }
  }
}

async function main(): Promise<number> {
  const { istek, izle } = argumanlariOku(process.argv.slice(2));
  const adres = (process.env.CALISTIRICI_ADRESI ?? "http://localhost:8000").replace(/\/$/, "");
  const yanit = await fetch(`${adres}/calistir`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(istek),
  });
  const govde: any = await yanit.json();
  if (yanit.status !== 202) {
    console.error(`Başlatılamadı (HTTP ${yanit.status}): ${govde.kod ?? ""} ${govde.mesaj ?? ""}`);
    return 2;
  }
  console.log(`Çalıştırma başladı: ${govde.calistirma_id} (${govde.calistirma_klasoru})`);
  if (!izle) return 0;
  await olaylariIzle(adres, govde.calistirma_id);
  const durum: any = await (await fetch(`${adres}/calistirmalar/${govde.calistirma_id}`)).json();
  console.log(`Sonuç: ${durum.durum}`);
  return durum.durum === "hata" ? 1 : 0;
}

main().then(
  (kod) => process.exit(kod),
  (hata) => {
    console.error((hata as Error).message);
    process.exit(2);
  },
);
