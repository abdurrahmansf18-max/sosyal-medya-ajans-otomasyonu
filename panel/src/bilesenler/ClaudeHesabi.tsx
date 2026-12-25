"use client";

import { useEffect, useState } from "react";
import type { ClaudeHesapYaniti } from "@/lib/claude-hesap";
import { api, girdi, ikincilDugme, Uyari } from "./ortak";
import { Simge } from "./simgeler";

/** Anahtarı almak için proje klasöründe çalıştırılan komut (kur.sh'nin Claude adımıyla aynı). */
export const ANAHTAR_KOMUTU = "docker compose run --rm -it orkestrator claude setup-token";

const ROZET = {
  yesil: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30",
  gri: "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700",
  kirmizi: "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30",
} as const;

function Rozet({ durum, hata }: { durum?: ClaudeHesapYaniti; hata: boolean }) {
  const [ad, renk] = !durum
    ? hata ? ["Servis kapalı", ROZET.kirmizi] : ["Denetleniyor…", ROZET.gri]
    : durum.kimlik_modu === "api"
      ? ["API anahtarıyla", ROZET.yesil]
      : durum.kaynak === "yok"
        ? ["Bağlı değil", ROZET.kirmizi]
        : ["Kullanılıyor", ROZET.yesil];
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${renk}`}>{ad}</span>;
}

/** "23 Aralık 20:45" (bugünse "bugün 20:45"). */
function tarihMetni(iso: string): string {
  const d = new Date(iso);
  const tz = { timeZone: "Europe/Istanbul" } as const;
  const saat = d.toLocaleTimeString("tr-TR", { ...tz, hour: "2-digit", minute: "2-digit" });
  const gun = (x: Date) => x.toLocaleDateString("en-CA", tz);
  if (gun(d) === gun(new Date())) return `bugün ${saat}`;
  return `${d.toLocaleDateString("tr-TR", { ...tz, day: "numeric", month: "long" })} ${saat}`;
}

function KomutKutusu() {
  const [kopyalandi, setKopyalandi] = useState(false);
  return (
    <div className="flex items-stretch gap-2 max-sm:flex-col">
      <code className="min-w-0 flex-1 rounded-lg bg-slate-900 px-3 py-2 font-mono text-[13px] text-slate-100 [overflow-wrap:anywhere] dark:bg-black/50">
        {ANAHTAR_KOMUTU}
      </code>
      <button
        type="button"
        className={`${ikincilDugme} !py-2`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(ANAHTAR_KOMUTU);
            setKopyalandi(true);
            setTimeout(() => setKopyalandi(false), 2000);
          } catch {
            // pano izni yoksa kullanıcı komutu elle seçer
          }
        }}
      >
        <Simge ad={kopyalandi ? "tamam" : "kopyala"} className="h-4 w-4" />
        {kopyalandi ? "Kopyalandı" : "Kopyala"}
      </button>
    </div>
  );
}

/**
 * Hesap Bağlantıları'ndaki Claude kartı: ajanların kullandığı abonelik. Aynı anda tek hesap çalışır; yeni hesabın
 * anahtarı girilince orkestratör dener, çalışırsa sonraki işler o hesapla yapılır. Anahtar bir daha gösterilmez.
 */
export function ClaudeHesabi() {
  const [durum, setDurum] = useState<ClaudeHesapYaniti>();
  const [hata, setHata] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [form, setForm] = useState(false);
  const [anahtar, setAnahtar] = useState("");
  const [deneniyor, setDeneniyor] = useState(false);

  useEffect(() => {
    api<ClaudeHesapYaniti>("/api/claude-hesap")
      .then(setDurum)
      .catch((e: any) => setHata(e.message));
  }, []);

  async function kaydet() {
    if (!anahtar.trim() || deneniyor) return;
    setDeneniyor(true);
    setHata(null);
    setSonuc(null);
    try {
      const y = await api<ClaudeHesapYaniti>("/api/claude-hesap", { method: "PUT", body: JSON.stringify({ anahtar }) });
      setDurum(y);
      setSonuc(y.mesaj ?? "Yeni Claude hesabı kaydedildi.");
      setAnahtar("");
      setForm(false);
    } catch (e: any) {
      setHata(e.message);
    } finally {
      setDeneniyor(false);
    }
  }

  const degistirilebilir = durum && !durum.disaridan && durum.kimlik_modu === "abonelik";

  return (
    <section className="yuzey-alt flex min-w-0 flex-col gap-4 rounded-xl border p-4 lg:col-span-2" data-testid="hesap-claude">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h3 className="flex min-w-0 items-center gap-2.5 font-bold">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-vurgu/15 text-vurgu">
              <Simge ad="beyin" className="h-5 w-5" />
            </span>
            Claude <span className="font-medium text-metin-soluk">· Ajanlar</span>
          </h3>
          <Rozet durum={durum} hata={Boolean(hata && !durum)} />
        </div>
        <p className="mt-1 text-sm text-slate-500">
          Şefin ve ajanların kullandığı Claude aboneliği. Aynı anda tek hesap çalışır; yenisini girince sonraki işler o hesapla yapılır, süren iş
          eski hesapla biter.
        </p>
      </div>

      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {sonuc && <Uyari tur="basari">{sonuc}</Uyari>}

      {durum && (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {durum.kimlik_modu === "api" ? (
            <>Sistem Claude API anahtarıyla çalışıyor (.env: CLAUDE_KIMLIK_MODU=api); abonelik hesabı kullanılmıyor.</>
          ) : durum.kaynak === "panel" ? (
            <>
              Kullanılan anahtar: <b>panelden girildi</b>
              {durum.degistirilme && <> ({tarihMetni(durum.degistirilme)})</>}.
            </>
          ) : durum.kaynak === "kurulum" ? (
            <>
              Kullanılan anahtar: <b>kurulumda girildi</b> (.env dosyası).
            </>
          ) : (
            <>Claude anahtarı yok; ajanlar çalışamaz. Aşağıdan bir hesabın anahtarını girin.</>
          )}
        </p>
      )}
      {durum?.disaridan && (
        <Uyari tur="bilgi">Güvenlik için Claude hesabı yalnızca panelin kurulu olduğu bilgisayardan değiştirilebilir.</Uyari>
      )}

      {degistirilebilir && (form || durum.kaynak === "yok") && (
        <div className="grid gap-4">
          <ol className="grid gap-3 text-sm text-slate-700 dark:text-slate-200">
            <li className="grid min-w-0 gap-2">
              <span>
                <b>1.</b> Bilgisayarda proje klasöründe bir terminal açıp şu komutu çalıştırın:
              </span>
              <KomutKutusu />
              <span className="text-xs text-slate-500">
                Claude Code kurulu başka bir bilgisayarda <code className="font-mono">claude setup-token</code> komutu da aynı anahtarı verir.
              </span>
            </li>
            <li>
              <b>2.</b> Açılan bağlantıda yeni hesapla giriş yapın. Hesapta Claude Pro veya Max aboneliği olmalı.
            </li>
            <li>
              <b>3.</b> Terminalde çıkan, <code className="font-mono">sk-ant-oat01-</code> ile başlayan anahtarı aşağıya yapıştırın.
            </li>
          </ol>
          <label className="flex flex-col">
            <span className="mb-1.5 text-sm font-semibold text-slate-800">Claude anahtarı</span>
            <input
              type="password"
              name="claude.anahtar"
              autoComplete="off"
              spellCheck={false}
              placeholder="sk-ant-oat01-…"
              value={anahtar}
              disabled={deneniyor}
              onChange={(e) => setAnahtar(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault(); // dıştaki ayar formu gönderilmesin
                void kaydet();
              }}
              className={`${girdi} font-mono`}
            />
          </label>
          {deneniyor && <Uyari tur="bilgi">Anahtar deneniyor; yarım dakika kadar sürebilir. Bu sırada şimdiki hesap çalışmaya devam eder.</Uyari>}
          <p className="text-xs text-slate-500">
            Anahtar önce küçük bir Claude isteğiyle denenir; çalışmazsa kaydedilmez ve şimdiki hesap çalışmaya devam eder. Yalnızca bu bilgisayarda
            saklanır ve panelde bir daha gösterilmez.
          </p>
        </div>
      )}

      {degistirilebilir && (
        <div className="flex flex-wrap gap-2 max-sm:*:flex-1">
          {(form || durum.kaynak === "yok") && (
            <button type="button" className={ikincilDugme} disabled={!anahtar.trim() || deneniyor} onClick={kaydet} data-testid="claude-kaydet">
              {deneniyor ? "Deneniyor…" : "Dene ve kaydet"}
            </button>
          )}
          {durum.kaynak !== "yok" && (
            <button
              type="button"
              className={ikincilDugme}
              disabled={deneniyor}
              onClick={() => {
                setForm((f) => !f);
                setAnahtar("");
                setHata(null);
                setSonuc(null);
              }}
              data-testid="claude-degistir"
            >
              {form ? "Vazgeç" : "Hesabı değiştir"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
