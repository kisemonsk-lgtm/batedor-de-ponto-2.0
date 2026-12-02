/* Cache do app para funcionar no tablet/celular mesmo sem internet.
   Estratégia: REDE PRIMEIRO — com internet, o arquivo novo sempre chega;
   o cache é a reserva para quando estiver offline. */
const CACHE = "cas-ponto-v67";
const ARQUIVOS = [
  "./",
  "./index.html",
  "./estilo.css",
  "./app.js",
  "./funcionarios.js",
  "./nuvem.js",
  "./firebase-config.js",
  "./registros-outubro.js",
  "./logo-cas.png",
  "./jspdf.umd.min.js",
  "./html2canvas.min.js",
  "./manifest.webmanifest",
  "./icone-192.png",
  "./icone-512.png",
  "./icone-maskable-512.png",
  "./apple-touch-icon.png"
];

self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys().then((chaves) => Promise.all(chaves.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (ev) => {
  if (ev.request.method !== "GET") return;
  const url = new URL(ev.request.url);
  if (url.origin !== self.location.origin) return;   // Firebase/CDN: o navegador resolve direto

  ev.respondWith((async () => {
    try {
      const resp = await fetch(ev.request);
      if (resp && resp.ok) {
        const copia = resp.clone();
        caches.open(CACHE).then((c) => c.put(ev.request, copia)).catch(() => {});
      }
      return resp;
    } catch (e) {
      const cache = await caches.open(CACHE);
      return (await cache.match(ev.request)) || (await cache.match("./index.html")) || Response.error();
    }
  })());
});
