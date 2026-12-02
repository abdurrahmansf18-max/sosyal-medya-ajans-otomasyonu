import { readFileSync } from "node:fs";
import { join } from "node:path";
import Ajv2020Modul from "ajv/dist/2020.js";
import formatlarModul from "ajv-formats";
import { yapilandirma } from "./yapilandirma";

const Ajv2020: any = (Ajv2020Modul as any).default ?? Ajv2020Modul;
const formatlariEkle: any = (formatlarModul as any).default ?? formatlarModul;

const derlenmis = new Map<string, any>();
let ajv: any;

/** sozlesme/semalar altındaki şemayı yükler (Draft 2020-12, biçim denetimli: uri, date-time). */
export function sema(ad: string): any {
  return JSON.parse(readFileSync(join(yapilandirma().sozlesmeKlasoru, "semalar", `${ad}.schema.json`), "utf8"));
}

/** Geçerliyse null, değilse okunabilir hata metni. */
export function dogrula(ad: string, veri: unknown): string | null {
  const anahtar = `${yapilandirma().sozlesmeKlasoru}|${ad}`;
  let f = derlenmis.get(anahtar);
  if (!f) {
    if (!ajv) {
      ajv = new Ajv2020({ allErrors: true, strict: false });
      formatlariEkle(ajv);
    }
    const s = sema(ad);
    delete s.$id;
    f = ajv.compile(s);
    derlenmis.set(anahtar, f);
  }
  if (f(veri)) return null;
  return (f.errors ?? []).map((h: any) => `${h.instancePath || "(kök)"} ${h.message}`).join("; ");
}
