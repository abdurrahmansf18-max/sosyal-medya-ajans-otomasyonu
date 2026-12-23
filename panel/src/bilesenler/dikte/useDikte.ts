"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DikteDurumu, YaziSonucu } from "@/lib/dikte";
import { api } from "../ortak";
import { Kayit } from "./kayit";
import { DikteOturumu, type Gonder } from "./oturum";

export type DikteAsamasi = "kapali" | "aciliyor" | "dinliyor" | "netlesiyor";

/** Açık unutulan mikrofon bu süre sonunda kendisi kapanır; söylenenler yazıya dökülür. */
export const EN_UZUN_KAYIT_SN = 300;

const gonder: Gonder = async (ses, asama, onceki, iptal) => {
  const govde = new FormData();
  govde.set("ses", ses, "ses.wav");
  govde.set("asama", asama);
  govde.set("onceki", onceki.slice(-300));
  const y = await fetch("/api/dikte", { method: "POST", body: govde, signal: iptal });
  const g = await y.json().catch(() => null);
  if (!y.ok || !g) throw new Error(g?.mesaj ?? `HTTP ${y.status}`);
  return g as YaziSonucu;
};

function acilamadi(e: any): string {
  switch (e?.name) {
    case "NotAllowedError":
      return "Mikrofon izni verilmedi. Tarayıcının adres çubuğundaki site ayarlarından mikrofona izin verip yeniden deneyin.";
    case "NotFoundError":
      return "Mikrofon bulunamadı. Bir mikrofon bağlı olduğundan emin olun.";
    case "NotReadableError":
      return "Mikrofonu başka bir uygulama kullanıyor olabilir. Onu kapatıp yeniden deneyin.";
    default:
      return e?.message || "Mikrofon açılamadı.";
  }
}

function modelMesaji(d: DikteDurumu): string | null {
  if (d.model === "hazir") return null;
  if (d.mesaj) return d.mesaj;
  const oran = d.ilerleme ? ` (%${Math.round(d.ilerleme * 100)})` : "";
  return `Konuşma tanıma modeli ilk kullanım için indiriliyor${oran}. Bitince mikrofonu yeniden açın.`;
}

/** Mikrofonla yazma. `bitince` kesin yazıyla bir kez çağrılır; vazgeçilirse çağrılmaz. */
export function useDikte(bitince: (yazi: string) => void) {
  const [asama, setAsama] = useState<DikteAsamasi>("kapali");
  const [yazi, setYazi] = useState("");
  const [seviye, setSeviye] = useState(0);
  const [sureSn, setSureSn] = useState(0);
  const [hata, setHata] = useState<string | null>(null);
  const oturum = useRef<DikteOturumu | null>(null);
  /** Her açma ve kapamada artar; eski açılışın geç gelen yanıtı yenisini etkilemez. */
  const sira = useRef(0);
  const sonuc = useRef(bitince);
  sonuc.current = bitince;

  const bitir = useCallback(async () => {
    const o = oturum.current;
    if (!o) return;
    oturum.current = null;
    const no = ++sira.current;
    setAsama("netlesiyor");
    const { metin, eksik } = await o.bitir();
    if (no !== sira.current) return;
    setAsama("kapali");
    if (metin) sonuc.current(metin);
    if (eksik) setHata(`Son bölüm tam çözülemedi, yazıyı gözden geçirin. (${eksik.message})`);
    else if (!metin) setHata("Konuşma duyulmadı. Mikrofonun açık ve doğru mikrofonun seçili olduğunu denetleyin.");
  }, []);

  const vazgec = useCallback(() => {
    sira.current++;
    oturum.current?.vazgec();
    oturum.current = null;
    setAsama("kapali");
  }, []);

  const baslat = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setHata("Tarayıcı mikrofona yalnızca güvenli adreste izin verir: bu bilgisayarda http://127.0.0.1:3000, telefonda https ile başlayan link.");
      return;
    }
    const no = ++sira.current;
    setHata(null);
    setYazi("");
    setSureSn(0);
    setSeviye(0);
    setAsama("aciliyor");
    const model = api<DikteDurumu>("/api/dikte/hazirla", { method: "POST" }).then(modelMesaji, (e: Error) => e.message);
    try {
      const kayit = await Kayit.ac((s) => no === sira.current && setSeviye(s), () => void bitir());
      const engel = await model;
      if (engel || no !== sira.current) {
        kayit.birak();
        if (no !== sira.current) return;
        setHata(engel);
        setAsama("kapali");
        return;
      }
      oturum.current = new DikteOturumu(kayit, gonder, (y) => no === sira.current && setYazi(y));
      setAsama("dinliyor");
    } catch (e) {
      if (no !== sira.current) return;
      setHata(acilamadi(e));
      setAsama("kapali");
    }
  }, [bitir]);

  useEffect(() => {
    if (asama !== "dinliyor") return;
    const bas = Date.now();
    const t = setInterval(() => {
      const gecen = Math.floor((Date.now() - bas) / 1000);
      setSureSn(gecen);
      if (gecen >= EN_UZUN_KAYIT_SN) void bitir();
    }, 250);
    return () => clearInterval(t);
  }, [asama, bitir]);

  // Sayfadan çıkınca mikrofon açık kalmaz.
  useEffect(() => vazgec, [vazgec]);

  return { asama, yazi, seviye, sureSn, hata, hatayiKapat: () => setHata(null), baslat, bitir, vazgec };
}
