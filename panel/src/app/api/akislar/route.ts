import { akislar } from "@/lib/n8n";

export const dynamic = "force-dynamic";

/** n8n akışları ve son çalışmaları; n8n'e ulaşılamazsa da 200 döner (n8n.erisilebilir: false). */
export async function GET() {
  return Response.json(await akislar());
}
