import { sinirBirlestir, sinirOlayi, type ClaudeSiniri } from "./claude-siniri.js";
import { kisalt, type OlayGirdisi } from "./olaylar.js";

/** Sözleşmedeki araç (HTTP servisi) adları; komutlarda geçerse olaya araç adı olarak yazılır. */
const ARACLAR = [
  "threejs-render", "wan-uret", "gorsel-uret", "seslendir", "kurgu", "instagram-yayinla", "istatistik-al",
];
const ARAC_DESENI = new RegExp(`\\b(${ARACLAR.join("|")})\\b`);
/** Gürültü olmasın diye olay akışına yazılmayan okuma araçları (hata verirlerse uyarı yazılır). */
const SESSIZ_ARACLAR = new Set(["Read", "Glob", "Grep", "TodoWrite", "ToolSearch"]);
const ALT_AJAN_ARACLARI = new Set(["Agent", "Task"]);
/** Okunması olay akışına yazılan hafıza dosyaları (ajans hafızası ve onay listesi). */
const HAFIZA_DESENI = /(^|\/)(context\/|veri\/hafiza\/|veri\/onay-listesi\.json$)/;

type Icerik = { type: string; [anahtar: string]: any };

function metne(icerik: unknown): string {
  if (typeof icerik === "string") return icerik;
  if (Array.isArray(icerik)) {
    return icerik.map((p) => (p && typeof p === "object" && "text" in p ? String(p.text) : "")).join(" ");
  }
  return "";
}

/** Alt ajan çıktısından Claude Code'un iç bilgilerini (devir başlığı, agentId, kullanım) temizler. */
export function altAjanCiktisi(metin: string): string {
  return metin
    .replace(/^\s*<tools-used-before-summary>[\s\S]*?<\/tools-used-before-summary>\s*/, "")
    .replace(/^\[Subagent hand-back\][^\n]*\n?/, "")
    .replace(/<usage>[\s\S]*?<\/usage>/g, "")
    .replace(/\s*agentId: [\s\S]*$/, "")
    .trim();
}

/** Araç adı yalnızca araç iş API'sine giden komutta (…/isler) araç çağrısı sayılır; ör. şema adı (wan-uret-istegi) sayılmaz. */
function aracAdi(komut: string): string | undefined {
  return /\/isler\b/.test(komut) ? ARAC_DESENI.exec(komut)?.[1] : undefined;
}

/** Kabuk komutunu sözcüklere ayırır (tek ve çift tırnak, çift tırnakta \ kaçışı). */
export function kabukSozcukleri(komut: string): string[] {
  const sozcukler: string[] = [];
  let simdiki = "";
  let dolu = false;
  let tirnak: string | null = null;
  for (let i = 0; i < komut.length; i++) {
    const c = komut[i];
    if (tirnak) {
      if (c === tirnak) tirnak = null;
      else if (c === "\\" && tirnak === '"' && i + 1 < komut.length) simdiki += komut[++i];
      else simdiki += c;
    } else if (c === '"' || c === "'") {
      tirnak = c;
      dolu = true;
    } else if (/\s/.test(c)) {
      if (dolu || simdiki) sozcukler.push(simdiki);
      simdiki = "";
      dolu = false;
    } else {
      simdiki += c;
      dolu = true;
    }
  }
  if (dolu || simdiki) sozcukler.push(simdiki);
  return sozcukler;
}

/** `ajans karar <id> <tur> "<gerekçe>" [--kimden x] [--kime y]`: şefin kararı. */
function karar(komut: string): Record<string, string> | undefined {
  const s = kabukSozcukleri(komut.trim());
  if (s[0] !== "ajans" || s[1] !== "karar" || s.length < 5) return undefined;
  const sonuc: Record<string, string> = { calistirma_id: s[2], karar: s[3] };
  const gerekce: string[] = [];
  for (let i = 4; i < s.length; i++) {
    if (s[i] === "--kimden" || s[i] === "--kime") sonuc[s[i].slice(2)] = s[++i] ?? "";
    else gerekce.push(s[i]);
  }
  sonuc.gerekce = gerekce.join(" ");
  return sonuc;
}

/** `ajans akis <akis> ...` / `ajans akis-bekle <akis_is_id>`: şefin n8n'e verdiği işler. */
const AKIS_KOMUTU = /\bajans\s+akis(-bekle)?\s+(\S+)/;

/** stream-json result olayından maliyet ve token kullanımını çıkarır (varsa). */
export function tokenVeMaliyet(o: any): Record<string, unknown> {
  const veri: Record<string, unknown> = {};
  if (typeof o?.total_cost_usd === "number" && Number.isFinite(o.total_cost_usd)) {
    veri.maliyet_usd = Number(o.total_cost_usd.toFixed(6));
  }
  const u = o?.usage;
  if (u && typeof u === "object") {
    const token: Record<string, number> = {};
    if (typeof u.input_tokens === "number") token.girdi = u.input_tokens;
    if (typeof u.output_tokens === "number") token.cikti = u.output_tokens;
    if (typeof u.cache_read_input_tokens === "number") token.onbellek_okuma = u.cache_read_input_tokens;
    if (typeof u.cache_creation_input_tokens === "number") token.onbellek_yazma = u.cache_creation_input_tokens;
    if (Object.keys(token).length > 0) veri.token = token;
  }
  return veri;
}

/**
 * Claude Code'un `--output-format stream-json --verbose` satırlarını sözleşmedeki
 * `olay` kayıtlarına çevirir. Adım olayları (`adim`) buradan değil, durum.json
 * izlenerek üretilir.
 */
export class AkisCevirici {
  /** @param anaAjan Oturumun ana ajanı: şef ("orkestrator") ya da analiz çalıştırmasında "analiz". */
  constructor(private readonly anaAjan = "orkestrator") {}

  private readonly altAjanlar = new Map<string, string>();
  private readonly cagrilar = new Map<string, { ad: string; arac?: string; ajan: string }>();
  private readonly reddedilenler = new Set<string>();
  private oturumAcildi = false;
  /** Oturumun açıldığı model (Opus kanıtı); init olayından okunur. */
  model?: string;
  /** Claude kullanım sınırı doldu (rate_limit_event "rejected" veya usage_limit_reached sonucu). */
  claudeSiniri?: ClaudeSiniri;

  cevir(o: any): OlayGirdisi[] {
    if (!o || typeof o !== "object") return [];
    const sinir = sinirOlayi(o);
    if (sinir) this.claudeSiniri = sinirBirlestir(this.claudeSiniri, sinir);
    switch (o.type) {
      case "system":
        return this.sistem(o);
      case "assistant":
        return this.asistan(o);
      case "user":
        return this.kullanici(o);
      case "result":
        return this.sonuc(o);
      case "rate_limit_event":
        return this.limit(o);
      default:
        return [];
    }
  }

  private ajanAdi(o: any): string {
    const ust = o.parent_tool_use_id as string | null | undefined;
    return (ust && this.altAjanlar.get(ust)) || this.anaAjan;
  }

  private sistem(o: any): OlayGirdisi[] {
    if (o.subtype === "init") {
      if (this.oturumAcildi) return [];
      this.oturumAcildi = true;
      this.model = o.model;
      const varsayilan = new Set(["claude", "Explore", "general-purpose", "Plan", "statusline-setup"]);
      const altAjanlar = (o.agents ?? []).filter((a: string) => !varsayilan.has(a) && a !== this.anaAjan);
      return [{
        tur: "ajan_mesaji",
        ajan: this.anaAjan,
        mesaj: `${this.oturumAdi()} oturumu açıldı (model: ${o.model}, izin modu: ${o.permissionMode}).`,
        veri: {
          ana_ajan: this.anaAjan,
          model: o.model,
          izin_modu: o.permissionMode,
          alt_ajanlar: altAjanlar,
          claude_code_surumu: o.claude_code_version,
        },
      }];
    }
    if (o.subtype === "permission_denied") {
      if (o.tool_use_id) this.reddedilenler.add(o.tool_use_id);
      const cagri = o.tool_use_id ? this.cagrilar.get(o.tool_use_id) : undefined;
      return [{
        tur: "uyari",
        ajan: cagri?.ajan ?? this.anaAjan,
        mesaj: `İzin reddedildi: ${o.tool_name}${o.message ? ` (${kisalt(String(o.message), 160)})` : ""}`,
        veri: { arac: o.tool_name, izin_reddi: true },
      }];
    }
    return [];
  }

  private asistan(o: any): OlayGirdisi[] {
    const ajan = this.ajanAdi(o);
    const olaylar: OlayGirdisi[] = [];
    for (const p of (o.message?.content ?? []) as Icerik[]) {
      if (p.type === "text" && p.text?.trim()) {
        olaylar.push({ tur: "ajan_mesaji", ajan, mesaj: kisalt(p.text, 1000) });
      } else if (p.type === "tool_use") {
        olaylar.push(...this.aracCagrisi(p, ajan));
      }
    }
    return olaylar;
  }

  private aracCagrisi(p: Icerik, ajan: string): OlayGirdisi[] {
    const girdi = p.input ?? {};
    if (ALT_AJAN_ARACLARI.has(p.name)) {
      const altAjan = String(girdi.subagent_type ?? "alt-ajan");
      this.altAjanlar.set(p.id, altAjan);
      this.cagrilar.set(p.id, { ad: p.name, ajan });
      return [{
        tur: "ajan_mesaji",
        ajan,
        mesaj: `${altAjan} ajanı çağrıldı${girdi.description ? `: ${kisalt(String(girdi.description), 200)}` : "."}`,
        veri: { alt_ajan: altAjan },
      }];
    }
    if (p.name === "Bash") {
      const komut = String(girdi.command ?? "");
      const k = karar(komut);
      if (k) {
        // Karar komutunun kendisi olaydır; başarılı yanıtı ayrıca yazılmaz (hata verirse uyarı yazılır).
        this.cagrilar.set(p.id, { ad: "karar", ajan });
        const { gerekce, ...veri } = k;
        const yon = veri.kimden || veri.kime ? ` [${veri.kimden ?? "?"} → ${veri.kime ?? "?"}]` : "";
        return [{ tur: "ajan_mesaji", ajan, mesaj: kisalt(`Karar (${veri.karar})${yon}: ${gerekce}`, 600), veri }];
      }
      const akis = AKIS_KOMUTU.exec(komut);
      if (akis) {
        this.cagrilar.set(p.id, { ad: p.name, arac: "n8n", ajan });
        const veri: Record<string, unknown> = { arac: "n8n", komut: kisalt(komut, 500) };
        veri[akis[1] ? "akis_is_id" : "akis"] = akis[2];
        return [{ tur: "arac_cagrisi", ajan, mesaj: kisalt(String(girdi.description || komut), 300), veri }];
      }
      const arac = aracAdi(komut);
      this.cagrilar.set(p.id, { ad: p.name, arac, ajan });
      const veri: Record<string, unknown> = { arac: arac ?? "bash", komut: kisalt(komut, 500) };
      return [{ tur: "arac_cagrisi", ajan, mesaj: kisalt(String(girdi.description || komut), 300), veri }];
    }
    if (p.name === "Write" || p.name === "Edit" || p.name === "MultiEdit") {
      this.cagrilar.set(p.id, { ad: p.name, ajan });
      const yol = String(girdi.file_path ?? "").replace(/^\/app\//, "");
      return [{ tur: "arac_cagrisi", ajan, mesaj: `Dosya yazılıyor: ${yol}`, veri: { arac: p.name, dosya: yol } }];
    }
    this.cagrilar.set(p.id, { ad: p.name, ajan });
    if (p.name === "Skill") {
      const beceri = String(girdi.skill ?? girdi.command ?? "");
      return [{ tur: "arac_cagrisi", ajan, mesaj: `Beceri kullanılıyor: ${beceri}${girdi.args ? ` (${kisalt(String(girdi.args), 200)})` : ""}`, veri: { arac: "Skill", beceri } }];
    }
    if (p.name === "Read" && HAFIZA_DESENI.test(String(girdi.file_path ?? ""))) {
      const yol = String(girdi.file_path).replace(/^\/app\//, "");
      return [{ tur: "arac_cagrisi", ajan, mesaj: `Hafıza okunuyor: ${yol}`, veri: { arac: "Read", dosya: yol } }];
    }
    if (SESSIZ_ARACLAR.has(p.name)) return [];
    return [{ tur: "arac_cagrisi", ajan, mesaj: `${p.name} çağrıldı.`, veri: { arac: p.name } }];
  }

  private kullanici(o: any): OlayGirdisi[] {
    const olaylar: OlayGirdisi[] = [];
    for (const p of (o.message?.content ?? []) as Icerik[]) {
      if (p.type !== "tool_result") continue;
      const id = p.tool_use_id as string;
      if (this.reddedilenler.has(id)) continue; // izin reddi zaten uyarı olarak yazıldı
      const cagri = this.cagrilar.get(id);
      if (!cagri) continue;
      const metin = metne(p.content);
      if (ALT_AJAN_ARACLARI.has(cagri.ad)) {
        const altAjan = this.altAjanlar.get(id) ?? "alt-ajan";
        olaylar.push({
          tur: p.is_error ? "uyari" : "ajan_mesaji",
          ajan: altAjan,
          mesaj: `${altAjan} ajanı ${p.is_error ? "hata verdi" : "bitirdi"}: ${kisalt(altAjanCiktisi(metin), 600)}`,
          veri: { alt_ajan: altAjan },
        });
        continue;
      }
      if (p.is_error) {
        olaylar.push({
          tur: "uyari",
          ajan: cagri.ajan,
          mesaj: `${cagri.arac ?? cagri.ad} hata verdi: ${kisalt(metin, 300)}`,
          veri: { arac: cagri.arac ?? cagri.ad, hata: true },
        });
        continue;
      }
      if (cagri.ad !== "Bash") continue;
      const veri: Record<string, unknown> = { arac: cagri.arac ?? "bash" };
      const isId = /"is_id"\s*:\s*"([^"]+)"/.exec(metin)?.[1];
      const durum = /"durum"\s*:\s*"([a-z_]+)"/.exec(metin)?.[1];
      if (isId) veri.is_id = isId;
      if (durum) veri.durum = durum;
      olaylar.push({ tur: "arac_sonucu", ajan: cagri.ajan, mesaj: kisalt(metin, 300) || "(çıktı yok)", veri });
    }
    return olaylar;
  }

  private sonuc(o: any): OlayGirdisi[] {
    const veri: Record<string, unknown> = {
      sure_sn: Math.round((o.duration_ms ?? 0) / 1000),
      tur_sayisi: o.num_turns,
      izin_reddi_sayisi: (o.permission_denials ?? []).length,
      ...tokenVeMaliyet(o),
    };
    if (o.is_error || o.subtype !== "success") {
      return [{
        tur: "uyari",
        ajan: this.anaAjan,
        mesaj: `${this.oturumAdi()} oturumu hatayla bitti (${o.subtype}): ${kisalt(String(o.result ?? ""), 300) || "ayrıntı yok"}`,
        veri,
      }];
    }
    return [{
      tur: "ajan_mesaji",
      ajan: this.anaAjan,
      mesaj: `${this.oturumAdi()} oturumu bitti (${veri.sure_sn} sn, ${veri.tur_sayisi ?? "?"} tur, ${veri.izin_reddi_sayisi} izin reddi).`,
      veri,
    }];
  }

  private oturumAdi(): string {
    return this.anaAjan === "orkestrator" ? "Orkestratör" : `${this.anaAjan} ajanı`;
  }

  private limit(o: any): OlayGirdisi[] {
    const bilgi = o.rate_limit_info ?? {};
    if (bilgi.status === "allowed") return [];
    const yenilenme = bilgi.resetsAt ? `, yenilenme: ${bilgi.resetsAt}` : "";
    return [{
      tur: "uyari",
      ajan: this.anaAjan,
      mesaj: `Claude aboneliği kullanım limiti: ${bilgi.status} (${bilgi.rateLimitType ?? "?"}${yenilenme}).`,
      veri: { limit: bilgi },
    }];
  }
}
