/** Küçük çizgi simgeler (harici kütüphane yok). */
const YOLLAR = {
  calistir: "M5 3l14 9-14 9V3z",
  onay: "M9 12l2 2 4-4M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  gecmis: "M12 8v4l3 3M3.05 11a9 9 0 112.13 5.86M3 4v5h5",
  ayar: "M10.3 4.3a1.7 1.7 0 013.4 0l.2.9a1.7 1.7 0 002.5 1l.8-.4a1.7 1.7 0 012.3 2.4l-.5.8a1.7 1.7 0 001 2.5l.9.2a1.7 1.7 0 010 3.4l-.9.2a1.7 1.7 0 00-1 2.5l.5.8a1.7 1.7 0 01-2.3 2.4l-.8-.4a1.7 1.7 0 00-2.5 1l-.2.9a1.7 1.7 0 01-3.4 0l-.2-.9a1.7 1.7 0 00-2.5-1l-.8.4a1.7 1.7 0 01-2.3-2.4l.5-.8a1.7 1.7 0 00-1-2.5l-.9-.2a1.7 1.7 0 010-3.4l.9-.2a1.7 1.7 0 001-2.5l-.5-.8a1.7 1.7 0 012.3-2.4l.8.4a1.7 1.7 0 002.5-1l.2-.9zM12 15a3 3 0 100-6 3 3 0 000 6z",
  tamam: "M5 13l4 4L19 7",
  carpi: "M6 6l12 12M18 6L6 18",
  yayin: "M4 12v7a1 1 0 001 1h14a1 1 0 001-1v-7M16 6l-4-4-4 4M12 2v14",
  yenile: "M4 4v5h5M20 20v-5h-5M5.6 15a7 7 0 0011.8 2.4M18.4 9A7 7 0 006.6 6.6",
  uyari: "M12 9v4m0 4h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z",
  baglanti: "M10 14a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7M14 10a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7",
  video: "M15 10l4.6-2.3A1 1 0 0121 8.6v6.8a1 1 0 01-1.4.9L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z",
  kisi: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
  saat: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z",
  sunucu: "M5 12h14M5 12a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2M5 12a2 2 0 00-2 2v4a2 2 0 002 2h14a2 2 0 002-2v-4a2 2 0 00-2-2m-2-4h.01M17 16h.01",
  ok: "M15 19l-7-7 7-7",
  akis: "M4 4h6v6H4zM14 14h6v6h-6zM7 10v3a2 2 0 002 2h5M17 14V9a2 2 0 00-2-2h-5",
  sohbet: "M21 12a8 8 0 01-11.6 7.1L4 20l1-4.4A8 8 0 1121 12zM8 10h8M8 14h5",
  disari: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5",
} as const;

export type SimgeAdi = keyof typeof YOLLAR;

export function Simge({ ad, className = "h-4 w-4" }: { ad: SimgeAdi; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={YOLLAR[ad]} />
    </svg>
  );
}
