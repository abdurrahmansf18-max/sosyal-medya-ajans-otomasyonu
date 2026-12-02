/** Panel API'sinin döndürdüğü, kodu ve Türkçe mesajı olan hata. */
export class PanelHatasi extends Error {
  constructor(
    readonly kod: string,
    readonly mesaj: string,
    readonly http = 400,
  ) {
    super(`${kod}: ${mesaj}`);
  }
}

export function hataYaniti(e: unknown): Response {
  if (e instanceof PanelHatasi) return Response.json({ kod: e.kod, mesaj: e.mesaj }, { status: e.http });
  console.error("beklenmeyen hata", e);
  return Response.json({ kod: "BEKLENMEYEN_HATA", mesaj: "Beklenmeyen bir hata oluştu." }, { status: 500 });
}
