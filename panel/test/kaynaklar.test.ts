import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE as kaynakDelete } from "../src/app/api/kaynaklar/[id]/route";
import { GET as kaynaklarGet, POST as kaynaklarPost } from "../src/app/api/kaynaklar/route";
import { kaynakNotuOzeti } from "../src/lib/kaynaklar";
import { onayListesiGorunumu } from "../src/lib/onay";
import { ortamKur } from "./yardimci";

/** Çalıştırıcının kaynak uçlarını taklit eder (sözleşme → "Kaynaklar ve kaynak notu"). */
let sunucu: Server;
let adres = "";
const gelen: { yontem: string; yol: string; govde: any }[] = [];
const KAYIT = {
  kaynak_id: "kyn-2026-12-23-ab12",
  icerik_alani: "yemek-tarifleri",
  tur: "metin",
  baslik: "Hamur notları",
  dosya: "veri/hafiza/kaynaklar/yemek-tarifleri/kyn-2026-12-23-ab12.md",
  karakter: 120,
  ekleyen: "panel",
  eklenme_zamani: "2026-12-23T10:00:00+03:00",
};

beforeAll(async () => {
  sunucu = createServer((istek, yanit) => {
    let govde = "";
    istek.on("data", (p) => (govde += p));
    istek.on("end", () => {
      gelen.push({ yontem: istek.method!, yol: istek.url!, govde: govde ? JSON.parse(govde) : undefined });
      const yaz = (kod: number, g: unknown) => {
        yanit.writeHead(kod, { "content-type": "application/json" });
        yanit.end(JSON.stringify(g));
      };
      if (istek.method === "GET" && istek.url?.startsWith("/kaynaklar")) return yaz(200, { kaynaklar: [{ ...KAYIT, kullanim: { sayi: 2, son: "2026-12-22" } }] });
      if (istek.method === "POST" && istek.url === "/kaynaklar") {
        const g = JSON.parse(govde);
        if (g.alan_id === "dolu") return yaz(409, { kod: "KAYNAK_SINIRI", mesaj: "Bu alanda en çok 30 kaynak olabilir." });
        return yaz(201, { ...KAYIT, tur: g.url ? "baglanti" : g.pdf ? "pdf" : "metin", baslik: g.baslik });
      }
      if (istek.method === "DELETE" && istek.url === "/kaynaklar/kyn-yok") return yaz(404, { kod: "KAYNAK_BULUNAMADI", mesaj: "Kaynak yok." });
      if (istek.method === "DELETE") return yaz(200, KAYIT);
      return yaz(404, { kod: "YOK", mesaj: "yok" });
    });
  });
  await new Promise<void>((r) => sunucu.listen(0, "127.0.0.1", r));
  adres = `http://127.0.0.1:${(sunucu.address() as { port: number }).port}`;
});
afterAll(() => sunucu.close());

beforeEach(() => {
  gelen.length = 0;
  ortamKur(adres);
});

/** Helvetica (WinAnsi) yazılı, her sayfasında bir satır olan küçük bir PDF. WinAnsi'de ğ, ı, ş, İ yoktur; gömülü fontlu gerçek PDF'lerde vardır. */
function pdf(sayfalar: string[]): Buffer {
  const n: string[] = [];
  const sayfaNo = (i: number) => 4 + i * 2;
  n[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  n[2] = `<< /Type /Pages /Kids [${sayfalar.map((_, i) => `${sayfaNo(i)} 0 R`).join(" ")}] /Count ${sayfalar.length} >>`;
  n[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  sayfalar.forEach((m, i) => {
    const akis = `BT /F1 12 Tf 72 720 Td (${m}) Tj ET`;
    n[sayfaNo(i)] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${sayfaNo(i) + 1} 0 R >>`;
    n[sayfaNo(i) + 1] = `<< /Length ${Buffer.byteLength(akis, "latin1")} >>\nstream\n${akis}\nendstream`;
  });
  let s = "%PDF-1.4\n";
  const yer: number[] = [];
  for (let k = 1; k < n.length; k++) {
    yer[k] = Buffer.byteLength(s, "latin1");
    s += `${k} 0 obj\n${n[k]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(s, "latin1");
  s += `xref\n0 ${n.length}\n0000000000 65535 f \n${yer
    .slice(1)
    .map((o) => `${String(o).padStart(10, "0")} 00000 n \n`)
    .join("")}trailer\n<< /Size ${n.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(s, "latin1");
}

const json = (govde: unknown, baslik: Record<string, string> = {}) =>
  new Request("http://panel/api/kaynaklar", { method: "POST", headers: { "content-type": "application/json", ...baslik }, body: JSON.stringify(govde) });
function form(alanlar: Record<string, string | File>, baslik: Record<string, string> = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries(alanlar)) f.set(k, v);
  return new Request("http://panel/api/kaynaklar", { method: "POST", headers: baslik, body: f });
}
const sil = (id: string, baslik: Record<string, string> = {}) =>
  kaynakDelete(new Request(`http://panel/api/kaynaklar/${id}`, { method: "DELETE", headers: baslik }), { params: Promise.resolve({ id }) });

describe("Kullanıcının kaynakları (panel)", () => {
  it("liste çalıştırıcıdan, alan süzgeciyle; kullanım sayısı gelir", async () => {
    const y = await kaynaklarGet(new Request("http://panel/api/kaynaklar?alan=yemek-tarifleri"));
    expect(y.status).toBe(200);
    expect((await y.json()).kaynaklar[0]).toMatchObject({ kaynak_id: KAYIT.kaynak_id, kullanim: { sayi: 2 } });
    expect(gelen[0]).toMatchObject({ yontem: "GET", yol: "/kaynaklar?alan=yemek-tarifleri" });
  });

  it("metin ve bağlantı çalıştırıcıya iletilir; boş not gönderilmez", async () => {
    let y = await kaynaklarPost(json({ alan_id: "yemek-tarifleri", baslik: "Hamur notları", not: "", metin: "Maya 30 °C'de çalışır." }, { "sec-fetch-site": "same-origin" }));
    expect(y.status).toBe(201);
    expect(await y.json()).toMatchObject({ tur: "metin", kullanim: { sayi: 0 } });
    expect(gelen.at(-1)).toMatchObject({ yontem: "POST", yol: "/kaynaklar", govde: { alan_id: "yemek-tarifleri", baslik: "Hamur notları", metin: "Maya 30 °C'de çalışır." } });
    expect(gelen.at(-1)!.govde).not.toHaveProperty("not");

    y = await kaynaklarPost(json({ alan_id: "yemek-tarifleri", baslik: "Ekmek", not: "Yalnızca sıcaklıklar", url: "https://ornek.org/ekmek" }));
    expect(y.status).toBe(201);
    expect(gelen.at(-1)!.govde).toEqual({ alan_id: "yemek-tarifleri", baslik: "Ekmek", not: "Yalnızca sıcaklıklar", url: "https://ornek.org/ekmek" });
  });

  it("PDF: metni sayfa sayfa çıkarılır, dosyanın kendisi gitmez; başlık boşsa dosya adı", async () => {
    const dosya = new File([pdf(["Güç ve çark", "Büyük çark yavas döner"])], "Dişli Notları.pdf", { type: "application/pdf" });
    const y = await kaynaklarPost(form({ alan_id: "bilim", baslik: "", not: "2. sayfa önemli", dosya }));
    expect(y.status).toBe(201);
    const g = gelen.at(-1)!.govde;
    expect(g).toMatchObject({ alan_id: "bilim", baslik: "Dişli Notları", not: "2. sayfa önemli", pdf: { dosya_adi: "Dişli Notları.pdf", sayfa: 2 } });
    expect(g.metin).toBe("Güç ve çark\n\nBüyük çark yavas döner");
    expect(g).not.toHaveProperty("kirpildi");
    expect(JSON.stringify(g)).not.toContain("%PDF");
  });

  it("PDF olmayan dosya ve eksik dosya reddedilir; çalıştırıcıya gidilmez", async () => {
    let y = await kaynaklarPost(form({ alan_id: "bilim", baslik: "x", dosya: new File(["merhaba"], "a.pdf", { type: "application/pdf" }) }));
    expect(y.status).toBe(422);
    expect((await y.json()).kod).toBe("GECERSIZ_PDF");
    y = await kaynaklarPost(form({ alan_id: "bilim", baslik: "x" }));
    expect(y.status).toBe(422);
    y = await kaynaklarPost(new Request("http://panel/api/kaynaklar", { method: "POST", headers: { "content-type": "text/plain" }, body: "x" }));
    expect(y.status).toBe(415);
    expect(gelen).toHaveLength(0);
  });

  it("başka siteden gelen ekleme ve kaldırma istekleri reddedilir", async () => {
    let y = await kaynaklarPost(json({ alan_id: "bilim", baslik: "x", metin: "y" }, { "sec-fetch-site": "cross-site" }));
    expect(y.status).toBe(403);
    expect((await y.json()).kod).toBe("KOKEN_REDDEDILDI");
    y = await sil("kyn-2026-12-23-ab12", { "sec-fetch-site": "same-site" });
    expect(y.status).toBe(403);
    expect(gelen).toHaveLength(0);
  });

  it("kaldırma iletilir; çalıştırıcının hata kodu ve mesajı aynen döner", async () => {
    let y = await sil("kyn-2026-12-23-ab12", { "sec-fetch-site": "same-origin" });
    expect(y.status).toBe(200);
    expect(gelen.at(-1)).toMatchObject({ yontem: "DELETE", yol: "/kaynaklar/kyn-2026-12-23-ab12" });
    y = await sil("kyn-yok");
    expect(y.status).toBe(404);
    expect((await y.json()).kod).toBe("KAYNAK_BULUNAMADI");
    y = await kaynaklarPost(json({ alan_id: "dolu", baslik: "x", metin: "y" }));
    expect(y.status).toBe(409);
    expect(await y.json()).toEqual({ kod: "KAYNAK_SINIRI", mesaj: "Bu alanda en çok 30 kaynak olabilir." });
  });

  it("onay ekranı videonun kaynak notundaki kaynakları gösterir; güvensiz adres atılır", async () => {
    const g = await onayListesiGorunumu();
    const v = g.find((x) => x.calistirma_id === "2026-12-04-1");
    expect(v?.kaynaklar).toEqual([
      { baslik: expect.any(String), tur: "genel" },
      { baslik: expect.any(String), tur: "site", url: "https://en.wikipedia.org/wiki/Gear_train" },
    ]);
    expect(g.filter((x) => x.calistirma_id !== "2026-12-04-1").every((x) => x.kaynaklar === undefined)).toBe(true);
    expect(kaynakNotuOzeti({ kaynaklar: [{ baslik: "a", tur: "site", url: "javascript:alert(1)" }, { baslik: "b", tur: "baska" }] })).toEqual([{ baslik: "a", tur: "site" }]);
    expect(kaynakNotuOzeti({})).toBeUndefined();
  });
});
