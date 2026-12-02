import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;
const addFormats = require("ajv-formats").default;

/** sozlesme/semalar altındaki JSON şemalarıyla (Draft 2020-12, biçim denetimli) doğrulama. */
export class Dogrulayici {
  private readonly ajv: any;
  private readonly onbellek = new Map<string, any>();

  constructor(private readonly semaKlasoru: string) {
    this.ajv = new Ajv2020({ allErrors: true, strict: false });
    addFormats(this.ajv);
  }

  /** Geçerliyse null, değilse okunabilir hata metni döner. */
  dogrula(semaAdi: string, veri: unknown): string | null {
    let dogrula = this.onbellek.get(semaAdi);
    if (!dogrula) {
      const sema = JSON.parse(readFileSync(join(this.semaKlasoru, `${semaAdi}.schema.json`), "utf8"));
      delete sema.$id;
      dogrula = this.ajv.compile(sema);
      this.onbellek.set(semaAdi, dogrula);
    }
    if (dogrula(veri)) return null;
    return (dogrula.errors ?? []).map((h: any) => `${h.instancePath || "(kök)"}: ${h.message}`).join("; ");
  }
}
