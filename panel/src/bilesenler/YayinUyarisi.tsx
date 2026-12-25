"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { paylasilamadiBildirimi } from "@/lib/bildirim";
import { bildir as gonder } from "@/lib/bildirim-tarayici";
import type { YayinPlani, YayinTakvimiYaniti } from "@/lib/yayin-takvimi";
import { api, Uyari } from "./ortak";
import { gunSaat } from "./YayinTakvimi";

type Sorun = YayinPlani["sorunlar"][number];

/** Tarayıcıda tutulan çalıştırma kimlikleri (gizlenen uyarılar). */
function kimlikler(anahtar: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(anahtar) ?? "[]");
  } catch {
    return [];
  }
}
const kimlikEkle = (anahtar: string, id: string) => localStorage.setItem(anahtar, JSON.stringify([...kimlikler(anahtar), id].slice(-100)));

const GIZLENEN = "yayin-uyarisi-gizlenen";

/**
 * Panel açıkken yeni çıkan paylaşım hatası için ses ve masaüstü bildirimi (Ayarlar → Bildirimler'deki seçime göre):
 * ilk hatada ve otomatik denemeler bitince bir kez. Sekme açıldığında zaten var olan hata yalnızca üstteki uyarıda görünür.
 */
function bildir(sorunlar: Sorun[], ac: (yol: string) => void) {
  for (const s of sorunlar) {
    if (s.deneme > 1 && s.sonraki_deneme) continue;
    gonder(paylasilamadiBildirimi({ calistirma_id: s.calistirma_id, baslik: s.baslik, yenidenDenenecek: Boolean(s.sonraki_deneme) }), ac);
  }
}

/** Paylaşılamayan videolar ve çalışmayan zamanlayıcı için her sayfanın üstünde görünen uyarı. */
export function YayinUyarisi() {
  const [yanit, setYanit] = useState<YayinTakvimiYaniti | null>(null);
  const [gizlenen, setGizlenen] = useState<string[]>([]);
  const [denenen, setDenenen] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const router = useRouter();
  /** Bu sekmede görülen hatalar; ilk okumada var olanlar bildirilmez. */
  const goruldu = useRef<Set<string> | null>(null);

  const yukle = useCallback(async () => {
    try {
      const y = await api<YayinTakvimiYaniti>("/api/yayin-takvimi");
      setYanit(y);
      if (y.plan) {
        const onceki = goruldu.current;
        if (onceki) bildir(y.plan.sorunlar.filter((s) => !onceki.has(s.calistirma_id)), (yol) => router.push(yol));
        goruldu.current = new Set([...(onceki ?? []), ...y.plan.sorunlar.map((s) => s.calistirma_id)]);
      }
    } catch {
      // bir sonraki turda yeniden okunur; takvim hatasını Ayarlar ekranı gösterir
    }
  }, [router]);

  useEffect(() => {
    setGizlenen(kimlikler(GIZLENEN));
    yukle();
    const t = setInterval(yukle, 30_000);
    return () => clearInterval(t);
  }, [yukle]);

  const plan = yanit?.plan;
  if (!plan) return null;
  const sorunlar = plan.sorunlar.filter((s) => !gizlenen.includes(s.calistirma_id));
  const zamanlayiciDurdu = !plan.zamanlayici_calisiyor && (plan.etkin || plan.sorunlar.some((s) => s.sonraki_deneme));
  if (!sorunlar.length && !zamanlayiciDurdu && !plan.takvim_hatasi) return null;

  async function yenidenDene(s: Sorun) {
    setDenenen(s.video_id);
    setHata(null);
    try {
      await api("/api/yayinla", { method: "POST", body: JSON.stringify({ video_id: s.video_id }) });
      await yukle();
    } catch (e: any) {
      setHata(e.message);
    } finally {
      setDenenen(null);
    }
  }

  return (
    <div className="mb-6" data-testid="yayin-uyarisi">
      {plan.takvim_hatasi && <Uyari tur="hata">{plan.takvim_hatasi} Otomatik paylaşım durdu; Ayarlar ekranından yeniden kaydedin.</Uyari>}
      {zamanlayiciDurdu && (
        <Uyari tur="hata">
          Paylaşım zamanlayıcısı çalışmıyor; onaylı videolar kendiliğinden paylaşılmaz. n8n&apos;de &quot;Yayın takvimi&quot; akışının açık olduğunu{" "}
          <Link href="/akislar" className="font-semibold underline">
            n8n Akışları
          </Link>{" "}
          ekranından kontrol edin.
        </Uyari>
      )}
      {sorunlar.slice(0, 3).map((s) => (
        <Uyari key={s.video_id} tur={s.sonraki_deneme ? "uyari" : "hata"}>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="min-w-0 flex-1 basis-72">
              <strong>{s.baslik}</strong> paylaşılamadı.{" "}
              {s.sonraki_deneme
                ? `Kendiliğinden yeniden denenecek (${s.deneme + 1}/${s.azami_deneme}): ${gunSaat(s.sonraki_deneme)}.`
                : "Kendiliğinden yeniden denenmeyecek."}{" "}
              <Link href={`/calistirmalar/${s.calistirma_id}`} className="underline">
                Ayrıntı
              </Link>
              <div className="mt-0.5 break-words text-xs opacity-80">Neden: {s.mesaj}</div>
            </div>
            <div className="flex gap-3 text-sm font-semibold">
              <button type="button" className="underline disabled:opacity-50" disabled={denenen !== null} onClick={() => yenidenDene(s)}>
                {denenen === s.video_id ? "Başlatılıyor…" : "Şimdi dene"}
              </button>
              <button
                type="button"
                className="underline"
                onClick={() => {
                  kimlikEkle(GIZLENEN, s.calistirma_id);
                  setGizlenen(kimlikler(GIZLENEN));
                }}
              >
                Gizle
              </button>
            </div>
          </div>
        </Uyari>
      ))}
      {sorunlar.length > 3 && (
        <p className="text-xs text-metin-soluk">
          Paylaşılamayan {sorunlar.length - 3} video daha var:{" "}
          <Link href="/gecmis" className="font-semibold underline">
            Videolar
          </Link>
        </p>
      )}
      {hata && <Uyari tur="hata">{hata}</Uyari>}
    </div>
  );
}
