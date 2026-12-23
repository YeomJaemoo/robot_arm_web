const scope = self.registration.scope;
const prefix = "robot-arm-" + scope + "-";
const key = prefix + "v5-hand-monitor";
const files = [
  "./",
  "index.html",
  "style.css",
  "manifest.webmanifest",
  ...[
    "controller",
    "app",
    "lessons",
    "simulator",
    "overlay",
    "serial",
    "vision",
  ].map((x) => "js/" + x + ".js"),
  "vendor/vision.mjs",
  "vendor/pdf.min.mjs",
  "vendor/pdf.worker.min.mjs",
  "vendor/marked.js",
  ...["internal", "nosimd_internal"].flatMap((x) =>
    ["js", "wasm"].map((e) => "vendor/wasm/vision_wasm_" + x + "." + e),
  ),
  "models/hand.task",
  "models/pose.task",
  "lessons/robot_arm_lesson.md",
  "lessons/robot_arm_lesson.pdf",
  "lessons/robot_arm_screen.png",
];
const urls = files.map((x) => new URL(x, scope).href);
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(key)
      .then((c) =>
        c.addAll(urls.map((x) => new Request(x, { cache: "reload" }))),
      ),
  );
self.onactivate = (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith(prefix) && k !== key) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
self.onfetch = (e) => {
  const url = new URL(e.request.url);
  url.search = "";
  if (e.request.method !== "GET" || !urls.includes(url.href)) return;
  e.respondWith(
    (async () => {
      const c = await caches.open(key);
      const hit = await c.match(url.href);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) await c.put(url.href, res.clone());
      return res;
    })(),
  );
};
self.onmessage = (e) =>
  e.waitUntil(
    (async () => {
      const c = await caches.open(key);
      try {
        const missing = [];
        for (const u of urls) if (!(await c.match(u))) missing.push(u);
        if (missing.length) await c.addAll(missing);
        e.ports[0].postMessage(true);
      } catch {
        e.ports[0].postMessage(false);
      }
    })(),
  );
