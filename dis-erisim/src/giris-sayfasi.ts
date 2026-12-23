const kacis = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Giriş sayfası. Tek dosyadır, dışarıdan hiçbir şey yüklemez; renkler panelin Gözlemevi görünümündendir. */
export function girisSayfasi({ sonra, hata }: { sonra: string; hata?: string }): string {
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="dark light">
<title>Panel girişi</title>
<style>
:root{--zemin:#1c1124;--yuzey:#2a1b35;--metin:#f8f0f8;--ikincil:#d3c3dd;--kenar:#7d6494;--ana:#ffb48a;--ana-metin:#1c1124;--odak:#c8b2ff;--hata:#ff9db4}
@media (prefers-color-scheme:light){:root{--zemin:#f4edf9;--yuzey:#fff;--metin:#241331;--ikincil:#544063;--kenar:#a287b7;--ana:#ff9f6e;--ana-metin:#241331;--odak:#6b2fa0;--hata:#a81e45}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:1.5rem max(1.25rem,env(safe-area-inset-right)) 1.5rem max(1.25rem,env(safe-area-inset-left));background:var(--zemin);color:var(--metin);font:1rem/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif}
form{width:100%;max-width:24rem;background:var(--yuzey);border-radius:1.5rem;padding:1.75rem}
h1{margin:0 0 1.25rem;font-size:1.5rem;line-height:1.25}
label{display:block;margin-bottom:.4rem;font-weight:600}
input,button{width:100%;min-height:3rem;border-radius:1rem;font:inherit}
input[type=password]{border:1px solid var(--kenar);background:var(--zemin);color:var(--metin);padding:0 1rem}
button{margin-top:1rem;border:0;background:var(--ana);color:var(--ana-metin);font-weight:700;cursor:pointer}
:is(input,button):focus-visible{outline:3px solid var(--odak);outline-offset:2px}
.hata{margin:.6rem 0 0;color:var(--hata);font-weight:600}
.not{margin:1rem 0 0;color:var(--ikincil);font-size:.9rem}
</style>
</head>
<body>
<form method="post" action="/__kapi/giris">
<h1>Bilim Ajansı paneli</h1>
<input type="hidden" name="sonra" value="${kacis(sonra)}">
<label for="parola">Parola</label>
<input id="parola" name="parola" type="password" autocomplete="current-password" maxlength="200" required autofocus${hata ? ' aria-invalid="true" aria-describedby="hata"' : ""}>
${hata ? `<p class="hata" id="hata" role="alert">${kacis(hata)}</p>` : ""}
<button type="submit">Giriş yap</button>
<p class="not">Parolayı, linki açan kişi panelin Ayarlar ekranında belirler.</p>
</form>
</body>
</html>`;
}
