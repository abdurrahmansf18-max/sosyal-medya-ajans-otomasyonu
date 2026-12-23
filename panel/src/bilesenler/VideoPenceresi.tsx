"use client";

import { useEffect } from "react";
import { Simge } from "./simgeler";

/** Videoyu sayfanın üstünde açar; dışına dokununca, Kapat ile veya Esc ile kapanır. */
export function VideoPenceresi({ v, kapat }: { v: { video_id: string; baslik: string }; kapat: () => void }) {
  useEffect(() => {
    const tus = (e: KeyboardEvent) => {
      if (e.key === "Escape") kapat();
    };
    window.addEventListener("keydown", tus);
    return () => window.removeEventListener("keydown", tus);
  }, [kapat]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={v.baslik}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) kapat();
      }}
    >
      <div className="flex w-full max-w-sm flex-col gap-3 rounded-2xl bg-yuzey p-4 text-metin shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <h3 className="line-clamp-2 text-sm font-bold">{v.baslik}</h3>
          <button type="button" aria-label="Kapat" onClick={kapat} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg hover:bg-yuzey-uzeri">
            <Simge ad="carpi" className="h-5 w-5" />
          </button>
        </div>
        <video controls autoPlay playsInline className="mx-auto aspect-[9/16] max-h-[72dvh] rounded-2xl bg-black" src={`/api/video/${encodeURIComponent(v.video_id)}`} />
      </div>
    </div>
  );
}
