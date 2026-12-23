import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { ayarlariKaydet, ayarlariOku, ayarSecenekleri } from "../src/lib/ayarlar";
import { dogrula } from "../src/lib/sema";
import { ortamKur } from "./yardimci";

let o: ReturnType<typeof ortamKur>;
beforeEach(() => {
  o = ortamKur("http://sahte-calistirici:8000");
});

describe("Ayarlar", () => {
  it("test ayar dosyasındaki değerleri okur; seçenekler şemadan gelir, test değerleri sunulmaz", async () => {
    const a = await ayarlariOku();
    expect(a.servisler.orkestrator).toBe("http://sahte-calistirici:8000");
    expect(a.instagram.yayin_modu).toBe("sahte");
    expect(ayarSecenekleri()).toEqual({
      wan_uret_mod: ["yerel", "uzak", "higgsfield"],
      wan_uret_yerel_model: ["LTX-2.5-Fast", "FastWan2.2-TI2V-5B", "Wan2.2-TI2V-5B"],
      gorsel_uret_mod: ["yerel", "uzak"],
      seslendir_saglayici: ["edge-tts", "elevenlabs", "azure"],
      seslendir_varsayilan_ses: ["emma", "ava", "emel", "ahmet"],
      kurgu_fon_muzigi: ["kapali", "az", "orta", "cok"],
      kurgu_ses_efektleri: ["acik", "kapali"],
      video_turu: ["otomatik", "gercek", "animasyon"],
      instagram_yayin_modu: ["gercek"],
      servisler: ["orkestrator", "threejs_render", "wan_uret", "gorsel_uret", "seslendir", "kurgu", "instagram_yayinla", "istatistik_al"],
    });
  });

  it("video_turu ve saglayici kaydedilir: dosya şemaya uygun, yalnızca bu değerler değişti", async () => {
    const once = await ayarlariOku();
    const yeni = structuredClone(once);
    yeni.instagram.yayin_modu = "gercek";
    yeni.seslendir.saglayici = "azure";
    yeni.video_turu = "gercek";
    await ayarlariKaydet(yeni);
    const sonra = JSON.parse(readFileSync(o.ayarYolu, "utf8"));
    expect(dogrula("ayarlar", sonra)).toBeNull();
    const beklenen = structuredClone(once);
    beklenen.instagram.yayin_modu = "gercek";
    beklenen.seslendir.saglayici = "azure";
    beklenen.video_turu = "gercek";
    expect(sonra).toEqual(beklenen);
  });

  it("kurgu bölümü olmayan eski ayar dosyası geçerlidir; müzik seçimi eklenince kaydedilir", async () => {
    const a = await ayarlariOku();
    delete a.kurgu;
    expect(dogrula("ayarlar", a)).toBeNull();
    await ayarlariKaydet({ ...a, kurgu: { fon_muzigi: "kapali" } });
    expect((await ayarlariOku()).kurgu).toEqual({ fon_muzigi: "kapali" });
    await expect(ayarlariKaydet({ ...a, kurgu: { fon_muzigi: "yüksek" } })).rejects.toMatchObject({ kod: "GECERSIZ_AYAR" });
  });

  it("ekranda sunulmayan kayıtlı değer (sahte) geçerli kalır: başka bir ayar değişince korunur", async () => {
    const a = await ayarlariOku();
    a.wan_uret.mod = "sahte";
    a.gorsel_uret.mod = "sahte";
    a.seslendir.saglayici = "sahte";
    await ayarlariKaydet(a);
    await ayarlariKaydet({ ...(await ayarlariOku()), video_turu: "animasyon" });
    expect(JSON.parse(readFileSync(o.ayarYolu, "utf8"))).toEqual({ ...a, video_turu: "animasyon" });
  });

  it("ekran açıkken başka yerden (şef) değişen ayar, ekrandaki kayıtla geri alınmaz", async () => {
    const temel = await ayarlariOku();
    temel.ajan_modelleri = { mimari: "karma", opus_effort: "high", sonnet_effort: "medium", elle: { konu: { model: "opus" } } };
    await ayarlariKaydet(temel);
    // Şef bu arada sesi değiştirdi.
    await ayarlariKaydet({ ...temel, seslendir: { ...temel.seslendir, varsayilan_ses: "ava" } });
    const { elle: _elle, ...hazir } = temel.ajan_modelleri;
    const form = { ...temel, video_turu: "animasyon", kurgu: { fon_muzigi: "az" }, ajan_modelleri: { ...hazir, mimari: "tam_opus" } };
    const sonra = await ayarlariKaydet(form, temel);
    expect(sonra).toEqual({ ...form, seslendir: { ...temel.seslendir, varsayilan_ses: "ava" } });
    expect(JSON.parse(readFileSync(o.ayarYolu, "utf8"))).toEqual(sonra);
  });

  it("şemaya uymayan değer kaydedilmez (geçersiz servis adresi, izinsiz seçenek, eksik alan); dosya değişmez", async () => {
    const once = readFileSync(o.ayarYolu);
    const bozuklar = [
      (a: any) => (a.servisler.kurgu = "bozuk adres"),
      (a: any) => (a.seslendir.saglayici = "google"),
      (a: any) => (a.wan_uret.yerel_model = "Wan3"),
      (a: any) => (a.video_turu = "belirsiz"),
      (a: any) => delete a.instagram,
      (a: any) => (a.gizli_anahtar = "x"),
    ];
    for (const boz of bozuklar) {
      const a = await ayarlariOku();
      boz(a);
      await expect(ayarlariKaydet(a)).rejects.toMatchObject({ kod: "GECERSIZ_AYAR", http: 422 });
    }
    expect(readFileSync(o.ayarYolu).equals(once)).toBe(true);
  });
});
