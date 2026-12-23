import { writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST } from "../src/app/api/oneriler/[id]/route";
import { GET } from "../src/app/api/oneriler/route";
import { ornek, ortamKur } from "./yardimci";

/** Çalıştırıcının karar ucunu taklit eder (sözleşme → "Şefin ayar değiştirmesi"). */
let sunucu: Server;
let adres = "";
const gelen: string[] = [];
beforeAll(async () => {
  sunucu = createServer((istek, yanit) => {
    let govde = "";
    istek.on("data", (p) => (govde += p));
    istek.on("end", () => {
      gelen.push(`${istek.method} ${istek.url} ${govde}`);
      const kararli = istek.url!.includes("kararli");
      yanit.writeHead(kararli ? 409 : 200, { "content-type": "application/json" });
      yanit.end(JSON.stringify(kararli ? { kod: "ONERI_KARARLI", mesaj: "Karar zaten verilmiş." } : { durum: "onaylandi" }));
    });
  });
  await new Promise<void>((r) => sunucu.listen(0, "127.0.0.1", r));
  adres = `http://127.0.0.1:${(sunucu.address() as { port: number }).port}`;
});
afterAll(() => sunucu.close());

const karar = (id: string, k: unknown) =>
  POST(new Request("http://panel", { method: "POST", body: JSON.stringify({ karar: k }) }), { params: Promise.resolve({ id }) });

describe("Şefin önerileri", () => {
  it("yalnızca karar bekleyenler listelenir; dosya yoksa liste boştur", async () => {
    const o = ortamKur(adres);
    expect(await (await GET()).json()).toEqual([]);
    const ornekler = ornek("oneriler.json");
    writeFileSync(join(o.dizin, "veri/oneriler.json"), JSON.stringify(ornekler));
    const liste = await (await GET()).json();
    expect(liste.length).toBeGreaterThan(0);
    expect(liste.map((x: any) => x.oneri_id)).toEqual(ornekler.oneriler.filter((x: any) => x.durum === "bekliyor").map((x: any) => x.oneri_id).reverse());
  });

  it("karar çalıştırıcıya iletilir; geçersiz karar ve çalıştırıcının reddi hata döner", async () => {
    ortamKur(adres);
    expect((await karar("o-2026-12-23-1", "onay")).status).toBe(200);
    expect(gelen.at(-1)).toBe('POST /oneriler/o-2026-12-23-1/karar {"karar":"onay"}');
    expect((await karar("o-2026-12-23-1", "belki")).status).toBe(422);
    const kararli = await karar("kararli", "ret");
    expect([kararli.status, (await kararli.json()).kod]).toEqual([409, "ONERI_KARARLI"]);
  });
});
