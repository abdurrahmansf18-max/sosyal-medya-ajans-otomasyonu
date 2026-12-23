import { calismaAyrintisi } from "@/lib/n8n";

export const dynamic = "force-dynamic";

/** n8n Akışları sayfası: GET ?id=<çalışma> → adımlar, süreleri ve sade hata. */
export async function GET(istek: Request) {
  const id = new URL(istek.url).searchParams.get("id") ?? "";
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return Response.json({ kod: "GECERSIZ_ISTEK", mesaj: "id geçersiz." }, { status: 422 });
  const ayrinti = await calismaAyrintisi(id);
  if (!ayrinti) return Response.json({ kod: "N8N_ERISILEMEDI", mesaj: "Çalışmanın ayrıntısı n8n'den alınamadı." }, { status: 502 });
  return Response.json(ayrinti);
}
