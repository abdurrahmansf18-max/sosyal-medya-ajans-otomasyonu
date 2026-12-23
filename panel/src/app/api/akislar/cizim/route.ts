import { akisCizimi } from "@/lib/n8n";

export const dynamic = "force-dynamic";

/** Canlı Akış'ın n8n görünümü: GET ?akis=uretim-ve-kurgu → akışın kutuları ve bağları. */
export async function GET(istek: Request) {
  const akis = new URL(istek.url).searchParams.get("akis") ?? "";
  if (!/^[a-z][a-z0-9-]{0,63}$/.test(akis)) return Response.json({ kod: "GECERSIZ_ISTEK", mesaj: "akis geçersiz." }, { status: 422 });
  return Response.json(await akisCizimi(akis));
}
