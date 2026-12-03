"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ADIM_ADI, api, Baslik, DurumRozeti, Ilerleme, kart, sure, TUR_ADI, TurEtiketi, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { adimKaynaklari, kaynak, KAYNAK_RENGI, KAYNAK_TURU_ADI, type Kaynak, type KaynakTuru } from "@/lib/kaynak";
import type { CalistirmaDurumu, Olay } from "@/lib/tipler";

function KaynakRozeti({ k }: { k: Kaynak }) {
  return <span className={`h-fit w-fit shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${KAYNAK_RENGI[k.tur]}`}>{k.ad}</span>;
}

/** Zaman çizelgesindeki nokta rengi (canlı renk; rozet renginden koyu). */
const OLAY_NOKTASI: Record<string, string> = {
  baslangic: "bg-sky-500",
  adim: "bg-indigo-500",
  ajan_mesaji: "bg-slate-400",
  arac_cagrisi: "bg-amber",
  arac_sonucu: "bg-emerald-500",
  uyari: "bg-orange-500",
  hata: "bg-rose-500",
  bitis: "bg-lacivert",
};

const OLAY_RENGI: Record<string, string> = {
  baslangic: "bg-sky-100 text-sky-800",
  adim: "bg-indigo-100 text-indigo-800",
  ajan_mesaji: "bg-slate-100 text-slate-700",
  arac_cagrisi: "bg-amber/30 text-amber-900",
  arac_sonucu: "bg-emerald-100 text-emerald-800",
  uyari: "bg-orange-100 text-orange-800",
  hata: "bg-rose-100 text-rose-800",
  bitis: "bg-lacivert text-white",
};

export default function CalistirmaAyrintisi() {
  const { id } = useParams<{ id: string }>();
  const [durum, setDurum] = useState<CalistirmaDurumu | null>(null);
  const [durumHata, setDurumHata] = useState<string | null>(null);
  const [olaylar, setOlaylar] = useState<Olay[]>([]);
  const [akis, setAkis] = useState<"baglaniyor" | "canli" | "bitti" | "kopuk">("baglaniyor");
  const [sonGuncelleme, setSonGuncelleme] = useState<string>("");
  const [suzgec, setSuzgec] = useState<KaynakTuru | "hepsi">("hepsi");
  const listeRef = useRef<HTMLOListElement>(null);

  // durum.json: 2 sn'de bir yeniden okunur; dosya değişince ekran kendiliğinden güncellenir.
  useEffect(() => {
    let iptal = false;
    async function yukle() {
      try {
        const d = await api<CalistirmaDurumu>(`/api/calistirmalar/${encodeURIComponent(id)}`);
        if (!iptal) {
          setDurum(d);
          setDurumHata(null);
          setSonGuncelleme(new Date().toLocaleTimeString("tr-TR"));
        }
      } catch (e: any) {
        if (!iptal) setDurumHata(e.message);
      }
    }
    yukle();
    const t = setInterval(yukle, 2000);
    return () => {
      iptal = true;
      clearInterval(t);
    };
  }, [id]);

  // Canlı olaylar (SSE). Bağlanınca geçmiş olaylar baştan gelir; "bitis" sonrası akış kapanır.
  useEffect(() => {
    const es = new EventSource(`/api/calistirmalar/${encodeURIComponent(id)}/olaylar`);
    let bitti = false;
    es.onopen = () => {
      setOlaylar([]); // yeniden bağlanmada geçmiş baştan gelir; çift göstermemek için sıfırlanır
      setAkis("canli");
    };
    es.onmessage = (m) => {
      try {
        const o = JSON.parse(m.data) as Olay;
        setOlaylar((onceki) => [...onceki, o]);
        if (o.tur === "bitis") {
          bitti = true;
          setAkis("bitti");
          es.close();
        }
      } catch {}
    };
    es.onerror = () => {
      if (!bitti) setAkis("kopuk");
    };
    return () => es.close();
  }, [id]);

  useEffect(() => {
    // Yalnızca olay kutusu aşağı kayar; sayfa yerinde kalır.
    const l = listeRef.current;
    if (l) l.scrollTop = l.scrollHeight;
  }, [olaylar.length]);

  const yurutenler = adimKaynaklari(olaylar);
  const sayilar = olaylar.reduce<Record<string, number>>((s, o) => ((s[kaynak(o).tur] = (s[kaynak(o).tur] ?? 0) + 1), s), {});
  const gorunen = suzgec === "hepsi" ? olaylar : olaylar.filter((o) => kaynak(o).tur === suzgec);

  if (durumHata && !durum) {
    return (
      <div>
        <Baslik>Çalıştırma {id}</Baslik>
        <Uyari tur="hata">{durumHata}</Uyari>
        <Link className="text-lacivert underline" href="/calistirmalar">
          ← Çalıştırmalar
        </Link>
      </div>
    );
  }

  return (
    <div>
      <Link className="text-sm text-lacivert underline" href="/calistirmalar">
        ← Çalıştırmalar
      </Link>
      <Baslik alt={durum ? `${TUR_ADI[durum.tur] ?? durum.tur} çalıştırması · son güncelleme ${sonGuncelleme}` : "Yükleniyor…"}>
        Çalıştırma <span className="font-mono">{id}</span>
      </Baslik>

      {durum && (
        <>
          <div className={`${kart} mb-4`}>
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:flex sm:flex-wrap sm:gap-x-10">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Durum</div>
                <div className="mt-1" data-testid="calistirma-durumu">
                  <DurumRozeti durum={durum.durum} />
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tür</div>
                <div className="mt-1">
                  <TurEtiketi tur={durum.tur} />
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Başlangıç</div>
                <div className="mt-1 tabular-nums">{zaman(durum.baslangic)}</div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bitiş</div>
                <div className="mt-1 tabular-nums">{zaman(durum.bitis)}</div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Toplam süre</div>
                <div className="mt-1 tabular-nums">{sure(durum.baslangic, durum.bitis)}</div>
              </div>
              {durum.video_id && (
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Video</div>
                  <Link className="mt-1 inline-flex items-center gap-1 font-mono text-lacivert hover:underline" href={`/gecmis?video=${durum.video_id}`}>
                    <Simge ad="video" className="h-3.5 w-3.5" />
                    {durum.video_id}
                  </Link>
                </div>
              )}
            </div>
            <div className="mt-4">
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">İlerleme</div>
              <Ilerleme adimlar={durum.adimlar} genis />
            </div>
          </div>

          {durum.hata && (
            <Uyari tur="hata">
              <strong>Çalıştırma hata ile bitti — {durum.hata.kod}:</strong> {durum.hata.mesaj}
            </Uyari>
          )}

          <div className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <h2 className="border-b border-slate-100 px-5 py-3 font-semibold text-slate-800">Adımlar</h2>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-12 px-5 py-2.5">#</th>
                  <th className="px-3 py-2.5">Adım</th>
                  <th className="px-3 py-2.5">Durum</th>
                  <th className="px-3 py-2.5">Yürüten</th>
                  <th className="px-3 py-2.5">Başlangıç</th>
                  <th className="px-3 py-2.5">Süre</th>
                  <th className="px-5 py-2.5">Çıktı / hata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {durum.adimlar.map((a, i) => (
                  <tr key={`${a.ad}-${i}`} className={`align-top ${a.durum === "calisiyor" ? "bg-amber-50/50" : a.durum === "hata" ? "bg-rose-50/40" : ""}`} data-testid={`adim-${a.ad}`}>
                    <td className="px-5 py-3">
                      <span
                        className={`grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${
                          a.durum === "tamamlandi" ? "bg-emerald-500 text-white" : a.durum === "hata" ? "bg-rose-500 text-white" : a.durum === "calisiyor" ? "bg-amber text-lacivert" : "bg-slate-100 text-slate-400"
                        }`}
                      >
                        {i + 1}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-semibold text-slate-800">{ADIM_ADI[a.ad] ?? a.ad}</td>
                    <td className="px-3 py-3">
                      <DurumRozeti durum={a.durum} />
                    </td>
                    <td className="px-3 py-3" data-testid={`yuruten-${a.ad}`}>
                      {yurutenler[a.ad] ? <KaynakRozeti k={yurutenler[a.ad]} /> : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-3 py-3 tabular-nums text-slate-600">{zaman(a.baslangic)}</td>
                    <td className="px-3 py-3 tabular-nums text-slate-600">{a.durum === "calisiyor" ? "sürüyor…" : sure(a.baslangic, a.bitis)}</td>
                    <td className="px-5 py-3">
                      {a.cikti && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600">{a.cikti}</span>}
                      {a.hata && (
                        <div className="text-rose-700">
                          <strong>{a.hata.kod}:</strong> {a.hata.mesaj}
                        </div>
                      )}
                      {!a.cikti && !a.hata && "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </>
      )}

      <div className={kart}>
        <div className="mb-3 flex items-center gap-3">
          <h2 className="font-semibold text-slate-800">Olaylar</h2>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${akis === "canli" ? "bg-emerald-50 text-emerald-700" : akis === "kopuk" ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-500"}`}
            data-testid="akis-durumu"
          >
            {{ baglaniyor: "bağlanıyor…", canli: "● canlı", bitti: "akış bitti", kopuk: "bağlantı koptu, yeniden deneniyor…" }[akis]}
          </span>
          <span className="ml-auto text-xs text-slate-500" data-testid="olay-sayisi">
            {olaylar.length} olay
          </span>
        </div>
        <div className="mb-3 flex flex-wrap gap-1.5 text-xs" role="group" aria-label="Olay kaynağı">
          {(["hepsi", "sef", "alt_ajan", "n8n", "calistirici"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSuzgec(t)}
              aria-pressed={suzgec === t}
              data-testid={`suzgec-${t}`}
              className={`rounded-full px-2.5 py-1 font-semibold ring-1 ring-inset transition ${suzgec === t ? "bg-lacivert text-white ring-lacivert" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"}`}
            >
              {t === "hepsi" ? "Hepsi" : KAYNAK_TURU_ADI[t]} ({t === "hepsi" ? olaylar.length : (sayilar[t] ?? 0)})
            </button>
          ))}
        </div>
        <ol ref={listeRef} className="relative max-h-[30rem] overflow-y-auto pl-7 text-sm">
          {gorunen.map((o, i) => (
            <li key={i} className="relative flex flex-col gap-0.5 py-1.5 before:absolute before:-left-[0.85rem] before:top-0 before:bottom-0 before:w-0.5 before:bg-slate-200 sm:flex-row sm:gap-3" data-testid="olay">
              <span className={`absolute -left-[1.18rem] top-3 z-10 h-3 w-3 rounded-full ring-2 ring-white ${OLAY_NOKTASI[o.tur] ?? "bg-slate-400"}`} aria-hidden />
              <span className="shrink-0 font-mono text-xs leading-6 text-slate-400 sm:w-40">{zaman(o.zaman)}</span>
              <span className={`h-fit w-fit shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold ${OLAY_RENGI[o.tur] ?? "bg-slate-100"}`}>{o.tur}</span>
              <span data-testid="olay-kaynagi" className="contents">
                <KaynakRozeti k={kaynak(o)} />
              </span>
              {o.adim && <span className="shrink-0 text-xs text-slate-500">[{ADIM_ADI[o.adim] ?? o.adim}]</span>}
              <span>{o.mesaj}</span>
            </li>
          ))}
          {gorunen.length === 0 && <li className="py-4 text-center text-slate-500">{olaylar.length ? "Bu kaynaktan olay yok." : "Henüz olay yok."}</li>}
        </ol>
      </div>
    </div>
  );
}
