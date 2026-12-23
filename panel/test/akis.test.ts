import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../src/app/api/calistirmalar/[id]/olaylar/route";
import { akistanTopla } from "../src/lib/akis-yaniti";
import { YoklamaAkisi } from "../src/lib/akis";
import { ortamKur } from "./yardimci";

const kodla = new TextEncoder();
const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms));
afterEach(() => vi.unstubAllGlobals());

describe("akistanTopla", () => {
  const akis = (yaz: (d: ReadableStreamDefaultController<Uint8Array>) => void) => new ReadableStream<Uint8Array>({ start: yaz });

  it("bölünmüş parçaları birleştirir, istenen kadarını atlar, yorum satırlarını saymaz", async () => {
    const bayt = kodla.encode('data: {"a":"ığüş"}\n\n: canli\n\ndata: 2\n\ndata: 3\n\n');
    const s = await akistanTopla(
      akis((d) => {
        for (let i = 0; i < bayt.length; i += 5) d.enqueue(bayt.slice(i, i + 5));
      }),
      1,
      { bekleMs: 1000, sessizMs: 20 },
    );
    expect(s).toEqual({ olaylar: ["2", "3"], bitti: false });
    const hepsi = await akistanTopla(akis((d) => (d.enqueue(bayt), d.close())), 0);
    expect(hepsi).toEqual({ olaylar: ['{"a":"ığüş"}', "2", "3"], bitti: true });
  });

  it("yeni olay gelene kadar bekler, gelmezse boş döner", async () => {
    const gec = akis((d) => void setTimeout(() => d.enqueue(kodla.encode("data: 1\n\n")), 60));
    expect((await akistanTopla(gec, 0, { bekleMs: 1000, sessizMs: 10 })).olaylar).toEqual(["1"]);
    expect(await akistanTopla(akis(() => {}), 0, { bekleMs: 30 })).toEqual({ olaylar: [], bitti: false });
  });
});

it("tünel veya paylaşım linkinde canlı olaylar yoklamayla eksiksiz ve yinelenmeden gelir", async () => {
  const o = ortamKur();
  const id = "2026-12-04-1";
  const dosya = join(o.dizin, `veri/calistirmalar/${id}/olaylar.jsonl`);
  const satirlar = readFileSync(dosya, "utf8").trim().split("\n");
  writeFileSync(dosya, satirlar.slice(0, 3).join("\n") + "\n");

  let kesinti = true;
  vi.stubGlobal("fetch", async (yol: string, s: RequestInit) => {
    if (!yol.startsWith("/")) throw Object.assign(new Error("çalıştırıcı yok"), { cause: { code: "ECONNREFUSED" } });
    if (yol.endsWith("atla=3") && kesinti) {
      kesinti = false;
      throw new Error("bağlantı koptu");
    }
    return GET(new Request(`http://x${yol}`, { signal: s.signal }), { params: Promise.resolve({ id }) });
  });
  const gelen: string[] = [];
  const olay = { acildi: 0, hata: 0 };
  const a = new YoklamaAkisi(`/api/calistirmalar/${id}/olaylar`, 20);
  a.onopen = () => void olay.acildi++;
  a.onerror = () => void olay.hata++;
  a.onmessage = (m) => void gelen.push(m.data);
  await vi.waitFor(() => expect(gelen).toHaveLength(3), 5000);
  appendFileSync(dosya, satirlar.slice(3).join("\n") + "\n");
  await vi.waitFor(() => expect(gelen).toHaveLength(satirlar.length), 5000);
  await bekle(100);
  a.close();
  expect(gelen.map((s) => JSON.parse(s))).toEqual(satirlar.map((s) => JSON.parse(s)));
  expect(olay).toEqual({ acildi: 1, hata: 1 });
});
