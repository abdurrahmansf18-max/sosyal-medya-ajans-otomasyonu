"use client";

import { useCallback, useEffect, useState } from "react";
import type { Oneri } from "@/lib/oneriler";
import { api, basariDugme, ikincilDugme, kart, Uyari, zaman } from "./ortak";
import { Simge } from "./simgeler";

/** Şefin kendi ayar önerileri: kullanıcı onaylamadan uygulanmaz. Bekleyen yoksa görünmez. */
export function SefOnerileri({ uygulandi }: { uygulandi: () => void }) {
  const [oneriler, setOneriler] = useState<Oneri[]>([]);
  const [islenen, setIslenen] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const yukle = useCallback(async () => {
    try {
      setOneriler(await api<Oneri[]>("/api/oneriler"));
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  useEffect(() => {
    yukle();
  }, [yukle]);

  async function kararVer(id: string, karar: "onay" | "ret") {
    setIslenen(id);
    setHata(null);
    try {
      await api(`/api/oneriler/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify({ karar }) });
      if (karar === "onay") uygulandi();
      await yukle();
    } catch (e: any) {
      setHata(e.message);
    } finally {
      setIslenen(null);
    }
  }

  if (!oneriler.length && !hata) return null;
  return (
    <section className={kart} aria-labelledby="sef-onerileri" data-testid="sef-onerileri">
      <h2 id="sef-onerileri" className="font-baslik text-lg font-bold text-metin">
        Şefin önerileri
      </h2>
      <p className="mt-0.5 text-sm text-metin-ikincil">Onayladığınız öneri hemen uygulanır.</p>
      {hata && <Uyari tur="hata">{hata}</Uyari>}
      <ul className="mt-4 space-y-3">
        {oneriler.map((o) => (
          <li key={o.oneri_id} className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl bg-yuzey-uzeri p-4">
            <div className="min-w-0 flex-1 basis-72">
              <ul className="space-y-1 text-sm">
                {o.ozet.map((f) => (
                  <li key={f.anahtar} className="flex flex-wrap items-center gap-x-2 text-metin">
                    <span className="font-semibold">{f.ad}:</span>
                    <span className="text-metin-ikincil">{f.eski}</span>
                    <Simge ad="sag" className="h-3.5 w-3.5 text-metin-soluk" />
                    <span className="font-semibold">{f.yeni}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 break-words text-sm text-metin-ikincil">{o.gerekce}</p>
              <p className="mt-1 text-xs text-metin-soluk">{zaman(o.zaman)}</p>
            </div>
            <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
              <button type="button" className={ikincilDugme} disabled={islenen !== null} onClick={() => kararVer(o.oneri_id, "ret")}>
                Reddet
              </button>
              <button type="button" className={basariDugme} disabled={islenen !== null} onClick={() => kararVer(o.oneri_id, "onay")}>
                {islenen === o.oneri_id ? "İşleniyor…" : "Onayla"}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
