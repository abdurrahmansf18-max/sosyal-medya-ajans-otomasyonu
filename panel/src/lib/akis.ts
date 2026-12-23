import { yerelAdMi } from "./yerel";

/** Tarayıcıda canlı akış: bu bilgisayarda SSE (EventSource), başka bir adla (tünel, paylaşım linki) açılınca uzun yoklama. */
export type Akis = Pick<EventSource, "onopen" | "onmessage" | "onerror" | "close">;

/** Tünellerin bir kısmı SSE'yi taşımaz veya yanıtı biriktirir (ör. Cloudflare Quick Tunnel); uzun yoklama her yerde çalışır. */
export function akisAc(yol: string): Akis {
  return yerelAdMi(location.hostname) ? new EventSource(yol) : new YoklamaAkisi(yol);
}

/**
 * EventSource gibi davranır; olayları `?bicim=liste&atla=<n>` isteğiyle ister. Sunucu yeni olay gelene
 * kadar (en çok 20 sn) yanıtı bekletir. Kopunca kaldığı yerden sürer, gelen olayları yeniden göndermez.
 */
export class YoklamaAkisi implements Akis {
  onopen: Akis["onopen"] = null;
  onmessage: Akis["onmessage"] = null;
  onerror: Akis["onerror"] = null;
  private readonly iptal = new AbortController();

  constructor(
    private readonly yol: string,
    private readonly araMs = 3000,
  ) {
    void this.dinle();
  }

  close(): void {
    this.iptal.abort();
  }

  private async dinle(): Promise<void> {
    const { signal } = this.iptal;
    let atla = 0;
    let acildi = false;
    while (!signal.aborted) {
      let ara = 0;
      try {
        const y = await fetch(`${this.yol}${this.yol.includes("?") ? "&" : "?"}bicim=liste&atla=${atla}`, { cache: "no-store", signal });
        if (!y.ok) throw new Error(`HTTP ${y.status}`);
        const { olaylar, bitti } = (await y.json()) as { olaylar: string[]; bitti: boolean };
        if (signal.aborted) return;
        if (!acildi) {
          acildi = true;
          this.onopen?.call(this as unknown as EventSource, new Event("open"));
        }
        for (const data of olaylar) {
          atla++;
          this.onmessage?.call(this as unknown as EventSource, new MessageEvent("message", { data }));
          if (signal.aborted) return; // dinleyen, son olayda akışı kapatmış olabilir
        }
        if (bitti) ara = this.araMs;
      } catch {
        if (signal.aborted) return;
        this.onerror?.call(this as unknown as EventSource, new Event("error"));
        ara = this.araMs;
      }
      if (ara) await new Promise((r) => setTimeout(r, ara));
    }
  }
}
