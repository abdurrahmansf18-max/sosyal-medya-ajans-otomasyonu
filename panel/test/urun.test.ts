import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as sahneGet } from "../src/app/api/calistirmalar/[id]/sahne/[no]/route";
import { GET as urunGet } from "../src/app/api/calistirmalar/[id]/urun/route";
import { GET as videoGet } from "../src/app/api/calistirmalar/[id]/video/route";
import { kaliteOzetiKur } from "../src/lib/kalite";
import { calistirmaVideoYaniti, sahneYaniti, urunOzeti } from "../src/lib/urun";
import { ortamKur } from "./yardimci";

const ID = "2026-12-04-1";
let klasor: string;
let o: ReturnType<typeof ortamKur>;
beforeEach(() => {
  o = ortamKur();
  klasor = join(o.dizin, "veri/calistirmalar", ID);
  mkdirSync(join(klasor, "sahneler"), { recursive: true });
});
const planla = (sahne_no: number, cikti_dosyasi: string) => {
  const yol = join(klasor, "sahne-plani.json");
  const p = JSON.parse(readFileSync(yol, "utf8"));
  p.sahneler.find((s: any) => s.sahne_no === sahne_no).cikti_dosyasi = cikti_dosyasi;
  writeFileSync(yol, JSON.stringify(p));
};

describe("Çalıştırmanın ürettikleri", () => {
  it("başlık, sahneler ve bitmiş video; yalnızca dosyası olan sahnenin görüntüsü var", async () => {
    writeFileSync(join(klasor, "sahneler/sahne-3.png"), "png");
    const u = await urunOzeti(ID);
    expect(u.baslik).toBe("Robot kollar dişlileri nasıl bu kadar hassas yerleştirir?");
    expect(u.sahneler.map((s) => s.no)).toEqual([1, 2, 3]);
    expect(u.sahneler[2].medya).toEqual({ url: `/api/calistirmalar/${ID}/sahne/3`, tur: "gorsel" });
    expect(Boolean(u.sahneler[0].medya)).toBe(existsSync(join(klasor, "sahneler/sahne-1.mp4")));
    expect(u.sahneler[0].metin).toBeTruthy();
    expect(u.video_url).toBe("/api/video/v-2026-12-04-1");
  });

  it("henüz dosyası olmayan yeni çalıştırma boş özet döner (çökmez)", async () => {
    expect(await urunOzeti("2026-12-04-3")).toMatchObject({ sahneler: [] });
  });

  it("olmayan veya biçimsiz kimlik 404", async () => {
    for (const id of ["2026-01-01-1", "..", "../../etc"]) {
      await expect(urunOzeti(id)).rejects.toMatchObject({ kod: "CALISTIRMA_BULUNAMADI", http: 404 });
      await expect(sahneYaniti(id, 1, null)).rejects.toMatchObject({ http: 404 });
    }
  });

  it("sahne dosyası aralık destekli sunulur", async () => {
    writeFileSync(join(klasor, "sahneler/sahne-1.mp4"), "0123456789");
    const y = await sahneYaniti(ID, 1, "bytes=2-4");
    expect(y.status).toBe(206);
    expect(y.headers.get("content-type")).toBe("video/mp4");
    expect(await y.text()).toBe("234");
  });

  it("plan çalıştırma klasörünün dışını veya görüntü olmayan dosyayı gösterse de sunulmaz", async () => {
    writeFileSync(join(o.dizin, "gizli.png"), "gizli");
    writeFileSync(join(klasor, "gizli.env"), "ANAHTAR=1");
    for (const yol of ["../../../gizli.png", join(o.dizin, "gizli.png"), "gizli.env", "durum.json"]) {
      planla(1, yol);
      await expect(sahneYaniti(ID, 1, null)).rejects.toMatchObject({ kod: "SAHNE_BULUNAMADI", http: 404 });
      expect((await urunOzeti(ID)).sahneler[0].medya).toBeUndefined();
    }
  });

  it("uç noktalar: özet 200, olmayan sahne 404", async () => {
    const istek = new Request("http://panel/");
    expect((await urunGet(istek, { params: Promise.resolve({ id: ID }) })).status).toBe(200);
    expect((await sahneGet(istek, { params: Promise.resolve({ id: ID, no: "99" }) })).status).toBe(404);
    expect((await sahneGet(istek, { params: Promise.resolve({ id: ID, no: "abc" }) })).status).toBe(404);
  });
});

describe("Kalite kontrolünden geçmeyen video", () => {
  /** Çalıştırmayı KALITE_KONTROLU ile bitmiş, onaya gitmemiş hâle getirir. */
  const kaldir = () => {
    const yol = join(klasor, "durum.json");
    const d = JSON.parse(readFileSync(yol, "utf8"));
    Object.assign(d, { durum: "hata", hata: { kod: "KALITE_KONTROLU", mesaj: "1. sahnede beyaz şerit var." } });
    delete d.video_id;
    writeFileSync(yol, JSON.stringify(d));
    const r = JSON.parse(readFileSync(join(klasor, "kalite-raporu.json"), "utf8"));
    r.sonuc = "kaldi";
    r.bulgular = [
      { tur: "ses_denetlenemedi", seviye: "uyari", mesaj: "Ses kontrol edilemedi: zaman aşımı" },
      { tur: "beyaz_serit", seviye: "hata", sahne_no: 1, baslangic: 0, bitis: 4, mesaj: "1. sahnede görüntünün kenarında beyaz şerit var (sağ kenarda %25)." },
    ];
    r.sef_incelemesi = { sonuc: "kaldi", not: "Düzeltme turundan sonra şerit sürüyor.", zaman: "2026-12-04T07:40:00Z" };
    writeFileSync(join(klasor, "kalite-raporu.json"), JSON.stringify(r));
  };

  it("özet: video kendi klasöründen sunulur, kalite raporunun bulguları önce hatalar gelecek şekilde döner", async () => {
    kaldir();
    const u = await urunOzeti(ID);
    expect(u.video_url).toBe(`/api/calistirmalar/${ID}/video`);
    expect(u.kalite).toMatchObject({ sonuc: "kaldi", sef: { sonuc: "kaldi" } });
    expect(u.kalite!.bulgular.map((b) => [b.tur, b.seviye, b.sahne_no])).toEqual([
      ["beyaz_serit", "hata", 1],
      ["ses_denetlenemedi", "uyari", undefined],
    ]);
    const y = await videoGet(new Request("http://panel/", { headers: { range: "bytes=0-3" } }), { params: Promise.resolve({ id: ID }) });
    expect(y.status).toBe(206);
    expect(y.headers.get("content-type")).toBe("video/mp4");
  });

  it("uç yalnızca onaya gitmemiş, hata ile bitmiş çalıştırmanın videosunu verir", async () => {
    // Onay bekleyen video kendi ucundan sunulur; bu uç vermez.
    await expect(calistirmaVideoYaniti(ID, null)).rejects.toMatchObject({ kod: "VIDEO_DOSYASI_YOK", http: 404 });
    expect((await urunOzeti(ID)).video_url).toBe("/api/video/v-2026-12-04-1");
    for (const id of ["..", "2026-01-01-1", "../../etc"]) await expect(calistirmaVideoYaniti(id, null)).rejects.toMatchObject({ http: 404 });
    kaldir();
    rmSync(join(klasor, "son-video.mp4"));
    expect((await urunOzeti(ID)).video_url).toBeUndefined();
    await expect(calistirmaVideoYaniti(ID, null)).rejects.toMatchObject({ http: 404 });
  });

  it("rapor özeti beklenmeyen alanları ve geçersiz bulguları atar", () => {
    expect(kaliteOzetiKur(null)).toBeUndefined();
    expect(kaliteOzetiKur({ sonuc: "belki", bulgular: [] })).toBeUndefined();
    expect(
      kaliteOzetiKur({ sonuc: "gecti", ses: { denetlendi: false }, bulgular: [{ seviye: "kritik", mesaj: "x" }, { tur: "t", seviye: "uyari", mesaj: "y", gizli: 1 }] }),
    ).toEqual({ sonuc: "gecti", ses: { denetlendi: false }, bulgular: [{ tur: "t", seviye: "uyari", mesaj: "y" }] });
  });
});
