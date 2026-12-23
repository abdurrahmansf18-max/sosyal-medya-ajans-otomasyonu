"use client";

import { useCallback, useEffect, useState } from "react";
import type { Oneri } from "@/lib/oneriler";
import { api, basariDugme, Bilgi, ikincilDugme, kart, KartBasligi, Uyari, zaman } from "./ortak";
import { KaydirmaliAlan } from "./KaydirmaliAlan";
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
      <KartBasligi simge="beyin" id="sef-onerileri" alt="Onayladığınız öneri hemen uygulanır.">
        Şefin önerileri
      </KartBasligi>
      {hata && <Uyari tur="hata">{hata}</Uyari>}
      <KaydirmaliAlan etiket="Şefin önerileri" boy="max-h-[min(28rem,50svh)]" className="mt-4">
        <ul className="space-y-3">
          {oneriler.map((o) => (
            <li key={o.oneri_id} className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl bg-yuzey-alt p-4">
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
                <p className="mt-2 flex items-start gap-1.5 break-words text-sm text-metin-ikincil">
                  <Simge ad="not" className="mt-0.5 h-4 w-4 shrink-0 text-vurgu" />
                  <span className="min-w-0">{o.gerekce}</span>
                </p>
                <Bilgi simge="takvim" className="mt-1">
                  {zaman(o.zaman)}
                </Bilgi>
              </div>
              <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
                <button type="button" className={ikincilDugme} disabled={islenen !== null} onClick={() => kararVer(o.oneri_id, "ret")}>
                  <Simge ad="carpi" className="h-4 w-4" />
                  Reddet
                </button>
                <button type="button" className={basariDugme} disabled={islenen !== null} onClick={() => kararVer(o.oneri_id, "onay")}>
                  <Simge ad="tamam" className="h-4 w-4" />
                  {islenen === o.oneri_id ? "İşleniyor…" : "Onayla"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </KaydirmaliAlan>
    </section>
  );
}
