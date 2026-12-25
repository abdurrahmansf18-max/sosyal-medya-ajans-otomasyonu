import { basename } from "node:path";
import { dosyaVarMi, jsonOku, atomikJsonYaz, kilitle, klasorIcinde, veriYolu, type KilitAyari } from "./dosya";
import { PanelHatasi } from "./hata";
import { dogrula } from "./sema";
import { BASLIK_EN_UZUN, baslikTemizle, hesapBagliMi, type OnayKaydi } from "./tipler";
import { alanAdlari } from "./alanlar";
import { kaynakNotuOzeti, type VideoKaynagi } from "./kaynaklar";
import { kaliteOzeti } from "./kalite";
import { ONAY_LISTESI, yapilandirma } from "./yapilandirma";
import { yayinBaslat } from "./yayin";
import { takvimOku, yayinPlani } from "./yayin-takvimi";

export interface OnayListesi {
  videolar: OnayKaydi[];
}

export function onayListesiYolu(): string {
  return veriYolu(yapilandirma().calismaDizini, ONAY_LISTESI)!;
}

/** Listeyi okur. Dosya yoksa boş liste (henüz onaya sunulmuş video yok). */
export async function onayListesiOku(): Promise<OnayListesi> {
  try {
    return await jsonOku<OnayListesi>(onayListesiYolu());
  } catch (e: any) {
    if (e?.code === "ENOENT") return { videolar: [] };
    throw new PanelHatasi("ONAY_LISTESI_OKUNAMADI", `Onay listesi okunamadı: ${e?.code ?? e?.message ?? e}`, 500);
  }
}

/** Kaydın videosunun dosya yolu; yol kuralına uymuyorsa null. */
export function videoYolu(k: Pick<OnayKaydi, "calistirma_klasoru" | "video_dosyasi">): string | null {
  const klasor = veriYolu(yapilandirma().calismaDizini, k.calistirma_klasoru);
  return klasor ? klasorIcinde(klasor, k.video_dosyasi) : null;
}

/** Videonun bilgilerinin kaynakları (çalıştırmanın `kaynak-notu.json` dosyası); not yoksa veya okunamazsa yok. */
async function videoKaynaklari(k: Pick<OnayKaydi, "calistirma_klasoru">): Promise<VideoKaynagi[] | undefined> {
  const klasor = veriYolu(yapilandirma().calismaDizini, k.calistirma_klasoru);
  const yol = klasor ? klasorIcinde(klasor, "kaynak-notu.json") : null;
  if (!yol) return undefined;
  return kaynakNotuOzeti(await jsonOku(yol).catch(() => null));
}

/**
 * Ekranda gösterilecek liste: her kayda videonun bulunup bulunmadığı, çalıştırma kimliği, alanın adı, bilgilerin
 * kaynakları ve kalite kontrolünün özeti eklenir.
 */
export async function onayListesiGorunumu() {
  const [liste, adlar] = await Promise.all([onayListesiOku(), alanAdlari()]);
  return Promise.all(
    liste.videolar.map(async (k) => {
      const yol = videoYolu(k);
      const alan = k.icerik_alani ?? "bilim";
      return {
        ...k,
        video_var: yol ? await dosyaVarMi(yol) : false,
        calistirma_id: basename(k.calistirma_klasoru),
        alan_adi: adlar[alan] ?? alan,
        paylasilabilir: hesapBagliMi(k),
        kaynaklar: await videoKaynaklari(k),
        kalite: await kaliteOzeti(veriYolu(yapilandirma().calismaDizini, k.calistirma_klasoru)),
      };
    }),
  );
}

export interface KararIstegi {
  video_id: string;
  karar: "onaylandi" | "reddedildi";
  karar_veren: string;
  not?: string;
}

/**
 * Onay/ret kararını yazar (sözleşme kilit kuralı): kilit altında dosya yeniden okunur, yalnızca
 * ilgili kaydın `durum` ve `karar` alanları değişir, şemaya göre doğrulanır ve atomik yazılır.
 * Karar yalnızca `bekliyor` durumundaki videoya verilebilir; verilmiş karar değiştirilemez.
 */
export async function kararVer(istek: KararIstegi, simdi = new Date(), kilit?: KilitAyari): Promise<OnayKaydi> {
  if (istek.karar !== "onaylandi" && istek.karar !== "reddedildi") {
    throw new PanelHatasi("GECERSIZ_ISTEK", "karar 'onaylandi' veya 'reddedildi' olmalı.", 422);
  }
  const karar_veren = String(istek.karar_veren ?? "").trim();
  if (!karar_veren) throw new PanelHatasi("GECERSIZ_ISTEK", "Karar verenin adı boş olamaz.", 422);
  const not = typeof istek.not === "string" ? istek.not.trim() : "";

  const yol = onayListesiYolu();
  return kilitle(
    yol,
    async () => {
      const liste = await onayListesiOku();
      const kayit = liste.videolar.find((v) => v.video_id === istek.video_id);
      if (!kayit) throw new PanelHatasi("VIDEO_BULUNAMADI", `${istek.video_id} onay listesinde yok.`, 404);
      if (kayit.durum !== "bekliyor") {
        throw new PanelHatasi("KARAR_VERILMIS", `${istek.video_id} için karar zaten verilmiş (durum: ${kayit.durum}); değiştirilemez.`, 409);
      }
      kayit.durum = istek.karar;
      kayit.karar = { karar_veren, zaman: simdi.toISOString().replace(/\.\d{3}Z$/, "Z"), ...(not ? { not } : {}) };
      const hata = dogrula("onay-listesi", liste);
      if (hata) throw new PanelHatasi("SEMA_HATASI", `Onay listesi şemaya uymuyor; yazılmadı: ${hata}`, 500);
      await atomikJsonYaz(yol, liste);
      return kayit;
    },
    kilit,
  );
}

/**
 * Videonun başlığını değiştirir (Videolar ekranındaki kart). Başlık yalnızca panelde ve şefin geçmiş özetinde görünür;
 * Instagram'a giden metin `aciklama_metni` ile `etiketler`dir ve ona dokunulmaz. Bu yüzden her durumdaki videonun
 * (onaylanmış, yayınlanmış dahil) başlığı değiştirilebilir. Kilit altında dosya yeniden okunur, yalnızca kaydın
 * `baslik` alanı değişir, şemaya göre doğrulanır ve atomik yazılır. Başlık aynıysa dosyaya yazılmaz.
 */
export async function baslikDegistir(video_id: string, ham: unknown, kilit?: KilitAyari): Promise<OnayKaydi> {
  if (typeof ham !== "string") throw new PanelHatasi("GECERSIZ_ISTEK", "baslik metin olmalı.", 422);
  const baslik = baslikTemizle(ham);
  if (!baslik) throw new PanelHatasi("GECERSIZ_ISTEK", "Başlık boş olamaz.", 422);
  if ([...baslik].length > BASLIK_EN_UZUN) {
    throw new PanelHatasi("GECERSIZ_ISTEK", `Başlık en çok ${BASLIK_EN_UZUN} karakter olabilir.`, 422);
  }

  const yol = onayListesiYolu();
  return kilitle(
    yol,
    async () => {
      const liste = await onayListesiOku();
      const kayit = liste.videolar.find((v) => v.video_id === video_id);
      if (!kayit) throw new PanelHatasi("VIDEO_BULUNAMADI", `${video_id} onay listesinde yok.`, 404);
      if (kayit.baslik === baslik) return kayit;
      kayit.baslik = baslik;
      const hata = dogrula("onay-listesi", liste);
      if (hata) throw new PanelHatasi("SEMA_HATASI", `Onay listesi şemaya uymuyor; yazılmadı: ${hata}`, 500);
      await atomikJsonYaz(yol, liste);
      return kayit;
    },
    kilit,
  );
}

export type KararYayinSonucu = OnayKaydi & {
  yayin_calistirmasi?: { calistirma_id: string; calistirma_klasoru: string };
  yayin_hatasi?: string;
  /** Paylaşım takvimi açık: video hemen değil, sırası gelince paylaşılır. */
  takvimde?: { zaman?: string };
  /** İçerik alanının bağlı hesabı yok: onaylandı ama paylaşılmaz. */
  hesap_yok?: true;
};

/**
 * Kararı kaydeder; onay verilmişse yayını otomatik başlatır. Paylaşım takvimi açıksa yayın
 * başlatılmaz: video takvim sırasına girer.
 * Çalıştırıcıya ulaşılamazsa onay korunur, hata `yayin_hatasi` olarak döner.
 */
export async function kararVerVeYayinla(
  istek: KararIstegi,
  simdi = new Date(),
  kilit?: KilitAyari,
): Promise<KararYayinSonucu> {
  const kayit = await kararVer(istek, simdi, kilit);
  if (istek.karar !== "onaylandi") return kayit;
  if (!hesapBagliMi(kayit)) return { ...kayit, hesap_yok: true };
  try {
    if ((await takvimOku()).etkin) {
      const plan = await yayinPlani().catch(() => null); // zaman yalnızca bilgi içindir
      const zaman = plan?.sira.find((v) => v.video_id === kayit.video_id)?.zaman;
      return { ...kayit, takvimde: zaman ? { zaman } : {} };
    }
    const yayin_calistirmasi = await yayinBaslat(kayit.video_id);
    return { ...kayit, yayin_calistirmasi };
  } catch (e: any) {
    return { ...kayit, yayin_hatasi: String(e?.mesaj ?? e?.message ?? e) };
  }
}
