/**
 * `sohbet`: terminalden şefle konuşma (çalıştırıcının /sohbetler uçlarıyla).
 *   sohbet                     yeni konuşma açar; her satır bir mesajdır (boş satır veya Ctrl+D çıkar)
 *   sohbet --devam <sohbet_id> var olan konuşmayı sürdürür (bağlam korunur)
 *   sohbet --liste             konuşmaları listeler
 *   sohbet [--devam <id>] "<mesaj>"   tek mesaj gönderir, yanıtı yazar ve çıkar (betiklerde)
 */
import { createInterface } from "node:readline";
import type { SohbetMesaji } from "./sohbet.js";

const ADRES = (process.env.CALISTIRICI_ADRESI ?? `http://localhost:${process.env.CALISTIRICI_PORT ?? 8000}`).replace(/\/$/, "");

async function istek(yol: string, init?: RequestInit): Promise<any> {
  // Gövdesiz isteğe JSON içerik türü konmaz; Fastify boş JSON gövdesini reddeder.
  const y = await fetch(ADRES + yol, { ...init, headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...(init?.headers ?? {}) } });
  const govde: any = await y.json().catch(() => ({}));
  if (!y.ok) throw new Error(`${govde.kod ?? `HTTP ${y.status}`}: ${govde.mesaj ?? ""}`);
  return govde;
}

/** Akıştan `sira`'dan itibaren okur, mesajları yazar; bir `bitti` görünce döner. */
async function yanitiBekle(id: string, sira: number): Promise<void> {
  const y = await fetch(`${ADRES}/sohbetler/${encodeURIComponent(id)}/akis?sira=${sira}`, { headers: { accept: "text/event-stream" } });
  if (!y.ok || !y.body) throw new Error(`Akış açılamadı: HTTP ${y.status}`);
  const okuyucu = y.body.getReader();
  const coz = new TextDecoder();
  let artik = "";
  try {
    for (;;) {
      const { value, done } = await okuyucu.read();
      if (done) return;
      artik += coz.decode(value, { stream: true });
      let i: number;
      while ((i = artik.indexOf("\n\n")) >= 0) {
        const parca = artik.slice(0, i);
        artik = artik.slice(i + 2);
        if (!parca.startsWith("data: ")) continue;
        const m = JSON.parse(parca.slice(6)) as SohbetMesaji;
        if (m.tur === "kullanici") continue;
        if (m.tur === "sef") console.log(`\nŞef: ${m.metin}\n`);
        else if (m.tur === "arac") console.log(`  · ${m.metin}`);
        else if (m.tur === "islem") console.log(`  ✓ ${m.metin}`);
        else if (m.tur === "uyari") console.log(`  ! ${m.metin}`);
        else if (m.tur === "bitti") return;
      }
    }
  } finally {
    await okuyucu.cancel().catch(() => undefined);
  }
}

async function gonder(id: string, metin: string): Promise<void> {
  const { sira } = await istek(`/sohbetler/${encodeURIComponent(id)}/mesajlar`, { method: "POST", body: JSON.stringify({ metin }) });
  await yanitiBekle(id, sira + 1);
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  if (argv[0] === "--liste") {
    for (const s of await istek("/sohbetler")) console.log(`${s.sohbet_id}  ${s.son_mesaj_zamani ?? s.olusturma_zamani}  ${s.baslik ?? "(boş)"}`);
    return 0;
  }
  let id: string | undefined;
  const i = argv.indexOf("--devam");
  if (i >= 0) {
    id = argv[i + 1];
    argv.splice(i, 2);
    await istek(`/sohbetler/${encodeURIComponent(id ?? "")}`);
  }
  id ??= (await istek("/sohbetler", { method: "POST" })).sohbet_id as string;

  const tekMesaj = argv.join(" ").trim();
  if (tekMesaj) {
    await gonder(id, tekMesaj);
    console.log(`(sohbet: ${id})`);
    return 0;
  }

  console.log(`Şefle konuşma: ${id}. Yazın ve Enter'a basın; çıkmak için boş satır veya Ctrl+D.`);
  console.log(`Sonra kaldığınız yerden: sohbet --devam ${id}\n`);
  const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: "Siz: " });
  rl.prompt();
  for await (const satir of rl) {
    const metin = satir.trim();
    if (!metin) break;
    rl.pause();
    try {
      await gonder(id, metin);
    } catch (e) {
      console.log(`  ! ${(e as Error).message}`);
    }
    rl.resume();
    rl.prompt();
  }
  rl.close();
  return 0;
}

main().then(
  (k) => process.exit(k),
  (e) => {
    console.error(`Hata: ${(e as Error).message}`);
    process.exit(1);
  },
);
