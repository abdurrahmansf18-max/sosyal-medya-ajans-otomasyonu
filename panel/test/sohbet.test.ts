import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as akisGET } from "../src/app/api/sohbetler/[id]/akis/route";
import { POST as mesajPOST } from "../src/app/api/sohbetler/[id]/mesajlar/route";
import { GET as sohbetGET } from "../src/app/api/sohbetler/[id]/route";
import { GET as listeGET, POST as yeniPOST } from "../src/app/api/sohbetler/route";
import { ortamKur } from "./yardimci";

/** Çalıştırıcının /sohbetler uçlarını taklit eden sunucu (sözleşme → "Şefle konuşma"). */
const SOHBET = { sohbet_id: "s-2026-12-05-1", olusturma_zamani: "2026-12-05T09:00:00Z", durum: "hazir", mesaj_sayisi: 0 };
const MESAJLAR = [
  { zaman: "2026-12-05T09:00:00Z", tur: "kullanici", metin: "Onay bekleyen video var mı?" },
  { zaman: "2026-12-05T09:00:09Z", tur: "sef", metin: "Evet, bir video onay bekliyor." },
  { zaman: "2026-12-05T09:00:09Z", tur: "bitti", metin: "Yanıt tamamlandı." },
];
let sunucu: Server;
let adres = "";
const gelen: { yol: string; govde: string }[] = [];

beforeAll(async () => {
  sunucu = createServer((istek, yanit) => {
    let govde = "";
    istek.on("data", (p) => (govde += p));
    istek.on("end", () => {
      gelen.push({ yol: `${istek.method} ${istek.url}`, govde });
      // Gerçek çalıştırıcı (Fastify) gibi: JSON içerik türüyle boş gövde reddedilir.
      if (!govde && String(istek.headers["content-type"] ?? "").includes("application/json")) {
        yanit.writeHead(400, { "content-type": "application/json" });
        return yanit.end(JSON.stringify({ kod: "GECERSIZ_ISTEK", mesaj: "Body cannot be empty when content-type is set to 'application/json'" }));
      }
      const json = (kod: number, v: unknown) => {
        yanit.writeHead(kod, { "content-type": "application/json" });
        yanit.end(JSON.stringify(v));
      };
      const u = new URL(istek.url ?? "/", "http://x");
      if (istek.method === "POST" && u.pathname === "/sohbetler") return json(201, SOHBET);
      if (istek.method === "GET" && u.pathname === "/sohbetler") return json(200, [SOHBET]);
      if (u.pathname === "/sohbetler/s-2026-12-05-1" && istek.method === "GET") return json(200, { sohbet: SOHBET, mesajlar: MESAJLAR });
      if (u.pathname === "/sohbetler/s-2026-12-05-1/mesajlar") {
        return JSON.parse(govde).metin === "meşgul" ? json(409, { kod: "SOHBET_MESGUL", mesaj: "Şef önceki mesaja yanıt yazıyor." }) : json(202, { sohbet_id: SOHBET.sohbet_id, sira: 3 });
      }
      if (u.pathname === "/sohbetler/s-2026-12-05-1/akis") {
        yanit.writeHead(200, { "content-type": "text/event-stream" });
        const sira = Number(u.searchParams.get("sira"));
        for (const m of MESAJLAR.slice(sira)) yanit.write(`data: ${JSON.stringify(m)}\n\n`);
        return yanit.end();
      }
      json(404, { kod: "SOHBET_BULUNAMADI", mesaj: "yok" });
    });
  });
  await new Promise<void>((r) => sunucu.listen(0, "127.0.0.1", r));
  adres = `http://127.0.0.1:${(sunucu.address() as { port: number }).port}`;
});
afterAll(() => sunucu.close());

const p = (id: string) => ({ params: Promise.resolve({ id }) });

describe("Şefle konuşma (panel → çalıştırıcı)", () => {
  it("konuşma açar, listeler, mesajları okur ve mesajı iletir", async () => {
    ortamKur(adres);
    const yeni = await yeniPOST();
    expect(yeni.status).toBe(201);
    expect(((await yeni.json()) as any).sohbet_id).toBe("s-2026-12-05-1");
    expect(((await (await listeGET()).json()) as any[]).map((s) => s.sohbet_id)).toEqual(["s-2026-12-05-1"]);
    const ayrinti = (await (await sohbetGET(new Request("http://p"), p("s-2026-12-05-1"))).json()) as any;
    expect(ayrinti.mesajlar.map((m: any) => m.tur)).toEqual(["kullanici", "sef", "bitti"]);

    const g = await mesajPOST(new Request("http://p", { method: "POST", body: JSON.stringify({ metin: "Bu hafta robotik ağırlıklı olsun." }) }), p("s-2026-12-05-1"));
    expect(g.status).toBe(202);
    expect(gelen.at(-1)).toEqual({ yol: "POST /sohbetler/s-2026-12-05-1/mesajlar", govde: JSON.stringify({ metin: "Bu hafta robotik ağırlıklı olsun." }) });
  });

  it("canlı akış `sira`'dan itibaren aktarılır", async () => {
    ortamKur(adres);
    const y = await akisGET(new Request("http://p/api/sohbetler/s-2026-12-05-1/akis?sira=1"), p("s-2026-12-05-1"));
    expect(y.headers.get("content-type")).toContain("text/event-stream");
    const turler = (await y.text()).split("\n\n").filter(Boolean).map((s) => JSON.parse(s.slice(6)).tur);
    expect(turler).toEqual(["sef", "bitti"]);
  });

  it("hatalar anlaşılır: boş mesaj 422, meşgul 409, geçersiz kimlik 404, çalıştırıcı yoksa 502", async () => {
    ortamKur(adres);
    expect((await mesajPOST(new Request("http://p", { method: "POST", body: JSON.stringify({ metin: "  " }) }), p("s-2026-12-05-1"))).status).toBe(422);
    const mesgul = await mesajPOST(new Request("http://p", { method: "POST", body: JSON.stringify({ metin: "meşgul" }) }), p("s-2026-12-05-1"));
    expect([mesgul.status, ((await mesgul.json()) as any).kod]).toEqual([409, "SOHBET_MESGUL"]);
    expect((await sohbetGET(new Request("http://p"), p("../../etc"))).status).toBe(404);
    ortamKur("http://127.0.0.1:9");
    const yok = await listeGET();
    expect([yok.status, ((await yok.json()) as any).kod]).toEqual([502, "CALISTIRICI_ERISILEMIYOR"]);
  });
});
