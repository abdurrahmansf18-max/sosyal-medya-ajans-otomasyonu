"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { BicimliMetin, BicimliSatir } from "@/bilesenler/BicimliMetin";
import { api, Baslik, dugme, ikincilDugme, kart, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { DikteDurumSatiri, MikrofonDugmesi } from "@/bilesenler/dikte/Mikrofon";
import { useDikte } from "@/bilesenler/dikte/useDikte";
import { type Akis, akisAc } from "@/lib/akis";
import { yerlestir } from "@/lib/ses";
import type { Sohbet, SohbetMesaji } from "@/lib/sohbet";

const ORNEKLER = [
  "Onay bekleyen video var mı?",
  "Bu hafta robotik odaklı videolar yapalım.",
  "Yeni bir video üret.",
  "Bundan sonra fon müziği az olsun.",
];

function yaziyorMu(mesajlar: SohbetMesaji[]): boolean {
  for (let i = mesajlar.length - 1; i >= 0; i--) {
    if (mesajlar[i].tur === "bitti") return false;
    if (mesajlar[i].tur === "kullanici") return true;
  }
  return false;
}

function Mesaj({ m }: { m: SohbetMesaji }) {
  if (m.tur === "bitti") return null;
  if (m.tur === "kullanici") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-lacivert px-4 py-2.5 text-sm text-white" data-testid="mesaj-kullanici">
          <p className="whitespace-pre-wrap leading-relaxed">{m.metin}</p>
        </div>
      </div>
    );
  }
  if (m.tur === "sef") {
    return (
      <div className="flex items-end justify-start gap-2">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-vurgu/15 text-vurgu">
          <Simge ad="beyin" className="h-5 w-5" />
        </span>
        <div className="yuzey min-w-0 max-w-[82%] rounded-2xl rounded-bl-sm border px-4 py-2.5 text-sm text-slate-800" data-testid="mesaj-sef">
          <BicimliMetin metin={m.metin} />
        </div>
      </div>
    );
  }
  if (m.tur === "islem") {
    const { calistirma_id, oneri_id, hafiza } = m.veri ?? {};
    const hedef = calistirma_id
      ? { yol: `/calistirmalar/${calistirma_id}`, ad: "İzle" }
      : oneri_id
        ? { yol: "/ayarlar", ad: "Karar ver" }
        : hafiza
          ? { yol: "/hafiza", ad: "Hafızayı aç" }
          : null;
    return (
      <p
        className="flex w-fit max-w-full items-start gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-sm font-medium text-emerald-800 dark:text-emerald-200"
        data-testid="mesaj-islem"
      >
        <Simge ad="tamam" className="mt-0.5 h-4 w-4 shrink-0" />
        <span className="min-w-0 break-words">
          <BicimliSatir metin={m.metin} />
          {hedef && (
            <Link href={hedef.yol} className="ml-2 whitespace-nowrap font-semibold underline">
              {hedef.ad}
            </Link>
          )}
        </span>
      </p>
    );
  }
  return (
    <p className={`flex items-center gap-1.5 pl-1 text-xs ${m.tur === "uyari" ? "text-amber-700 dark:text-amber-300" : "text-slate-400"}`}>
      <Simge ad={m.tur === "uyari" ? "uyari" : "akis"} className="h-3.5 w-3.5 shrink-0" />
      {m.metin}
    </p>
  );
}

export default function SohbetSayfasi() {
  const [liste, setListe] = useState<Sohbet[]>([]);
  const [secili, setSecili] = useState<string | null>(null);
  const [mesajlar, setMesajlar] = useState<SohbetMesaji[]>([]);
  const [metin, setMetin] = useState("");
  const [hata, setHata] = useState<string | null>(null);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const kutu = useRef<HTMLDivElement>(null);
  const yaziKutusu = useRef<HTMLTextAreaElement>(null);
  /** Mikrofon açıldığında kutuda olan yazı, imlecin öncesi ve sonrası. */
  const [cevre, setCevre] = useState({ once: "", sonra: "" });

  const dikte = useDikte((yazi) => {
    const { metin: yeni, imlec } = yerlestir(cevre.once, yazi, cevre.sonra);
    setMetin(yeni);
    // Telefonda klavye kendiliğinden açılıp yazının üstünü kapatmasın.
    if (window.matchMedia("(pointer: fine)").matches) {
      requestAnimationFrame(() => {
        yaziKutusu.current?.focus();
        yaziKutusu.current?.setSelectionRange(imlec, imlec);
      });
    }
  });
  const konusuyor = dikte.asama !== "kapali";
  const gorunen = konusuyor ? yerlestir(cevre.once, dikte.yazi, cevre.sonra).metin : metin;

  function mikrofon() {
    if (dikte.asama === "dinliyor") return void dikte.bitir();
    const { selectionStart: bas, selectionEnd: son } = yaziKutusu.current!;
    setCevre({ once: metin.slice(0, bas), sonra: metin.slice(son) });
    void dikte.baslat();
  }

  // Konuşurken yazının sonu görünsün.
  useEffect(() => {
    if (konusuyor) yaziKutusu.current?.scrollTo({ top: yaziKutusu.current.scrollHeight });
  }, [gorunen, konusuyor]);

  const listeyiYukle = useCallback(async () => {
    try {
      const l = await api<Sohbet[]>("/api/sohbetler");
      setListe(l);
      setHata(null);
      return l;
    } catch (e: any) {
      setHata(e.message);
      return [];
    }
  }, []);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    if (id) setSecili(id);
    void listeyiYukle().then((l) => {
      // Menüden açılınca son konuşma açılır (konuşma kaldığı yerden sürer); yenisi için "Yeni konuşma".
      if (!id && l.length) setSecili((onceki) => onceki ?? l[0].sohbet_id);
    });
  }, [listeyiYukle]);

  useEffect(() => {
    if (!secili) return;
    window.history.replaceState(null, "", `/sohbet?id=${encodeURIComponent(secili)}`);
    let es: Akis | null = null;
    let iptal = false;
    (async () => {
      try {
        const { mesajlar: gecmis } = await api<{ mesajlar: SohbetMesaji[] }>(`/api/sohbetler/${encodeURIComponent(secili)}`);
        if (iptal) return;
        setMesajlar(gecmis);
        es = akisAc(`/api/sohbetler/${encodeURIComponent(secili)}/akis?sira=${gecmis.length}`);
        es.onmessage = (e) => {
          const m = JSON.parse(e.data) as SohbetMesaji;
          setMesajlar((onceki) => [...onceki, m]);
          if (m.tur === "bitti") listeyiYukle();
        };
      } catch (e: any) {
        setHata(e.message);
      }
    })();
    return () => {
      iptal = true;
      es?.close();
    };
  }, [secili, listeyiYukle]);

  useEffect(() => {
    kutu.current?.scrollTo({ top: kutu.current.scrollHeight, behavior: "smooth" });
  }, [mesajlar]);

  const yaziyor = yaziyorMu(mesajlar);

  async function yeni() {
    try {
      const s = await api<Sohbet>("/api/sohbetler", { method: "POST" });
      setMesajlar([]);
      setSecili(s.sohbet_id);
      await listeyiYukle();
      return s.sohbet_id;
    } catch (e: any) {
      setHata(e.message);
      return null;
    }
  }

  async function mesajGonder(icerik: string) {
    const temiz = icerik.trim();
    if (!temiz || yaziyor || gonderiliyor) return;
    setGonderiliyor(true);
    try {
      const id = secili ?? (await yeni());
      if (!id) return;
      await api(`/api/sohbetler/${encodeURIComponent(id)}/mesajlar`, { method: "POST", body: JSON.stringify({ metin: temiz }) });
      setMetin("");
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    } finally {
      setGonderiliyor(false);
    }
  }

  return (
    <div className="space-y-4">
      <Baslik simge="sohbet"
        sag={
          <button className={ikincilDugme} onClick={yeni} data-testid="yeni-sohbet">
            <Simge ad="arti" className="h-4 w-4" />
            Yeni konuşma
          </button>
        }
      >
        Sohbet
      </Baslik>

      {hata && <Uyari tur="hata">{hata}</Uyari>}

      <div className="grid gap-4 lg:grid-cols-[15rem_1fr]">
        <aside className={`${kart} h-fit min-w-0 !p-2.5`}>
          {liste.length === 0 ? (
            <p className="px-2 py-3 text-xs text-slate-400">Henüz konuşma yok.</p>
          ) : (
            <ul className="flex gap-1.5 max-lg:overflow-x-auto lg:max-h-[60vh] lg:flex-col lg:overflow-y-auto">
              {liste.map((s) => (
                <li key={s.sohbet_id} className="max-lg:w-48 max-lg:shrink-0">
                  <button
                    onClick={() => setSecili(s.sohbet_id)}
                    className={`w-full rounded-xl px-2.5 py-2 text-left text-xs transition ${
                      s.sohbet_id === secili ? "bg-lacivert/12 font-semibold text-lacivert" : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span className="line-clamp-1">{s.baslik ?? "Yeni konuşma"}</span>
                    <span className="mt-0.5 block text-[11px] font-normal text-slate-400">{zaman(s.son_mesaj_zamani ?? s.olusturma_zamani)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className={`${kart} flex h-[72dvh] min-h-[24rem] min-w-0 flex-col overflow-hidden !p-0 max-lg:h-[calc(100dvh-21.5rem)] max-lg:min-h-[21rem]`}>
          <div ref={kutu} className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5" data-testid="mesajlar">
            {mesajlar.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                <span className="parlak grid h-16 w-16 place-items-center rounded-3xl">
                  <Simge ad="beyin" className="h-8 w-8" />
                </span>
                <p className="font-baslik text-lg font-bold">Şefe ne yapmasını istediğinizi yazın</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {ORNEKLER.map((o) => (
                    <button
                      key={o}
                      type="button"
                      disabled={yaziyor || gonderiliyor}
                      onClick={() => mesajGonder(o)}
                      className="yuzey-alt rounded-full border px-3 py-1.5 text-xs text-slate-600 transition hover:border-lacivert/40 hover:text-lacivert"
                    >
                      {o}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {mesajlar.map((m, i) => (
              <Mesaj key={i} m={m} />
            ))}
            {yaziyor && (
              <p className="flex items-center gap-2 text-xs text-slate-400" data-testid="yaziyor">
                <span className="h-2 w-2 animate-pulse rounded-full bg-amber" /> Yanıt yazılıyor…
              </p>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              mesajGonder(metin);
            }}
            className="border-t p-3"
          >
            <DikteDurumSatiri dikte={dikte} />
            <div className="flex items-end gap-2">
              <textarea
                ref={yaziKutusu}
                value={gorunen}
                readOnly={konusuyor}
                onChange={(e) => setMetin(e.target.value)}
                onKeyDown={(e) => {
                  if (konusuyor && e.key === "Escape") dikte.vazgec();
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    if (dikte.asama === "dinliyor") void dikte.bitir();
                    else if (!konusuyor) mesajGonder(metin);
                  }
                }}
                rows={Math.min(7, Math.max(2, gorunen.split("\n").length, Math.ceil(gorunen.length / 45)))}
                maxLength={4000}
                placeholder={konusuyor ? "Konuşun, yazı burada belirecek…" : yaziyor ? "Yanıt bekleniyor…" : "Mesaj yazın veya mikrofona basıp konuşun…"}
                className="min-w-0 flex-1 resize-none rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-lacivert dark:bg-slate-900"
                data-testid="mesaj-kutusu"
              />
              <MikrofonDugmesi dikte={dikte} onClick={mikrofon} />
              <button type="submit" className={dugme} disabled={!metin.trim() || konusuyor || yaziyor || gonderiliyor} data-testid="gonder">
                Gönder
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
