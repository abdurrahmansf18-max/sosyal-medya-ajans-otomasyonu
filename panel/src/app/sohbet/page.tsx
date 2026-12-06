"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, Baslik, dugme, ikincilDugme, kart, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import type { Sohbet, SohbetMesaji } from "@/lib/sohbet";

const ORNEK_ISTEMLER = [
  "Onay bekleyen video var mı?",
  "Bu hafta robotik konularına ağırlık verelim.",
  "Yaşayan hafızadaki aktif tercihler neler?",
  "Yeni bir içerik çalıştırması başlat.",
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
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-lacivert px-4 py-2.5 text-sm text-white shadow-xs" data-testid="mesaj-kullanici">
          <p className="whitespace-pre-wrap leading-relaxed">{m.metin}</p>
          <p className="mt-1 text-right text-[11px] text-white/60">{zaman(m.zaman)}</p>
        </div>
      </div>
    );
  }
  if (m.tur === "sef") {
    return (
      <div className="flex justify-start gap-2.5">
        <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-amber/20 text-amber-700 dark:text-amber">
          <Simge ad="beyin" className="h-4 w-4" />
        </span>
        <div className="yuzey max-w-[85%] rounded-2xl rounded-bl-sm border px-4 py-2.5 text-sm text-slate-800 shadow-xs" data-testid="mesaj-sef">
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber">Şef · Opus</p>
          <p className="whitespace-pre-wrap leading-relaxed">{m.metin}</p>
        </div>
      </div>
    );
  }
  return (
    <p className={`flex items-center gap-2 pl-10 text-xs ${m.tur === "uyari" ? "text-amber-800 dark:text-amber-300" : "text-slate-500"}`}>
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

  const listeyiYukle = useCallback(async () => {
    try {
      setListe(await api<Sohbet[]>("/api/sohbetler"));
      setHata(null);
    } catch (e: any) {
      setHata(e.message);
    }
  }, []);

  useEffect(() => {
    listeyiYukle();
    const id = new URLSearchParams(window.location.search).get("id");
    if (id) setSecili(id);
  }, [listeyiYukle]);

  useEffect(() => {
    if (!secili) return;
    window.history.replaceState(null, "", `/sohbet?id=${encodeURIComponent(secili)}`);
    let es: EventSource | null = null;
    let iptal = false;
    (async () => {
      try {
        const { mesajlar: gecmis } = await api<{ mesajlar: SohbetMesaji[] }>(`/api/sohbetler/${encodeURIComponent(secili)}`);
        if (iptal) return;
        setMesajlar(gecmis);
        es = new EventSource(`/api/sohbetler/${encodeURIComponent(secili)}/akis?sira=${gecmis.length}`);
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

  async function gonder(e: React.FormEvent) {
    e.preventDefault();
    await mesajGonder(metin);
  }

  return (
    <div className="space-y-4">
      <Baslik
        alt="İçerikle ilgili isteklerinizi (konu, hedef, video biçimi, üslup) şefe yazın; şef yaşayan hafızaya işler. Ana yapı isteklerini ekip taleplerine kaydeder; onay ve yayın Onay Stüdyosunda kalır."
        sag={
          <button className={ikincilDugme} onClick={yeni} data-testid="yeni-sohbet">
            <Simge ad="sohbet" className="h-4 w-4" />
            Yeni konuşma
          </button>
        }
      >
        Şefle Sohbet
      </Baslik>

      {hata && <Uyari tur="hata">{hata}</Uyari>}

      <div className="grid gap-4 lg:grid-cols-[17rem_1fr]">
        {/* Sol: Konuşma geçmişi */}
        <aside className={`${kart} flex h-fit flex-col gap-2 !p-3`}>
          <div className="flex items-center justify-between px-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Konuşmalar</p>
            <span className="font-mono text-[11px] text-slate-400">{liste.length}</span>
          </div>
          {liste.length === 0 && <p className="px-1 pb-1 text-xs text-slate-500">Henüz konuşma yok.</p>}
          <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
            {liste.map((s) => (
              <li key={s.sohbet_id}>
                <button
                  onClick={() => setSecili(s.sohbet_id)}
                  className={`w-full rounded-xl px-2.5 py-2 text-left text-xs transition ${
                    s.sohbet_id === secili
                      ? "bg-lacivert/12 font-bold text-lacivert ring-1 ring-inset ring-lacivert/20"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="line-clamp-1">{s.baslik ?? "Yeni konuşma"}</span>
                  <span className="mt-0.5 block text-[11px] font-normal text-slate-500">{zaman(s.son_mesaj_zamani ?? s.olusturma_zamani)}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* Sağ: Sohbet stüdyosu */}
        <section className={`${kart} flex h-[72vh] min-h-[26rem] flex-col overflow-hidden !p-0`}>
          <div className="yuzey-alt flex items-center justify-between border-b px-4 py-2.5 text-xs">
            <span className="flex items-center gap-2 font-semibold text-slate-700">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Şef Oturumu (--resume ile kalıcı bağlam)
            </span>
            <span className="text-[11px] text-slate-500">İçerik → hafıza · Ana yapı → ekip talepleri</span>
          </div>

          <div ref={kutu} className="flex-1 space-y-3.5 overflow-y-auto p-4" data-testid="mesajlar">
            {mesajlar.length === 0 && (
              <div className="mx-auto flex max-w-lg flex-col items-center gap-4 py-10 text-center">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-amber/15 text-amber-700 dark:text-amber">
                  <Simge ad="beyin" className="h-6 w-6" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Ajansın Şefiyle Konuşun</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Durum sorabilir, haftalık konu yönlendirmesi verebilir veya yeni video üretimi isteyebilirsiniz.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {ORNEK_ISTEMLER.map((ornek) => (
                    <button
                      key={ornek}
                      type="button"
                      disabled={yaziyor || gonderiliyor}
                      onClick={() => mesajGonder(ornek)}
                      className="yuzey-alt rounded-full border px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-lacivert/40 hover:text-lacivert"
                    >
                      {ornek}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {mesajlar.map((m, i) => (
              <Mesaj key={i} m={m} />
            ))}

            {yaziyor && (
              <p className="flex items-center gap-2 pl-10 text-xs text-slate-500" data-testid="yaziyor">
                <span className="h-2 w-2 animate-pulse rounded-full bg-amber" /> Şef düşünüyor ve yanıt yazıyor…
              </p>
            )}
          </div>

          <form onSubmit={gonder} className="yuzey-alt flex gap-2 border-t p-3">
            <textarea
              value={metin}
              onChange={(e) => setMetin(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) gonder(e);
              }}
              rows={2}
              maxLength={4000}
              placeholder={yaziyor ? "Şef yanıt yazıyor…" : "Şefe yazın (Enter gönderir, Shift+Enter yeni satır)"}
              className="flex-1 resize-none rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-lacivert focus:ring-2 focus:ring-lacivert/20 dark:bg-slate-900"
              data-testid="mesaj-kutusu"
            />
            <button type="submit" className={dugme} disabled={!metin.trim() || yaziyor || gonderiliyor} data-testid="gonder">
              Gönder
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
