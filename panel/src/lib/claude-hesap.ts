import { ayniKokenZorunlu } from "./baglantilar";
import { istek } from "./calistirici";
import { disaridanMi, yerelZorunlu } from "./yerel";
import { PanelHatasi } from "./hata";

/**
 * Ajanların kullandığı Claude aboneliğini panelden değiştirme. Anahtarı panel saklamaz: orkestratöre iletir, orkestratör
 * küçük bir Claude isteğiyle dener ve çalışırsa gizli/claude/hesap.json'a yazar (sözleşme → "Claude hesabı"). Yanıtlarda
 * anahtar ya da bir parçası yer almaz.
 */
export interface ClaudeHesapDurumu {
  kimlik_modu: "abonelik" | "api";
  kaynak: "panel" | "kurulum" | "yok";
  degistirilme?: string;
  deneniyor: boolean;
  /** Yalnızca değiştirme yanıtında: sade sonuç. */
  mesaj?: string;
  /** Yalnızca değiştirme yanıtında: yeni hesabın kullanım sınırı dolu, bu anda açılır. */
  sinir_acilis?: string;
}

export interface ClaudeHesapYaniti extends ClaudeHesapDurumu {
  /** İstek bu bilgisayardan gelmedi (tünel, paylaşım linki): hesap değiştirilemez. */
  disaridan: boolean;
}

/** Orkestratör denemeyi en çok 90 sn sürdürür; panel biraz daha bekler. */
const DEGISTIRME_SURESI_MS = 120_000;

/** Yalnızca bilinen alanlar geçer: orkestratörden beklenmedik bir alan gelse de tarayıcıya gitmez. */
function sadeDurum(g: any): ClaudeHesapDurumu {
  const kimlik_modu = g?.kimlik_modu === "api" ? "api" : "abonelik";
  const kaynak = g?.kaynak === "panel" || g?.kaynak === "kurulum" ? g.kaynak : "yok";
  return {
    kimlik_modu,
    kaynak,
    deneniyor: g?.deneniyor === true,
    ...(typeof g?.degistirilme === "string" ? { degistirilme: g.degistirilme } : {}),
    ...(typeof g?.mesaj === "string" ? { mesaj: g.mesaj } : {}),
    ...(typeof g?.sinir_acilis === "string" ? { sinir_acilis: g.sinir_acilis } : {}),
  };
}

async function hataFirlat(y: Response): Promise<never> {
  const g: any = await y.json().catch(() => null);
  if (y.status === 404 && !g?.kod) {
    throw new PanelHatasi(
      "CALISTIRICI_ESKI",
      "Orkestratör bu özelliği henüz tanımıyor; imajı yeniden derleyin: docker compose up -d --build orkestrator",
      502,
    );
  }
  const http = y.status === 409 || y.status === 422 ? y.status : 502;
  throw new PanelHatasi(g?.kod ?? "CALISTIRICI_HATASI", g?.mesaj ?? `Çalıştırıcı HTTP ${y.status} döndü.`, http);
}

export async function claudeHesapOku(gelen: Request): Promise<ClaudeHesapYaniti> {
  const y = await istek("/claude-hesap", { cache: "no-store" });
  if (!y.ok) await hataFirlat(y);
  return { ...sadeDurum(await y.json()), disaridan: disaridanMi(gelen.headers) };
}

/** Yeni hesabın anahtarını orkestratöre denetir; çalışırsa kaydedilir. Yalnızca bu bilgisayardan ve panelin kendi sayfasından. */
export async function claudeHesapDegistir(gelen: Request): Promise<ClaudeHesapYaniti> {
  ayniKokenZorunlu(gelen);
  yerelZorunlu(gelen);
  const g: any = await gelen.json().catch(() => null);
  const anahtar = typeof g?.anahtar === "string" ? g.anahtar : "";
  if (!anahtar.trim() || anahtar.length > 2048) {
    throw new PanelHatasi("GECERSIZ_ANAHTAR", "Anahtarı yapıştırın: claude setup-token komutunun verdiği, sk-ant-oat ile başlayan anahtar.", 422);
  }
  const y = await istek("/claude-hesap", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ anahtar }),
    cache: "no-store",
    signal: AbortSignal.timeout(DEGISTIRME_SURESI_MS),
  });
  if (!y.ok) await hataFirlat(y);
  return { ...sadeDurum(await y.json()), disaridan: false };
}
