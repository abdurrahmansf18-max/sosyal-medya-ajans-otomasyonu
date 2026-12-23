import { readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { type Mod, modOku } from "./ayarlar.js";
import { denemeOku, denemeYaz } from "./deneme.js";
import { atomikJsonYaz, klasorIcindeYol, veriYolu } from "./dosya.js";
import { AracHatasi } from "./hatalar.js";
import { type Gonderi, InstagramIstemcisi, type ReelsParametreleri, type VideoKaynagi, type YayinDefteri } from "./instagram.js";
import { ANA_HESAP, type KilitAyari, type OnayKaydi, YAYINLANABILIR, kaydiGuncelle, kayitHesabi, onayListesiOku } from "./onay.js";
import type { Dogrulayici } from "./sema.js";
import type { TunelAcici } from "./tunel.js";

/** Videonun Instagram'a ulaşma yolu: doğrudan yükleme (varsayılan) veya Quick Tunnel adresi (yedek). */
export type YuklemeYontemi = "dogrudan" | "tunel";

export interface YayinIstegi {
  video_id: string;
  onay_listesi_dosyasi?: string;
  yayin_modu?: Mod;
}

export interface YayinSonucu {
  video_id: string;
  medya_id: string;
  permalink?: string;
  yayin_zamani: string;
  yayin_modu: Mod;
}

/** Bir işin çalıştığı ortam; her işte yeniden kurulur (ayarlar önbelleğe alınmaz). */
export interface Ortam {
  calismaDizini: string;
  ayarlarDosyasi: string;
  token: string;
  kullaniciId: string;
  graphUrl: string;
  graphSurum: string;
  fetch: typeof fetch;
  simdi: () => Date;
  bekle: (ms: number) => Promise<void>;
  dogrulayici: Dogrulayici;
  tunel: TunelAcici;
  yuklemeYontemi: YuklemeYontemi;
  kilit: KilitAyari;
  durumAraligiMs: number;
  durumSuresiMs: number;
  kayit: (bilgi: object, mesaj: string) => void;
}

export const VARSAYILAN_ONAY_LISTESI = "veri/onay-listesi.json";

/** Sahne planında bu araçlarla üretilmiş sahne varsa gönderi yapay zekâ etiketiyle yapılır. */
const YAPAY_ZEKA_ARACLARI = new Set(["wan-uret", "gorsel-uret"]);

export function utcSimdi(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Gönderi açıklaması: onay kaydındaki metin olduğu gibi + etiketler (onaydan sonra metin değişmez). */
export function aciklamaOlustur(kayit: Pick<OnayKaydi, "aciklama_metni" | "etiketler">): string {
  const etiketler = kayit.etiketler.join(" ").trim();
  return etiketler ? `${kayit.aciklama_metni}\n\n${etiketler}` : kayit.aciklama_metni;
}

/**
 * `sahne-plani.json` içinde `arac` değeri wan-uret veya gorsel-uret olan sahne var mı?
 * Dosya yoksa veya okunamazsa güvenli taraf seçilir: etiket eklenir (yapay zekâ içeriği
 * etiketsiz paylaşılmasın) ve kayda uyarı yazılır.
 */
export async function yapayZekaIceriyorMu(calistirmaKlasoru: string, kayit: Ortam["kayit"]): Promise<boolean> {
  try {
    const plan = JSON.parse(await readFile(join(calistirmaKlasoru, "sahne-plani.json"), "utf8"));
    if (!Array.isArray(plan?.sahneler)) throw new Error("sahneler dizisi yok");
    return plan.sahneler.some((s: any) => YAPAY_ZEKA_ARACLARI.has(s?.arac));
  } catch (e: any) {
    kayit({ hata: e?.code ?? e?.message }, "sahne-plani.json okunamadı; güvenli taraf: yapay zekâ etiketi eklenecek");
    return true;
  }
}

/** Aynı videonun aynı anda iki kez yayınlanmasını önler (çift gönderi olmasın). */
const surenYayinlar = new Set<string>();

export async function yayinla(istek: YayinIstegi, o: Ortam, ilerleme: (oran: number) => void): Promise<YayinSonucu> {
  // 1) Onay kontrolü (kodla). Geçmezse: Instagram'a istek yok, yükleme/tünel yok, liste değişmez.
  const listeYolu = veriYolu(o.calismaDizini, istek.onay_listesi_dosyasi ?? VARSAYILAN_ONAY_LISTESI, "onay_listesi_dosyasi");
  const liste = await onayListesiOku(listeYolu, o.dogrulayici);
  const kayit = liste.videolar.find((v) => v.video_id === istek.video_id);
  if (!kayit) throw new AracHatasi("ONAY_YOK", `${istek.video_id} onay listesinde yok; yayınlanmadı.`);
  if (!YAYINLANABILIR.has(kayit.durum)) {
    throw new AracHatasi("ONAY_YOK", `${istek.video_id} onaylanmamış (durum: ${kayit.durum}); yayınlanmadı.`);
  }
  if (kayitHesabi(kayit) !== ANA_HESAP) {
    throw new AracHatasi(
      "HESAP_YOK",
      `${istek.video_id} "${kayit.icerik_alani ?? "bilim"}" içerik alanında; bu alanın bağlı Instagram hesabı yok, yayınlanmadı.`,
    );
  }
  if (surenYayinlar.has(istek.video_id)) {
    throw new AracHatasi("YAYIN_SURUYOR", `${istek.video_id} için başka bir yayın işi sürüyor; ikinci kez yayınlanmadı.`);
  }

  // 2) Mod: istekteki yayin_modu (yalnızca testler) → ayarlar.json → yoksa/okunamazsa sahte.
  const mod: Mod = istek.yayin_modu ?? modOku(o.ayarlarDosyasi);
  o.kayit({ video_id: istek.video_id, durum: kayit.durum, mod }, "onay kontrolü geçti");
  ilerleme(0.1);

  surenYayinlar.add(istek.video_id);
  let yayinlananMedya: string | undefined; // gerçek modda Instagram'da yayınlanan medya kimliği
  let yazilanYayinJson: string | undefined;
  try {
    // 3) Video ve parametreler.
    const klasor = veriYolu(o.calismaDizini, kayit.calistirma_klasoru, "calistirma_klasoru");
    const videoYolu = klasorIcindeYol(klasor, kayit.video_dosyasi, "video_dosyasi");
    const bilgi = await stat(videoYolu).catch(() => null);
    if (!bilgi?.isFile()) {
      throw new AracHatasi("VIDEO_BULUNAMADI", `Video dosyası bulunamadı: ${kayit.calistirma_klasoru}/${kayit.video_dosyasi}`);
    }
    const parametreler: ReelsParametreleri = {
      media_type: "REELS",
      caption: aciklamaOlustur(kayit),
      share_to_feed: "true",
    };
    if (await yapayZekaIceriyorMu(klasor, o.kayit)) parametreler.is_ai_generated = "true";
    ilerleme(0.2);

    // 4) Yayın.
    let medya: Gonderi;
    if (mod === "sahte") {
      // Sahte mod: Instagram'a ve internete istek yok, video yüklenmez, tünel açılmaz; gönderilecek parametreler kayda yazılır.
      o.kayit({ parametreler, yukleme_yontemi: o.yuklemeYontemi }, "sahte mod: Instagram'a gönderilecek parametreler");
      medya = { medya_id: `sahte-${istek.video_id}` };
    } else {
      if (!o.token) throw new AracHatasi("ANAHTAR_YOK", "Gerçek mod için INSTAGRAM_ACCESS_TOKEN tanımlı değil (.env).");
      if (!o.kullaniciId) throw new AracHatasi("HESAP_KIMLIGI_YOK", "Gerçek mod için INSTAGRAM_USER_ID tanımlı değil (.env).");
      const istemci = new InstagramIstemcisi({
        token: o.token,
        graphUrl: o.graphUrl,
        surum: o.graphSurum,
        fetch: o.fetch,
        bekle: o.bekle,
        durumAraligiMs: o.durumAraligiMs,
        durumSuresiMs: o.durumSuresiMs,
        kayit: o.kayit,
      });
      // Çift paylaşım koruması: önceki yayın isteği varsa sonucu bilinmeden yeni gönderi açılmaz.
      const onceki = await denemeOku(klasor, o.dogrulayici);
      const defter: YayinDefteri = {
        ...(onceki ? { onceki: { konteyner: onceki.konteyner_id, zaman: new Date(onceki.zaman) } } : {}),
        dahaOnceDenendi: Boolean(onceki) || kayit.durum === "yayin_hatasi",
        enErken: new Date(Date.parse(kayit.olusturma_zamani) - 24 * 3600_000), // bilgisayar saati kaymış olabilir
        istendi: (konteyner_id) =>
          denemeYaz(klasor, { video_id: istek.video_id, konteyner_id, asama: "yayin_istendi", zaman: utcSimdi(o.simdi()) }),
        yayinlandi: async (konteyner_id, medya_id) => {
          yayinlananMedya = medya_id;
          // Yazılamazsa yayın yine başarılıdır; sonraki deneme gönderiyi hesaptan bulur.
          await denemeYaz(klasor, { video_id: istek.video_id, konteyner_id, asama: "yayinlandi", medya_id, zaman: utcSimdi(o.simdi()) }).catch(
            (e) => o.kayit({ medya_id, kod: e?.kod }, "yayin-denemesi.json güncellenemedi"),
          );
        },
      };
      const gonder = (kaynak: VideoKaynagi) => {
        ilerleme(0.3);
        return istemci.reelsYayinla(o.kullaniciId, parametreler, kaynak, ilerleme, defter);
      };
      if (onceki?.asama === "yayinlandi" && onceki.medya_id) {
        o.kayit({ medya_id: onceki.medya_id }, "video önceki denemede yayınlanmış; yalnızca sonuç kaydediliyor");
        medya = { ...(await istemci.gonderiBilgisi(onceki.medya_id)), zaman: onceki.zaman };
      } else if (o.yuklemeYontemi === "dogrudan") {
        // Video baytları rupload.facebook.com'a doğrudan yüklenir; herkese açık adres ve tünel gerekmez.
        o.kayit({ parametreler }, "Instagram'a gönderilen parametreler (video: doğrudan yükleme)");
        medya = await gonder({ tur: "dosya", videoYolu });
      } else {
        const tunel = await o.tunel.ac(videoYolu);
        try {
          o.kayit({ parametreler }, "Instagram'a gönderilen parametreler (video_url: tünel adresi)");
          medya = await gonder({ tur: "url", videoUrl: tunel.videoUrl });
        } finally {
          await tunel.kapat(); // başarılı veya hatalı: video artık tünelden sunulmaz
        }
      }
      yayinlananMedya = medya.medya_id;
    }

    // 5) Sonucun kaydı: yayin.json, sonra onay kaydı (kilitle).
    const zaman = medya.zaman ?? utcSimdi(o.simdi());
    const sonuc: YayinSonucu = { video_id: istek.video_id, medya_id: medya.medya_id, yayin_zamani: zaman, yayin_modu: mod };
    if (medya.permalink) sonuc.permalink = medya.permalink;
    const semaHatasi = o.dogrulayici.dogrula("yayin-sonucu", sonuc);
    if (semaHatasi) throw new AracHatasi("SONUC_GECERSIZ", `Sonuç yayin-sonucu şemasına uymuyor: ${semaHatasi}`);
    yazilanYayinJson = join(klasor, "yayin.json");
    await atomikJsonYaz(yazilanYayinJson, sonuc);
    await kaydiGuncelle(
      listeYolu,
      istek.video_id,
      (k) => {
        k.durum = "yayinlandi";
        k.yayin = { medya_id: sonuc.medya_id, ...(sonuc.permalink ? { permalink: sonuc.permalink } : {}), zaman };
        delete k.hata; // başarılı yeniden denemede hata kaldırılır
      },
      o.dogrulayici,
      o.kilit,
    );
    ilerleme(1);
    return sonuc;
  } catch (e: any) {
    const hata = e instanceof AracHatasi ? e : new AracHatasi("BEKLENMEYEN_HATA", String(e?.message ?? e));
    if (yayinlananMedya) {
      // Gönderi Instagram'da yayında ama kayıt yazılamadı: yayin_hatasi YAZILMAZ (yeniden deneme çift gönderi açardı).
      throw new AracHatasi("YAYIN_KAYDEDILEMEDI", `Gönderi yayınlandı (medya_id ${yayinlananMedya}) ama sonuç kaydedilemedi (${hata.kod}: ${hata.mesaj}).`);
    }
    // yayin.json yalnızca başarılı yayında bulunur: kayıt güncellenemediyse geri alınır.
    if (yazilanYayinJson) await rm(yazilanYayinJson, { force: true }).catch(() => {});
    // Onay kontrolünden sonra başarısız yayın → kayıt yayin_hatasi + hata (sözleşme).
    try {
      await kaydiGuncelle(
        listeYolu,
        istek.video_id,
        (k) => {
          k.durum = "yayin_hatasi";
          k.hata = { kod: hata.kod, mesaj: hata.mesaj };
        },
        o.dogrulayici,
        o.kilit,
      );
    } catch (e2: any) {
      o.kayit({ kod: e2?.kod ?? "?" }, "yayin_hatasi onay listesine yazılamadı");
    }
    throw hata;
  } finally {
    surenYayinlar.delete(istek.video_id);
  }
}
