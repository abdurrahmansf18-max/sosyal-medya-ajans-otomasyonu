"use client";

import { useState } from "react";
import type { OnayKaydi } from "@/lib/tipler";
import { Simge } from "./simgeler";

/** /api/onay-listesi kaydı. */
/** Onay listesi kaydının ekrandaki hâli (panel/src/lib/onay.ts → onayListesiGorunumu). */
export type VideoGorunum = OnayKaydi & { video_var: boolean; calistirma_id: string; alan_adi?: string; paylasilabilir?: boolean };

/** Videonun kendi karesi; dosya yoksa veya açılamazsa başlıktan yapılmış kapak. */
export function Kapak({ v, yazisiz = false }: { v: VideoGorunum; yazisiz?: boolean }) {
  const [bozuk, setBozuk] = useState(false);
  if (v.video_var && !bozuk) {
    return (
      <video
        key={v.video_id}
        src={`/api/video/${encodeURIComponent(v.video_id)}#t=1`}
        preload="metadata"
        muted
        playsInline
        tabIndex={-1}
        onError={() => setBozuk(true)}
        className="pointer-events-none h-full w-full scale-[1.02] object-cover"
      />
    );
  }
  return (
    <span className="kapaksiz flex h-full w-full flex-col justify-between bg-linear-to-br from-one-cikan to-[color-mix(in_oklab,var(--ikinci)_60%,var(--ana-2))] p-[13%] text-left text-one-cikan-metin [container-type:inline-size]">
      {!yazisiz && (
        <>
          <Simge ad="video" className="h-7 w-7" />
          {/* Çok dar kapakta (yandaki uzak kapaklar) başlık sığmaz; yalnız simge kalır. */}
          <span className="line-clamp-6 break-words font-baslik text-[clamp(0.75rem,15cqw,1.6rem)] font-bold leading-tight @max-[4rem]:hidden">{v.baslik}</span>
        </>
      )}
    </span>
  );
}
