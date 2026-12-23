/** Canlı akış uçlarının yanıtı: SSE ya da `?bicim=liste` ile uzun yoklama (tarayıcı tarafı: akis.ts). */
export async function akisYaniti(
  istek: Request,
  ac: (iptal: AbortSignal) => Promise<ReadableStream<Uint8Array>>,
  atla: number,
): Promise<Response> {
  if (new URL(istek.url).searchParams.get("bicim") !== "liste") {
    return new Response(await ac(istek.signal), {
      headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" },
    });
  }
  const bitir = new AbortController();
  try {
    const akis = await ac(AbortSignal.any([istek.signal, bitir.signal]));
    return Response.json(await akistanTopla(akis, atla), { headers: { "cache-control": "no-store" } });
  } finally {
    bitir.abort();
  }
}

/** `?atla=` değeri; geçersizse 0. */
export const atlaOku = (istek: Request) => Math.max(0, Math.floor(Number(new URL(istek.url).searchParams.get("atla"))) || 0);

/**
 * SSE akışında `atla` olaydan sonrasını toplar. Yeni olay varsa akış `sessizMs` susunca, yoksa en geç
 * `bekleMs` sonra döner. `bitti`: akış karşı taraftan kapandı.
 */
export async function akistanTopla(
  akis: ReadableStream<Uint8Array>,
  atla: number,
  { bekleMs = 20_000, sessizMs = 150 } = {},
): Promise<{ olaylar: string[]; bitti: boolean }> {
  const okuyucu = akis.getReader();
  const cozucu = new TextDecoder();
  const olaylar: string[] = [];
  const son = Date.now() + bekleMs;
  let artik = "";
  let gorulen = 0;
  try {
    for (;;) {
      const kalan = olaylar.length ? sessizMs : son - Date.now();
      let zaman: ReturnType<typeof setTimeout> | undefined;
      const parca = await Promise.race([
        okuyucu.read(),
        new Promise<null>((tamam) => (zaman = setTimeout(() => tamam(null), Math.max(0, kalan)))),
      ]).finally(() => clearTimeout(zaman));
      if (parca === null) return { olaylar, bitti: false };
      if (parca.done) return { olaylar, bitti: true };
      artik += cozucu.decode(parca.value, { stream: true });
      const satirlar = artik.split("\n");
      artik = satirlar.pop()!;
      for (const s of satirlar) if (s.startsWith("data:") && gorulen++ >= atla) olaylar.push(s.slice(5).trim());
    }
  } finally {
    okuyucu.cancel().catch(() => {});
  }
}
