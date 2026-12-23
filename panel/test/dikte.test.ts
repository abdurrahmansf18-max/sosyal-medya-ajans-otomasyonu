import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as hazirlaPOST } from "../src/app/api/dikte/hazirla/route";
import { POST as diktePOST } from "../src/app/api/dikte/route";
import { DikteOturumu, type Gonder, type SesKaynagi } from "../src/bilesenler/dikte/oturum";
import { wavYap, yerlestir } from "../src/lib/ses";
import { dogrula } from "../src/lib/sema";
import { ornek, SOZLESME } from "./yardimci";

process.env.SOZLESME_KLASORU = SOZLESME;

describe("Mikrofonla yazma: ses ve yazı", () => {
  it("örnekleri 16 kHz tek kanal 16 bit WAV yapar, taşan değeri kırpar", () => {
    const v = new DataView(wavYap(new Float32Array([0, 1, -1, 2])));
    expect(v.byteLength).toBe(44 + 8);
    expect([v.getUint16(22, true), v.getUint32(24, true), v.getUint16(34, true), v.getUint32(40, true)]).toEqual([1, 16_000, 16, 8]);
    expect([44, 46, 48, 50].map((i) => v.getInt16(i, true))).toEqual([0, 32767, -32767, 32767]);
  });

  it("söylenen yazı imlecin olduğu yere, boşlukları doğru girer", () => {
    expect(yerlestir("", "Merhaba.", "")).toEqual({ metin: "Merhaba.", imlec: 8 });
    expect(yerlestir("Yarın", "iki video", "yapalım.")).toEqual({ metin: "Yarın iki video yapalım.", imlec: 15 });
    expect(yerlestir("Yarın ", "iki", " video")).toEqual({ metin: "Yarın iki video", imlec: 9 });
    expect(yerlestir("Yazdıklarım", "", "")).toEqual({ metin: "Yazdıklarım", imlec: 11 });
  });
});

/** Sesin süresi elle ilerletilen kaynak; gönderilen "ses" yalnızca süresini taşır. */
class SahteKaynak implements SesKaynagi {
  sureSn = 0;
  birakildi = false;
  wav = async (sn = this.sureSn) => new Blob([String(sn)]);
  kes(sn: number) {
    this.sureSn -= sn;
  }
  birak() {
    this.birakildi = true;
  }
}

const bekleKi = async (kosul: () => boolean) => {
  for (let i = 0; i < 400 && !kosul(); i++) await new Promise((r) => setTimeout(r, 5));
  expect(kosul()).toBe(true);
};

function kur(yanit: (asama: string, sn: number, onceki: string) => object | Error) {
  const kaynak = new SahteKaynak();
  const cagrilar: string[] = [];
  const gorulen: string[] = [];
  const gonder: Gonder = async (ses, asama, onceki) => {
    const sn = Number(await ses.text());
    cagrilar.push(`${asama} ${sn}`);
    const y = yanit(asama, sn, onceki);
    if (y instanceof Error) throw y;
    return { asama, sure_sn: sn, metin: "", ...y };
  };
  return { kaynak, cagrilar, gorulen, oturum: new DikteOturumu(kaynak, gonder, (y) => gorulen.push(y), 5) };
}

describe("Mikrofonla yazma: konuşmanın akışı", () => {
  it("konuşurken taslağı gösterir, bitince aynı sesi kesin çözümle yeniden dinletir", async () => {
    const { kaynak, cagrilar, gorulen, oturum } = kur((asama) => ({ metin: asama === "taslak" ? "Bu hafta robotik" : "Bu hafta robotik olsun." }));
    kaynak.sureSn = 3;
    await bekleKi(() => gorulen.length === 1);
    expect(gorulen).toEqual(["Bu hafta robotik"]);
    expect(await oturum.bitir()).toEqual({ metin: "Bu hafta robotik olsun." });
    expect(cagrilar).toEqual(["taslak 3", "kesin 3"]);
    expect(kaynak.birakildi).toBe(true);
  });

  it("uzun konuşmayı duraklamadan kesinleştirir; önceki yazı sıradaki bölüme bağlam olur ve ekranda söz kaybolmaz", async () => {
    const onceki: string[] = [];
    const { kaynak, cagrilar, gorulen, oturum } = kur((asama, sn, o) => {
      onceki.push(o);
      if (asama === "taslak") return sn === 20 ? { metin: "bir iki", kesme_sn: 12 } : { metin: "iki üç" };
      return { metin: sn === 12 ? "Bir." : "İki, üç." };
    });
    kaynak.sureSn = 20;
    await bekleKi(() => cagrilar.length === 2);
    await bekleKi(() => kaynak.sureSn === 8);
    expect(gorulen).toEqual(["bir iki"]);
    kaynak.sureSn = 10;
    await bekleKi(() => gorulen.length === 2);
    expect(gorulen[1]).toBe("Bir. iki üç");
    expect(await oturum.bitir()).toEqual({ metin: "Bir. İki, üç." });
    expect(cagrilar).toEqual(["taslak 20", "kesin 12", "taslak 10", "kesin 10"]);
    expect(onceki).toEqual(["", "", "Bir.", "Bir."]);
  });

  it("geçici hatada yeniden dener; kesin çözüm hiç olmazsa taslağı verir ve bildirir", async () => {
    let kesin = 0;
    const gecici = kur((asama) => (asama === "taslak" ? { metin: "taslak" } : ++kesin === 1 ? new Error("ağ") : { metin: "Kesin." }));
    gecici.kaynak.sureSn = 2;
    await bekleKi(() => gecici.gorulen.length === 1);
    expect(await gecici.oturum.bitir()).toEqual({ metin: "Kesin." });

    const kalici = kur((asama) => (asama === "taslak" ? { metin: "taslak yazı" } : new Error("servis kapalı")));
    kalici.kaynak.sureSn = 2;
    await bekleKi(() => kalici.gorulen.length === 1);
    const s = await kalici.oturum.bitir();
    expect([s.metin, s.eksik?.message]).toEqual(["taslak yazı", "servis kapalı"]);
  });

  it("vazgeçince mikrofon bırakılır ve kesin çözüm istenmez", async () => {
    const { kaynak, cagrilar, gorulen, oturum } = kur(() => ({ metin: "x" }));
    kaynak.sureSn = 2;
    await bekleKi(() => gorulen.length === 1);
    oturum.vazgec();
    expect(kaynak.birakildi).toBe(true);
    expect(cagrilar).toEqual(["taslak 2"]);
  });
});

describe("Mikrofonla yazma: panel → yaziya-dok", () => {
  let sunucu: Server;
  let adres = "";
  let gelen = "";
  let yanit: [number, unknown] = [200, {}];

  beforeAll(async () => {
    sunucu = createServer((istek, cevap) => {
      const p: Buffer[] = [];
      istek.on("data", (d) => p.push(d));
      istek.on("end", () => {
        gelen = `${istek.method} ${istek.url} ${Buffer.concat(p).toString("latin1")}`;
        cevap.writeHead(yanit[0], { "content-type": "application/json" });
        cevap.end(JSON.stringify(yanit[1]));
      });
    });
    await new Promise<void>((r) => sunucu.listen(0, "127.0.0.1", r));
    adres = `http://127.0.0.1:${(sunucu.address() as { port: number }).port}`;
    process.env.YAZIYA_DOK_ADRESI = adres;
  });
  afterAll(() => {
    delete process.env.YAZIYA_DOK_ADRESI;
    sunucu.close();
  });

  const istek = (alanlar: Record<string, string | Blob>, site = "same-origin") => {
    const f = new FormData();
    for (const [ad, d] of Object.entries(alanlar)) f.set(ad, d);
    return new Request("http://p/api/dikte", { method: "POST", body: f, headers: { "sec-fetch-site": site } });
  };
  const hazirla = (site = "same-origin") => hazirlaPOST(new Request("http://p/api/dikte/hazirla", { method: "POST", headers: { "sec-fetch-site": site } }));

  it("sesi ve alanları iletir, sonucu olduğu gibi döner", async () => {
    const sonuc = ornek("yazi-sonucu.json");
    expect(dogrula("yazi-sonucu", sonuc)).toBeNull();
    yanit = [200, sonuc];
    const y = await diktePOST(istek({ ses: new Blob(["RIFFses"]), asama: "taslak", onceki: "Merhaba" }));
    expect([y.status, await y.json()]).toEqual([200, sonuc]);
    expect(gelen).toMatch(/^POST \/cozumle /);
    for (const parca of ["RIFFses", 'name="asama"', "taslak", "Merhaba"]) expect(gelen).toContain(parca);

    yanit = [200, { model: "indiriliyor", ilerleme: 0.4 }];
    expect(await (await hazirla()).json()).toEqual({ model: "indiriliyor", ilerleme: 0.4 });
  });

  it("hatalar anlaşılır: sessiz istek 422, servisin hatası kendi koduyla, servis yoksa 503", async () => {
    expect((await diktePOST(istek({ asama: "kesin" }))).status).toBe(422);
    yanit = [409, { kod: "MESGUL", mesaj: "Önceki ses hâlâ yazıya dökülüyor." }];
    const mesgul = await diktePOST(istek({ ses: new Blob(["x"]), asama: "taslak" }));
    expect([mesgul.status, ((await mesgul.json()) as any).kod]).toEqual([409, "MESGUL"]);
    process.env.YAZIYA_DOK_ADRESI = "http://127.0.0.1:9";
    const yok = await hazirla();
    expect([yok.status, ((await yok.json()) as any).kod]).toEqual([503, "SERVIS_ULASILAMIYOR"]);
    process.env.YAZIYA_DOK_ADRESI = adres;
  });

  it("başka sitelerden gelen istek servise iletilmez (403)", async () => {
    gelen = "";
    const y = await diktePOST(istek({ ses: new Blob(["RIFFses"]), asama: "kesin" }, "cross-site"));
    expect([y.status, ((await y.json()) as any).kod]).toEqual([403, "KOKEN_REDDEDILDI"]);
    expect((await hazirla("same-site")).status).toBe(403);
    expect(gelen).toBe("");
  });
});
