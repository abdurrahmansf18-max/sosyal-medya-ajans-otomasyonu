import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as durumPost } from "../src/app/api/alanlar/[id]/durum/route";
import { POST as geriAlPost } from "../src/app/api/alanlar/[id]/geri-al/route";
import { GET as alanlarGet } from "../src/app/api/alanlar/route";
import { POST as seciliPost } from "../src/app/api/alanlar/secili/route";
import { POST as taslakPost } from "../src/app/api/alanlar/taslaklar/[id]/route";
import { analizVerisi } from "../src/lib/analiz";
import { kararVerVeYayinla, onayListesiGorunumu } from "../src/lib/onay";
import { dogrula } from "../src/lib/sema";
import { hesapBagliMi } from "../src/lib/tipler";
import { yayinBaslat } from "../src/lib/yayin";
import { ornek, ortamKur } from "./yardimci";

/** Çalıştırıcının içerik alanı uçlarını taklit eder (sözleşme → "İçerik alanları"). */
const ALANLAR = ornek("alanlar.json");
const BILIM = { ...ornek("alan-karti.json"), alan_id: "bilim", ad: "Bilim", surum: 1, hesap: "ana", ekip: { kapali: [], ek_talimat: {}, yardimci: [] } };
let kapali = false;
let sunucu: Server;
let adres = "";
const gelen: string[] = [];

function gorunum() {
  return {
    varsayilan: "bilim",
    alanlar: [
      { kart: BILIM, durum: "acik", onay_zamani: "", ekip_yonetir: true },
      ...ALANLAR.alanlar.map((a: any) => ({ ...a, durum: kapali ? "kapali" : a.durum, onceki_surum: 1 })),
    ],
    taslaklar: ALANLAR.taslaklar.filter((t: any) => t.durum === "bekliyor").map((t: any) => ({ ...t, mevcut: ALANLAR.alanlar[0].kart })),
  };
}

beforeAll(async () => {
  sunucu = createServer((istek, yanit) => {
    let govde = "";
    istek.on("data", (p) => (govde += p));
    istek.on("end", () => {
      gelen.push(`${istek.method} ${istek.url} ${govde}`);
      const yaz = (kod: number, g: unknown) => {
        yanit.writeHead(kod, { "content-type": "application/json" });
        yanit.end(JSON.stringify(g));
      };
      if (istek.method === "GET" && istek.url === "/alanlar") return yaz(200, gorunum());
      if (istek.url === "/alanlar/bilim/durum") return yaz(422, { kod: "ALAN_KORUNUYOR", mesaj: "Bilim alanını ekip yönetir." });
      if (istek.url?.includes("t-yok")) return yaz(404, { kod: "TASLAK_BULUNAMADI", mesaj: "Taslak yok." });
      return yaz(200, { tamam: true });
    });
  });
  await new Promise<void>((r) => sunucu.listen(0, "127.0.0.1", r));
  adres = `http://127.0.0.1:${(sunucu.address() as { port: number }).port}`;
});
afterAll(() => sunucu.close());

let o: ReturnType<typeof ortamKur>;
beforeEach(() => {
  kapali = false;
  o = ortamKur(adres);
});

const post = (govde: unknown) => new Request("http://panel", { method: "POST", body: JSON.stringify(govde) });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const ayarlar = () => JSON.parse(readFileSync(o.ayarYolu, "utf8"));
const YEMEK = "yemek-tarifleri";

describe("İçerik alanları (Ayarlar)", () => {
  it("liste: kartlar ve bekleyen taslaklar çalıştırıcıdan; seçili alan ayarlardan, kapalıysa Bilim", async () => {
    let v = await (await alanlarGet()).json();
    expect(v.secili).toBe("bilim");
    expect(v.alanlar.map((a: any) => a.kart.alan_id)).toEqual(["bilim", YEMEK]);
    expect(v.taslaklar).toHaveLength(1);
    expect(v.taslaklar[0].mevcut.alan_id).toBe(YEMEK);

    writeFileSync(o.ayarYolu, JSON.stringify({ ...ayarlar(), icerik_alani: YEMEK }));
    expect((await (await alanlarGet()).json()).secili).toBe(YEMEK);
    kapali = true;
    v = await (await alanlarGet()).json();
    expect(v.secili).toBe("bilim");
  });

  it("alan seçimi yalnızca açık alana; ayar dosyasına icerik_alani yazılır, diğer ayarlar değişmez", async () => {
    const once = ayarlar();
    const y = await seciliPost(post({ alan_id: YEMEK }));
    expect(y.status).toBe(200);
    const sonra = ayarlar();
    expect(sonra.icerik_alani).toBe(YEMEK);
    const { icerik_alani: _i, ...kalan } = sonra;
    expect(kalan).toEqual(once);
    expect(dogrula("ayarlar", sonra)).toBeNull();

    const yok = await seciliPost(post({ alan_id: "tarih" }));
    expect([yok.status, (await yok.json()).kod]).toEqual([404, "ALAN_BULUNAMADI"]);
    kapali = true;
    const kapaliYanit = await seciliPost(post({ alan_id: YEMEK }));
    expect([kapaliYanit.status, (await kapaliYanit.json()).kod]).toEqual([409, "ALAN_KAPALI"]);
    expect((await seciliPost(post({}))).status).toBe(422);
    expect((await seciliPost(post({ alan_id: "bilim" }))).status).toBe(200);
    expect(ayarlar().icerik_alani).toBe("bilim");
  });

  it("taslak kararı, kapatma ve önceki sürüm çalıştırıcıya iletilir; geçersiz istek ve çalıştırıcının reddi hata döner", async () => {
    expect((await taslakPost(post({ karar: "onay" }), params("t-2026-12-24-1"))).status).toBe(200);
    expect(gelen.at(-1)).toBe('POST /alanlar/taslaklar/t-2026-12-24-1/karar {"karar":"onay"}');
    expect((await taslakPost(post({ karar: "belki" }), params("t-2026-12-24-1"))).status).toBe(422);
    const yok = await taslakPost(post({ karar: "ret" }), params("t-yok"));
    expect([yok.status, (await yok.json()).kod]).toEqual([404, "TASLAK_BULUNAMADI"]);

    expect((await durumPost(post({ durum: "kapali" }), params(YEMEK))).status).toBe(200);
    expect(gelen.at(-1)).toBe(`POST /alanlar/${YEMEK}/durum {"durum":"kapali"}`);
    const bilim = await durumPost(post({ durum: "kapali" }), params("bilim"));
    expect([bilim.status, (await bilim.json()).kod]).toEqual([422, "ALAN_KORUNUYOR"]);
    expect((await durumPost(post({ durum: "silinsin" }), params(YEMEK))).status).toBe(422);

    expect((await geriAlPost(post({}), params(YEMEK))).status).toBe(200);
    expect(gelen.at(-1)).toBe(`POST /alanlar/${YEMEK}/geri-al {}`);
  });
});

describe("Bağlı hesabı olmayan alanın videosu", () => {
  function alanliKayit() {
    const l = o.liste();
    l.videolar[0].icerik_alani = YEMEK;
    writeFileSync(o.listeYolu, JSON.stringify(l));
    writeFileSync(join(o.dizin, "veri/alanlar.json"), JSON.stringify(ALANLAR));
    expect(dogrula("onay-listesi", l)).toBeNull();
    return l.videolar[0].video_id as string;
  }

  it("hesap kuralı: hesap yazmıyorsa Bilim ve eski kayıtlar ana hesaba, başka alan hiçbir hesaba", () => {
    expect(hesapBagliMi({})).toBe(true);
    expect(hesapBagliMi({ icerik_alani: "bilim" })).toBe(true);
    expect(hesapBagliMi({ icerik_alani: YEMEK })).toBe(false);
    expect(hesapBagliMi({ icerik_alani: YEMEK, hesap: "ana" })).toBe(true);
    expect(hesapBagliMi({ hesap: "ikinci" })).toBe(false);
  });

  it("onay ekranı alanın adını ve paylaşılamayacağını gösterir; onaylanınca yayın başlatılmaz, elle de başlatılamaz", async () => {
    const id = alanliKayit();
    const g = await onayListesiGorunumu();
    expect(g.find((v) => v.video_id === id)).toMatchObject({ alan_adi: "Yemek tarifleri", paylasilabilir: false });
    expect(g.filter((v) => v.video_id !== id).every((v) => v.paylasilabilir && v.alan_adi === "Bilim")).toBe(true);

    const oncekiIstek = gelen.length;
    const sonuc = await kararVerVeYayinla({ video_id: id, karar: "onaylandi", karar_veren: "kullanici" });
    expect(sonuc).toMatchObject({ durum: "onaylandi", hesap_yok: true });
    expect(sonuc.yayin_calistirmasi).toBeUndefined();
    await expect(yayinBaslat(id)).rejects.toMatchObject({ kod: "HESAP_YOK", http: 409 });
    expect(gelen.length).toBe(oncekiIstek); // çalıştırıcıya hiçbir istek gitmedi
  });
});

describe("Analiz: başka içerik alanlarının konu alanları", () => {
  it("konu önerilerinde ve gönderilerde serbest konu alanı adları; içerik alanı öneride korunur", async () => {
    mkdirSync(join(o.dizin, "veri/hafiza"), { recursive: true });
    mkdirSync(join(o.dizin, "veri/analiz"), { recursive: true });
    writeFileSync(
      join(o.dizin, "veri/hafiza/konu-gecmisi.json"),
      JSON.stringify({ konular: [{ konu_id: "k-1", icerik_alani: YEMEK, alan: "tatli", baslik: "Sufle neden söner?", tarih: "2026-12-20", video_id: "v-9" }] }),
    );
    writeFileSync(join(o.dizin, "veri/analiz/2026-12-21.json"), JSON.stringify({
      rapor_zamani: "2026-12-21T09:00:00Z", donem: "2026-12-01 / 2026-12-21", ozet: "Özet.", one_cikanlar: [],
      konu_onerileri: [
        { icerik_alani: YEMEK, alan: "ana-yemek", oneri: "Et neden dinlendirilir?", gerekce: "Az işlendi." },
        { alan: "matematik", oneri: "Pi sayısı nasıl çıkar?", gerekce: "İyi gitti." },
        { alan: "Kötü Ad!", oneri: "x", gerekce: "y" },
      ],
    }));
    const v = await analizVerisi();
    expect(v.son_rapor!.konu_onerileri).toEqual([
      { icerik_alani: YEMEK, alan: "ana-yemek", oneri: "Et neden dinlendirilir?", gerekce: "Az işlendi." },
      { alan: "matematik", oneri: "Pi sayısı nasıl çıkar?", gerekce: "İyi gitti." },
    ]);
    expect(v.alan_ozeti.map((a) => a.alan).slice(0, 3)).toEqual(["matematik", "robotik", "bilim"]);
  });
});
