"use client";

import { useEffect, useRef, useState } from "react";
import { Simge } from "./simgeler";

export interface Dugum3D {
  id: string;
  ad: string;
  alt?: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  derinlik?: number;
  renk: string;
  durum: "etkin" | "canli" | "kapali" | "hata" | "beklemede";
  bolge?: string;
}

export interface Hat3D {
  kimden: string;
  kime: string;
  renk: string;
  durum: "akan" | "canli" | "durgun";
}

export interface Bolge3D {
  ad: string;
  x: number;
  y: number;
  w: number;
  h: number;
  renk: string;
}

interface Sahne3DProps {
  dugumler: Dugum3D[];
  hatlar: Hat3D[];
  bolgeler?: Bolge3D[];
  seciliId?: string | null;
  sec?: (id: string | null) => void;
  genislik?: number;
  yukseklik?: number;
  baslangicZoom?: number;
  ustBilgi?: React.ReactNode;
  altBilgi?: React.ReactNode;
}

const DURUM_NOKTASI: Record<Dugum3D["durum"], string> = {
  etkin: "bg-emerald-400",
  canli: "bg-white",
  kapali: "bg-slate-500",
  hata: "bg-rose-400",
  beklemede: "bg-emerald-400",
};
const VARSAYILAN_KAMERA = { rx: 46, rz: -18, zoom: 0.82 };

export function Sahne3D({
  dugumler,
  hatlar,
  bolgeler = [],
  seciliId = null,
  sec,
  genislik = 1040,
  yukseklik = 560,
  baslangicZoom = 0.78,
  ustBilgi,
  altBilgi,
}: Sahne3DProps) {
  const [cam, setCam] = useState({ ...VARSAYILAN_KAMERA, zoom: baslangicZoom });
  const [surukle, setSurukle] = useState(false);
  const alan = useRef<HTMLDivElement>(null);
  /** Sahnenin tamamının göründüğü yakınlık; dar ekranda küçülür. */
  const [sigan, setSigan] = useState(baslangicZoom);
  useEffect(() => {
    const en = alan.current?.clientWidth ?? 0;
    if (!en) return; // telefonda 3B sahne yerine dikey liste görünür
    const z = Math.min(baslangicZoom, +(en / (genislik * 1.05)).toFixed(2));
    setSigan(z);
    setCam((c) => ({ ...c, zoom: z }));
  }, [baslangicZoom, genislik]);
  const baslangicRef = useRef<{ x: number; y: number; rx: number; rz: number } | null>(null);

  const dugumMap = new Map(dugumler.map((d) => [d.id, d]));

  const merkez = (id: string) => {
    const d = dugumMap.get(id);
    if (!d) return { x: 0, y: 0 };
    return { x: d.x + (d.w ?? 132) / 2, y: d.y + (d.h ?? 64) / 2 };
  };

  function pointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button")) return;
    baslangicRef.current = { x: e.clientX, y: e.clientY, rx: cam.rx, rz: cam.rz };
    setSurukle(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function pointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!baslangicRef.current) return;
    const dx = e.clientX - baslangicRef.current.x;
    const dy = e.clientY - baslangicRef.current.y;
    setCam((c) => ({
      ...c,
      rz: Math.max(-68, Math.min(45, baslangicRef.current!.rz + dx * 0.25)),
      rx: Math.max(20, Math.min(72, baslangicRef.current!.rx - dy * 0.2)),
    }));
  }

  function pointerUp() {
    baslangicRef.current = null;
    setSurukle(false);
  }

  // Seçili düğüm varsa bağlı olduğu düğümleri belirle
  const iliskili = new Set<string>();
  if (seciliId) {
    iliskili.add(seciliId);
    for (const h of hatlar) {
      if (h.kimden === seciliId || h.kime === seciliId) {
        iliskili.add(h.kimden);
        iliskili.add(h.kime);
      }
    }
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-800/80 bg-[var(--sahne-zemin)] text-white shadow-lg">
      {/* Üst başlık / durum çubuğu */}
      {ustBilgi && (
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/70 px-4 py-2.5 backdrop-blur-md">
          {ustBilgi}
        </div>
      )}

      {/* Telefon: 3B sahnedeki kutular okunmayacak kadar küçülür; aynı akış bölge bölge alt alta gösterilir. */}
      <div className="space-y-4 p-4 sm:hidden" data-testid="akis-dikey">
        {bolgeler.map((b, i) => (
          <section key={b.ad} aria-label={b.ad}>
            {i > 0 && <Simge ad="asagi" className="mx-auto mb-2 h-5 w-5 text-slate-500" />}
            <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.14em]" style={{ color: b.renk }}>
              {b.ad}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {dugumler
                .filter((d) => d.x >= b.x && d.x < b.x + b.w)
                .map((d) => {
                  const secili = seciliId === d.id;
                  const onceki = hatlar.some((h) => h.kime === seciliId && h.kimden === d.id);
                  const sonraki = hatlar.some((h) => h.kimden === seciliId && h.kime === d.id);
                  const soluk = Boolean(seciliId && !iliskili.has(d.id));
                  return (
                    <button
                      key={d.id}
                      type="button"
                      aria-pressed={secili}
                      onClick={() => sec?.(secili ? null : d.id)}
                      className={`flex min-h-16 flex-col justify-center gap-0.5 rounded-xl border px-3 py-2 text-left transition-opacity ${
                        d.durum === "canli" ? "bg-amber text-slate-950" : "bg-slate-900/80 text-white"
                      } ${soluk ? "opacity-35" : ""}`}
                      style={{ borderColor: secili ? "#ffffff" : `${d.renk}aa` }}
                    >
                      <span className="flex items-center gap-2 text-sm font-bold leading-snug">
                        <i className={`h-2 w-2 shrink-0 rounded-full ${DURUM_NOKTASI[d.durum]} ${d.durum === "canli" ? "animate-pulse" : ""}`} />
                        {d.ad}
                      </span>
                      <span className={`text-xs ${d.durum === "canli" ? "text-slate-900" : onceki || sonraki ? "font-semibold text-amber" : "text-slate-300"}`}>
                        {onceki ? "İş buradan gelir" : sonraki ? "İş buraya gider" : d.alt}
                      </span>
                    </button>
                  );
                })}
            </div>
          </section>
        ))}
      </div>

      {/* Etkileşimli 3B Perspektif Alanı */}
      <div
        ref={alan}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={pointerUp}
        className={`relative h-[490px] w-full touch-pan-y select-none overflow-hidden max-sm:hidden ${surukle ? "cursor-grabbing" : "cursor-grab"}`}
        style={{
          perspective: "1500px",
          perspectiveOrigin: "50% 45%",
          background:
            "radial-gradient(640px 400px at 20% 25%, rgba(56,189,248,0.14), transparent 62%), radial-gradient(620px 420px at 82% 72%, rgba(20,184,166,0.15), transparent 60%), radial-gradient(480px 360px at 50% 10%, rgba(245,180,40,0.08), transparent 60%), var(--sahne-zemin)",
        }}
      >
        {/* İnce arka plan ızgara derinliği */}
        <div
          className={`sahne3d-dunya absolute left-1/2 top-1/2 ${surukle ? "surukleniyor" : ""}`}
          style={{
            width: `${genislik}px`,
            height: `${yukseklik}px`,
            transform: `translate(-50%, -48%) scale(${cam.zoom}) rotateX(${cam.rx}deg) rotateZ(${cam.rz}deg)`,
          }}
        >
          {/* Taban plakası */}
          <div
            className="absolute inset-0 rounded-3xl border border-white/10"
            style={{
              backgroundImage:
                "linear-gradient(rgba(148,163,184,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.07) 1px, transparent 1px)",
              backgroundSize: "44px 44px",
              backgroundColor: "rgba(10, 18, 36, 0.72)",
              boxShadow: "0 30px 90px rgba(0, 0, 0, 0.65)",
            }}
          />

          {/* Bölge zemin katmanları */}
          {bolgeler.map((b) => (
            <div
              key={b.ad}
              className="pointer-events-none absolute rounded-2xl border"
              style={{
                left: b.x,
                top: b.y,
                width: b.w,
                height: b.h,
                borderColor: `${b.renk}45`,
                backgroundColor: `${b.renk}12`,
                transform: "translateZ(2px)",
              }}
            >
              <span
                className="absolute left-3 top-2 text-[11px] font-bold uppercase tracking-[0.16em]"
                style={{ color: `${b.renk}` }}
              >
                {b.ad}
              </span>
            </div>
          ))}

          {/* 3B Yönlü Akış Çizgileri */}
          {hatlar.map((h, i) => {
            const p1 = merkez(h.kimden);
            const p2 = merkez(h.kime);
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const len = Math.hypot(dx, dy);
            const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
            const vurgulu = !seciliId || h.kimden === seciliId || h.kime === seciliId;
            const canli = h.durum === "canli";
            const cls = canli ? "hat3d-canli" : h.durum === "akan" ? "hat3d-akan" : "hat3d-durgun";

            return (
              <div
                key={`${h.kimden}-${h.kime}-${i}`}
                className={`hat3d ${cls}`}
                style={
                  {
                    left: p1.x,
                    top: p1.y,
                    width: len,
                    height: canli ? 7 : 4,
                    marginTop: canli ? -3.5 : -2,
                    opacity: vurgulu ? (canli ? 1 : 0.82) : 0.16,
                    transform: `translateZ(${canli ? 14 : 6}px) rotateZ(${ang}deg)`,
                    "--hat-renk": h.renk,
                  } as React.CSSProperties
                }
              />
            );
          })}

          {/* 3B Prizma Düğümler */}
          {dugumler.map((d) => {
            const w = d.w ?? 132;
            const h = d.h ?? 64;
            const canli = d.durum === "canli";
            const kapali = d.durum === "kapali";
            const hata = d.durum === "hata";
            const depth = d.derinlik ?? (canli ? 30 : 18);
            const secili = seciliId === d.id;
            const soluk = Boolean(seciliId && !iliskili.has(d.id));
            const anaRenk = hata ? "#f43f5e" : kapali ? "#475569" : canli ? "#f5b428" : d.renk;

            return (
              <button
                key={d.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  sec?.(secili ? null : d.id);
                }}
                className="kutu3d text-left focus:outline-none"
                style={{
                  left: d.x,
                  top: d.y,
                  width: w,
                  height: h,
                  opacity: soluk ? 0.3 : 1,
                  transform: `translateZ(${canli ? 14 : secili ? 10 : 4}px)`,
                }}
              >
                {/* Ön derinlik yüzü */}
                <div
                  className="kutu3d-yuz rounded-b-lg"
                  style={{
                    left: 0,
                    bottom: 0,
                    width: w,
                    height: depth,
                    transformOrigin: "50% 100%",
                    transform: "rotateX(-90deg)",
                    background: `linear-gradient(180deg, ${anaRenk}aa, ${anaRenk}44)`,
                  }}
                />
                {/* Sağ derinlik yüzü */}
                <div
                  className="kutu3d-yuz rounded-r-lg"
                  style={{
                    right: 0,
                    top: 0,
                    width: depth,
                    height: h,
                    transformOrigin: "100% 50%",
                    transform: "rotateY(90deg)",
                    background: `linear-gradient(90deg, ${anaRenk}88, ${anaRenk}33)`,
                  }}
                />
                {/* Üst parlak yüz */}
                <div
                  className="kutu3d-yuz inset-0 flex flex-col justify-between rounded-xl border p-2.5"
                  style={{
                    transform: `translateZ(${depth}px)`,
                    background: canli
                      ? `linear-gradient(135deg, ${anaRenk}, #d97706)`
                      : kapali
                        ? "linear-gradient(135deg, rgba(30,41,59,0.92), rgba(15,23,42,0.95))"
                        : `linear-gradient(135deg, rgba(15,23,42,0.92), ${anaRenk}42)`,
                    borderColor: secili || canli ? "#ffffff" : `${anaRenk}aa`,
                    boxShadow: canli
                      ? `0 0 36px ${anaRenk}cc, inset 0 0 0 1px rgba(255,255,255,0.6)`
                      : secili
                        ? `0 0 28px ${anaRenk}aa`
                        : `0 8px 24px rgba(0,0,0,0.45)`,
                  }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className={`truncate text-xs font-bold ${canli ? "text-slate-950" : "text-white"}`}>{d.ad}</span>
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        canli
                          ? "animate-ping bg-white"
                          : hata
                            ? "bg-rose-400"
                            : kapali
                              ? "bg-slate-500"
                              : "bg-emerald-400"
                      }`}
                    />
                  </div>
                  {d.alt && (
                    <span className={`truncate text-[10px] font-medium ${canli ? "text-slate-900/90" : "text-slate-300/85"}`}>
                      {d.alt}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Sağ alt kamera kontrolleri */}
        <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCam((c) => ({ ...c, zoom: Math.min(1.15, +(c.zoom + 0.1).toFixed(2)) }))}
            title="Yakınlaştır"
            aria-label="Yakınlaştır"
            className="rounded-lg border border-white/15 bg-slate-900/80 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-800 max-lg:w-11"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setCam((c) => ({ ...c, zoom: Math.max(Math.min(0.45, sigan), +(c.zoom - 0.1).toFixed(2)) }))}
            title="Uzaklaştır"
            aria-label="Uzaklaştır"
            className="rounded-lg border border-white/15 bg-slate-900/80 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-800 max-lg:w-11"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => setCam({ ...VARSAYILAN_KAMERA, zoom: sigan })}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <Simge ad="yenile" className="h-3 w-3" />
            Sıfırla
          </button>
        </div>

        <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-lg border border-white/10 bg-slate-950/65 px-2.5 py-1 text-[11px] text-slate-400">
          Sürükle: 3B döndür · Kutuyu seç: yolu gör
        </div>
      </div>

      {/* Alt seçili detay / özet şeridi */}
      {altBilgi && <div className="border-t border-white/10 bg-slate-950/80 px-4 py-3 text-xs text-slate-200">{altBilgi}</div>}
    </div>
  );
}
