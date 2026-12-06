"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, Baslik, dugme, ikincilDugme, kart, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import type { Sohbet, SohbetMesaji } from "@/lib/sohbet";

/** Şef bu mesajdan sonra hâlâ yanıt yazıyor mu: son kullanıcı mesajından sonra "bitti" gelmediyse evet. */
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
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-lacivert px-4 py-2.5 text-sm text-white shadow-sm" data-testid="mesaj-kullanici">
          <p className="whitespace-pre-wrap">{m.metin}</p>
          <p className="mt-1 text-right text-[11px] text-white/60">{zaman(m.zaman)}</p>
        </div>
      </div>
    );
  }
  if (m.tur === "sef") {
    return (
      <div className="flex justify-start">
        <div className="max-w-[85%] rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 shadow-sm" data-testid="mesaj-sef">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-amber-700">Şef</p>
          <p className="whitespace-pre-wrap leading-relaxed">{m.metin}</p>
        </div>
      </div>
    );
  }
  return (
    <p className={`flex items-center gap-2 pl-2 text-xs ${m.tur === "uyari" ? "text-amber-800" : "text-slate-500"}`}>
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

  // Seçili konuşma: geçmiş mesajlar, sonra canlı akış (yeni mesajlar geldikçe).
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

  // Yalnızca mesaj alanı kayar; sayfa (başlık ve menü) yerinde kalır.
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

  async function gonder(e: React.FormEvent) {
    e.preventDefault();
    const temiz = metin.trim();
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
    <div>
      <Baslik
        alt="İçerikle ilgili isteklerinizi (konu, hedef, video biçimi, üslup) şefe yazın; şef hafızaya işler. Sistemin durumunu sorabilir, yeni video istettirebilirsiniz. Onay ve yayın Onay ekranında kalır."
        sag={
          <button className={ikincilDugme} onClick={yeni} data-testid="yeni-sohbet">
            <Simge ad="sohbet" className="h-4 w-4" />
            Yeni konuşma
          </button>
        }
      >
        Şefle konuşma
      </Baslik>

      {hata && <Uyari tur="hata">{hata}</Uyari>}

      <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
        <aside className={`${kart} h-fit !p-2`}>
          <p className="px-2 pb-2 pt-1 text-xs font-semibold uppercase tracking-wider text-slate-500">Konuşmalar</p>
          {liste.length === 0 && <p className="px-2 pb-2 text-sm text-slate-500">Henüz konuşma yok.</p>}
          <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
            {liste.map((s) => (
              <li key={s.sohbet_id}>
                <button
                  onClick={() => setSecili(s.sohbet_id)}
                  className={`w-full rounded-lg px-2 py-2 text-left text-sm transition ${s.sohbet_id === secili ? "bg-lacivert/10 font-semibold text-lacivert" : "text-slate-700 hover:bg-slate-50"}`}
                >
                  <span className="line-clamp-1">{s.baslik ?? "Yeni konuşma"}</span>
                  <span className="text-xs text-slate-500">{zaman(s.son_mesaj_zamani ?? s.olusturma_zamani)}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className={`${kart} flex h-[70vh] min-h-[24rem] flex-col !p-0`}>
          <div ref={kutu} className="flex-1 space-y-3 overflow-y-auto p-4" data-testid="mesajlar">
            {mesajlar.length === 0 && (
              <p className="py-12 text-center text-sm text-slate-500">
                Örnek: “Onay bekleyen video var mı?”, “Bu hafta robotik ağırlıklı olsun.”, “Şimdi bir video üret.”
              </p>
            )}
            {mesajlar.map((m, i) => (
              <Mesaj key={i} m={m} />
            ))}
            {yaziyor && (
              <p className="flex items-center gap-2 pl-2 text-xs text-slate-500" data-testid="yaziyor">
                <span className="h-2 w-2 animate-pulse rounded-full bg-amber" /> Şef yazıyor…
              </p>
            )}
          </div>
          <form onSubmit={gonder} className="flex gap-2 border-t border-slate-200 p-3">
            <textarea
              value={metin}
              onChange={(e) => setMetin(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) gonder(e);
              }}
              rows={2}
              maxLength={4000}
              placeholder={yaziyor ? "Şef yanıt yazıyor…" : "Şefe yazın (Enter gönderir, Shift+Enter yeni satır)"}
              className="flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-lacivert focus:outline-none"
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
