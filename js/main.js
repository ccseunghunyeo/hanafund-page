/* =========================================================
   UCM Vision Trip: interactions
   GSAP + ScrollTrigger + SplitText + Lenis
   ========================================================= */
gsap.registerPlugin(ScrollTrigger, SplitText);

const isMobile = matchMedia("(width <= 767px)").matches;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- Motion settings (tweak here) ---------- */
// phones get slightly quicker ones: a section passes under the thumb faster than under a wheel
const REVEAL = { duration: isMobile ? 0.95 : 1.2, stagger: 0.035, ease: "power3.out" };       // headings
const TEXT   = { duration: isMobile ? 0.85 : 1.0, stagger: isMobile ? 0.06 : 0.08, ease: "power3.out", offset: 25, delay: isMobile ? 0.12 : 0.3 }; // paragraphs
const MEDIA  = { duration: isMobile ? 0.95 : 1.2, ease: "power3.out" };                         // images

/* ---------- Smooth scroll ---------- */
// Computers: Lenis smooths the mouse wheel / trackpad.
// Phones and tablets: no Lenis at all. Even with its touch smoothing off, Lenis puts non-passive
// touch listeners on the window, and iPhone Safari then waits for the page's script before moving
// the page on every finger movement (felt as lag). There, a stand-in with the same few methods
// uses the browser's own scrolling.
const touchDevice = matchMedia("(hover: none) and (pointer: coarse)").matches;
const lenis = touchDevice ? nativeScroll() : new Lenis({
  lerp: 0.12,              // still smooth, but follows the wheel closely (no drift when reversing)
  wheelMultiplier: 1,
  smoothWheel: true,
  allowNestedScroll: true, // the order form and other inner scroll areas scroll on their own
  anchors: true,
});

// the parts of Lenis this page uses, on native scrolling
function nativeScroll() {
  const root = document.documentElement;
  // in-page links (#shop, #prayer…) glide there, as Lenis' anchors option does on computers
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || a.getAttribute("href").length < 2) return;
    const el = document.querySelector(a.getAttribute("href"));
    if (!el) return;
    e.preventDefault();
    scrollTo({ top: el.getBoundingClientRect().top + scrollY, behavior: "smooth" });
  });
  return {
    on() {},                                     // ScrollTrigger listens to native scroll itself
    raf() {},
    scrollTo(target, { immediate = false } = {}) {
      const el = typeof target === "string" ? document.querySelector(target) : target;
      if (!el) return;
      const top = el.getBoundingClientRect().top + scrollY;
      scrollTo({ top, behavior: immediate ? "instant" : "smooth" });
    },
    stop() { root.classList.add("scroll-locked"); },     // menu / order form open
    start() { root.classList.remove("scroll-locked"); },
  };
}
// phones: the browser bar sliding in/out resizes the window; don't recalculate every scroll
// animation for that (it causes a jump mid-swipe). Real resizes and rotations still do.
ScrollTrigger.config({ ignoreMobileResize: true });
lenis.on("scroll", ScrollTrigger.update);
gsap.ticker.add((t) => lenis.raf(t * 1000));
gsap.ticker.lagSmoothing(0);

/* ---------- Char roll on buttons ---------- */
document.querySelectorAll("[data-text-roll]").forEach((el) => {
  const words = el.textContent.trim().split(" ");
  el.setAttribute("aria-label", el.textContent.trim());
  el.innerHTML = words
    .map((w) => {
      const chars = [...w].map((c, i) => `<span class="text-roll__char" style="--i:${i}" data-char="${c}">${c}</span>`).join("");
      return `<span class="text-roll__word" aria-hidden="true">${chars}</span>`;
    })
    .join(" ");
});

/* ---------- Helpers ---------- */
// Splits el into lines, each inside a mask (gsap adds the wrapper). Nothing waits for the web
// fonts: with autoSplit the lines are made again by themselves when a font arrives or the width
// changes, and onSplit(split) runs each time, so set the lines' starting state in there.
const splitLines = (el, onSplit) =>
  new SplitText(el, { type: "lines", mask: "lines", linesClass: "line", maskClass: "line-mask", autoSplit: true, onSplit });

// Re-measure the scroll animations. On touch screens this waits until the page has stopped
// moving: measuring in the middle of a swipe cuts the swipe's momentum short.
let refreshTimer = 0;
function refreshScroll(delay = 0) {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => ScrollTrigger.refresh(touchDevice), delay);
}

/* ---------- Scroll reveals ---------- */
// Plays `show` whenever el comes into view, from below or from above, and puts it back with
// `hide` once it is completely off screen, so it plays again whichever way you scroll.
// The reset waits until el is a quarter screen past the edge: on iPhone the browser bar slides
// away while scrolling, so the visible screen is taller than the one ScrollTrigger measured, and
// a reset right at the edge made headings vanish while still on screen.
function revealBothWays(el, show, hide) {
  let shown = false;
  const on = () => { if (!shown) { shown = true; show(); } };
  const off = () => { if (shown) { shown = false; hide(); } };
  ScrollTrigger.create({ trigger: el, start: "top 92%", end: "bottom 8%", onEnter: on, onEnterBack: on });
  ScrollTrigger.create({ trigger: el, start: "top 125%", end: "bottom -25%", onLeave: off, onLeaveBack: off });
}

function initReveals() {
  // each reveal keeps its own tweens, so hiding can stop them outright (a staggered tween's
  // inner tweens aren't reached by gsap.killTweensOf, and would finish the reveal off screen)
  const stop = (tws) => { tws.forEach((t) => t.kill()); tws.length = 0; };

  // Lines of text: `from` puts fresh lines at their start, `to` plays them in
  const lines = (selector, from, to) => document.querySelectorAll(selector).forEach((el) => {
    const tws = [];
    let shown = false;
    // also runs when the lines are re-made (a font arrived): shown text simply stays in place
    const split = splitLines(el, (self) => { stop(tws); if (!shown) from(self.lines); });
    revealBothWays(el,
      () => { shown = true; tws.push(to(split.lines)); },
      () => { shown = false; stop(tws); from(split.lines); });
  });

  // Headings: lines slide up from a mask
  lines("[data-reveal]",
    (ls) => gsap.set(ls, { yPercent: 100 }),
    (ls) => gsap.to(ls, { yPercent: 0, ...REVEAL }));

  // Paragraphs: each line starts further down, so lines fan in
  lines("[data-reveal-text]",
    (ls) => ls.forEach((l, i) => gsap.set(l, { yPercent: 100 + i * TEXT.offset })),
    (ls) => gsap.to(ls, { yPercent: 0, duration: TEXT.duration, stagger: TEXT.stagger, ease: TEXT.ease, delay: TEXT.delay }));

  // Media: drops in rotated and scaled from the top edge
  document.querySelectorAll("[data-reveal-media]").forEach((el) => {
    const tws = [];
    const hide = () => { stop(tws); gsap.set(el, { autoAlpha: 0, yPercent: 0, scale: 1, rotation: 0 }); };
    hide();
    revealBothWays(el, () => tws.push(
      gsap.fromTo(el, { yPercent: 20, scale: 0.6, rotation: 9, transformOrigin: "top center" }, { yPercent: 0, scale: 1, rotation: 0, ...MEDIA }),
      gsap.to(el, { autoAlpha: 1, ...MEDIA }),
    ), hide);
  });
  // Small frames and tiles (the shop's 사전예약 물품 안내, the food tiles) fade in with a plain CSS
  // transition (.is--in in style.css), started here once as each one comes a little way into
  // view. Nothing is moved from script and nothing is tied to the scroll position:
  //  - moved from script (GSAP), a frame is drawn by the page's main thread, which on iPhone runs
  //    apart from the finger's scrolling, so the motion stuttered against the moving page;
  //  - tied to the scroll (CSS view timelines), only Safari 26.4 and later runs it off the main
  //    thread; before that it trails the finger, and on iOS 18 it falls back to a script scrub.
  // A CSS transition of opacity and transform is run by the compositor on every iPhone.
  // An item is put back once it is a quarter screen past either edge, so it plays again
  // whichever way you come to it; that reset is instant and off screen.
  if ("IntersectionObserver" in window) {
    const show = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) e.target.classList.add("is--in");
    }), { rootMargin: "-6% 0px -6% 0px" });
    const reset = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) e.target.classList.remove("is--in");
    }), { rootMargin: "25% 0px 25% 0px" });
    document.querySelectorAll("[data-reveal-items]").forEach((group) => {
      group.classList.add("is--armed");
      [...group.children].forEach((it) => { show.observe(it); reset.observe(it); });
    });
  }
  // everything is split and set to its start position: the headings may show now
  document.documentElement.classList.remove("reveal-pending");
}

/* ---------- Hero intro ---------- */
function heroIntro() {
  document.body.classList.add("is--ready"); // nav fades in
}

/* ---------- Egypt topographic map ---------- */
// Cities on the map. Those with `stop: true` are the trip's stops: scrolling
// zooms to each of them in this order and shows its card.
// The others are labels only.
const CITIES = [
  { name: "카이로",       lon: 31.24, lat: 30.04, stop: true },
  { name: "알렉산드리아", lon: 29.92, lat: 31.20, stop: true },
  { name: "바하리야 사막", lon: 28.87, lat: 28.35, stop: true },   // Bahariya, in the Western Desert
  { name: "시내산",      lon: 33.97, lat: 28.54 },
  { name: "룩소르",       lon: 32.64, lat: 25.69 },
  { name: "아스완",       lon: 32.90, lat: 24.09 },
];
const STOPS = CITIES.filter((c) => c.stop);

// Map colours
const MAP_COLORS = {
  line: "rgba(255,255,255,.16)",       // contour lines inside Egypt
  lineIndex: "rgba(255,255,255,.38)",  // every 500 m
  lineOut: "rgba(255,255,255,.06)",    // contour lines in neighbouring countries
  lineOutIndex: "rgba(255,255,255,.13)",
  border: "rgba(255,255,255,.35)",
  shore: "rgba(102,230,255,.6)",        // coastlines, rivers, canal: one colour for all water lines
  sea: "rgba(102,230,255,.09)",         // fill of seas and lakes
};

// Rough outline of Egypt (lon, lat): used for the border line and to brighten
// the contours inside the country
const EGYPT = [
  [25.0, 31.62], [26.5, 31.5], [27.25, 31.38], [28.4, 31.05], [29.05, 30.85], [29.9, 31.25], [30.4, 31.47],
  [31.0, 31.58], [31.8, 31.53], [32.3, 31.28], [33.1, 31.08], [33.8, 31.17], [34.22, 31.32],
  [34.9, 29.5], [34.65, 28.9], [34.42, 28.15], [34.3, 27.82], [33.85, 28.1], [33.2, 28.9],
  [32.57, 29.95], [32.33, 29.6], [32.65, 28.95], [33.25, 28.05], [33.82, 27.1], [34.28, 26.1],
  [34.9, 25.05], [35.5, 24.1], [35.62, 23.15], [36.88, 22.0], [31.4, 22.0], [25.0, 22.0],
  [25.0, 29.25], [24.7, 30.15], [24.95, 31.0],
];
// Water drawn on top of the terrain (lon, lat)
const DELTA_BRANCHES = [
  [[31.24, 30.06], [31.1, 30.3], [30.95, 30.55], [30.8, 30.85], [30.55, 31.2], [30.42, 31.42], [30.32, 31.6]],  // Rosetta
  [[31.24, 30.06], [31.22, 30.45], [31.25, 30.8], [31.5, 31.1], [31.82, 31.5], [31.9, 31.68]],                   // Damietta
];
// Land borders only (the coastline comes from the terrain data)
const BORDERS = [
  [[25.0, 31.62], [24.95, 31.0], [24.7, 30.15], [25.0, 29.25], [25.0, 22.0], [36.88, 22.0]],  // Libya, Sudan
  [[34.22, 31.32], [34.9, 29.5]],                                                          // Gaza, Israel
];
const SUEZ_CANAL = [[32.31, 31.45], [32.31, 31.2], [32.32, 30.85], [32.3, 30.6], [32.35, 30.4], [32.45, 30.3], [32.55, 30.0], [32.56, 29.9], [32.57, 29.75]];
const SEAS = [
  { name: "지중해", lon: 28.0, lat: 32.5 },
  { name: "홍해", lon: 35.9, lat: 25.3 },
  { name: "나일강", lon: 31.55, lat: 27.0 },
  { name: "나세르 호", lon: 31.25, lat: 23.0 },
];

function initMap() {
  const root = document.getElementById("egypt-map");
  const canvas = root.querySelector(".map__canvas");
  const ctx = canvas.getContext("2d");
  const layer = root.querySelector(".map__markers");
  const banner = document.querySelector(".map__banner");
  const nameEl = banner.querySelector(".map__name-text");
  const indexEl = banner.querySelector(".map__index");
  const metaEl = banner.querySelector(".map__meta");
  // card text for stop i; text is only replaced when it differs (a change means a fresh layout)
  const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  function fillCard(i) {
    const c = STOPS[i], n = String(i + 1).padStart(2, "0");
    setText(nameEl, c.name);
    setText(indexEl, n);
    setText(metaEl, `방문지 ${n} / ${String(STOPS.length).padStart(2, "0")} · 북위 ${c.lat.toFixed(2)}° 동경 ${c.lon.toFixed(2)}°`);
  }
  // lay out every stop's card once while the page loads (the card is still invisible), so the first
  // time the trip reaches a city its Korean text is ready and the scroll doesn't stall on it
  STOPS.forEach((_, i) => { fillCard(i); void banner.offsetHeight; });
  fillCard(0);
  gsap.set(banner.querySelectorAll(".map__name, .map__meta"), { yPercent: 0, opacity: 1 });

  const ZOOM = 2.6;          // how close the camera gets to a city
  const cam = { x: 0, y: 0, z: 1 };
  let W = 0, H = 0, active = -2;

  /* --- elevation grid --- */
  const D = window.EGYPT_DEM;
  const GW = D.w, GH = D.h;
  const raw = new Int16Array(Uint8Array.from(atob(D.data), (c) => c.charCodeAt(0)).buffer);
  const lonAt = (i) => D.lon0 + i * D.step;
  const latAt = (j) => D.lat1 - j * D.step;
  const inQattara = (lon, lat) => lon > 25.4 && lon < 29.9 && lat > 28.5 && lat < 30.7; // below sea level, but land
  const inPoly = (x, y, pts) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };

  const sea = new Float32Array(GW * GH);
  const inEgypt = new Uint8Array(GW * GH);
  // Egypt mask: draw the border polygon once onto a grid-sized canvas (much faster than
  // testing every cell); pixel (i, j) is centred on grid point (i, j)
  try {
    const mc = document.createElement("canvas");
    mc.width = GW; mc.height = GH;
    const mx = mc.getContext("2d", { willReadFrequently: true });
    mx.beginPath();
    EGYPT.forEach(([lo, la], n) => {
      const x = (lo - D.lon0) / D.step + 0.5, y = (D.lat1 - la) / D.step + 0.5;
      n ? mx.lineTo(x, y) : mx.moveTo(x, y);
    });
    mx.closePath();
    mx.fill();
    const md = mx.getImageData(0, 0, GW, GH).data;
    for (let k = 0; k < GW * GH; k++) inEgypt[k] = md[k * 4 + 3] > 127 ? 1 : 0;
  } catch {
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) inEgypt[j * GW + i] = inPoly(lonAt(i), latAt(j), EGYPT) ? 1 : 0;
  }
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const k = j * GW + i;
    sea[k] = raw[k] <= 0 && !inQattara(lonAt(i), latAt(j)) ? 1 : 0;
  }
  // smoothed copy for contours (flat desert is noisy at this scale)
  const blur = (src, passes) => {
    let a = Float32Array.from(src), b = new Float32Array(a.length);
    for (let p = 0; p < passes; p++) {
      for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
        let s = 0, n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
          s += a[jj * GW + ii]; n++;
        }
        b[j * GW + i] = s / n;
      }
      [a, b] = [b, a];
    }
    return a;
  };
  const land = Float32Array.from(raw, (e, k) => (sea[k] ? -60 : e)); // flatten sea floor
  const smooth = blur(land, 2);
  const seaSmooth = blur(sea, 2);

  /* --- the Nile and Lake Nasser, traced along the lowest ground of the valley --- */
  // rough course of the river (lon, lat); the trace looks for the valley floor near it
  const NILE_GUIDE = [
    [30.6, 20.0], [31.0, 21.0], [31.35, 22.0], [31.9, 22.6], [32.4, 23.2], [32.85, 23.8], [32.89, 24.09],
    [32.95, 24.5], [32.88, 24.98], [32.56, 25.3], [32.64, 25.7], [32.72, 26.16], [32.25, 26.05],
    [31.7, 26.56], [31.18, 27.18], [30.75, 28.1], [31.1, 29.07], [31.24, 30.06],
  ];
  const guideLon = (lat) => {
    for (let i = 0; i < NILE_GUIDE.length - 1; i++) {
      const [a0, b0] = NILE_GUIDE[i], [a1, b1] = NILE_GUIDE[i + 1];
      if (lat >= Math.min(b0, b1) && lat <= Math.max(b0, b1)) return a0 + ((lat - b0) / (b1 - b0 || 1)) * (a1 - a0);
    }
    return null;
  };
  function traceNile() {
    const pts = [];
    for (let j = GH - 1; j >= 0; j--) {
      const lat = latAt(j);
      if (lat > 30.06) break;                           // Cairo: the delta branches take over
      const g = guideLon(lat);
      if (g === null) continue;
      const ci = Math.round((g - D.lon0) / D.step);
      let best = ci, bestE = Infinity;
      for (let di = -3; di <= 3; di++) {
        const i = ci + di;
        if (i < 0 || i >= GW) continue;
        const e = raw[j * GW + i] + Math.abs(di) * 8;   // stay near the guide unless the valley is clearly elsewhere
        if (e < bestE) { bestE = e; best = i; }
      }
      pts.push([lonAt(best), lat]);
    }
    // wide moving average, then keep every 4th point: the curve is rebuilt smooth later
    const avg = pts.map((p, i) => {
      let s = 0, n = 0;
      for (let d = -6; d <= 6; d++) { const q = pts[i + d]; if (q) { s += q[0]; n++; } }
      return [s / n, p[1]];
    });
    const out = avg.filter((_, i) => i % 4 === 0);
    out.push(avg[avg.length - 1]);                       // always end exactly at Cairo
    return out;
  }
  const nile = traceNile();                              // south (Sudan) -> north (Cairo)
  const LAKE = { south: 21.0, north: 23.97 };            // Lake Nasser / Nubia, up to the High Dam

  /* --- smoothing helpers --- */
  // Chaikin corner cutting: turns a jagged polyline into a soft curve
  function chaikin(pts, closed, rounds = 2) {
    for (let r = 0; r < rounds; r++) {
      const out = [];
      const n = pts.length;
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % n];
        out.push([x0 * 0.75 + x1 * 0.25, y0 * 0.75 + y1 * 0.25], [x0 * 0.25 + x1 * 0.75, y0 * 0.25 + y1 * 0.75]);
      }
      pts = closed ? out : [pts[0], ...out, pts[n - 1]];
    }
    return pts;
  }
  // marching squares at one level, with segments joined into closed rings (grid units)
  function rings(field, level) {
    // pad with "below level" so every region closes on itself
    const PW = GW + 2, PH = GH + 2, f = new Float32Array(PW * PH).fill(level - 1);
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) f[(j + 1) * PW + i + 1] = field[j * GW + i];
    const segs = [];
    for (let j = 0; j < PH - 1; j++) for (let i = 0; i < PW - 1; i++) {
      const k = j * PW + i;
      const a = f[k], b = f[k + 1], c = f[k + PW + 1], d = f[k + PW];
      const idx = (a > level) | ((b > level) << 1) | ((c > level) << 2) | ((d > level) << 3);
      if (idx === 0 || idx === 15) continue;
      const t = (p, q) => (level - p) / (q - p);
      const gx = i - 1, gy = j - 1;
      const top = [gx + t(a, b), gy], right = [gx + 1, gy + t(b, c)];
      const bottom = [gx + t(d, c), gy + 1], left = [gx, gy + t(a, d)];
      const table = {
        1: [[left, top]], 2: [[top, right]], 3: [[left, right]], 4: [[right, bottom]],
        5: [[left, top], [right, bottom]], 6: [[top, bottom]], 7: [[left, bottom]], 8: [[bottom, left]],
        9: [[bottom, top]], 10: [[top, right], [bottom, left]], 11: [[bottom, right]], 12: [[right, left]],
        13: [[right, top]], 14: [[top, left]],
      }[idx];
      segs.push(...table);
    }
    const key = ([x, y]) => x.toFixed(4) + "," + y.toFixed(4);
    const byStart = new Map();
    segs.forEach((sg, n) => { const kk = key(sg[0]); (byStart.get(kk) || byStart.set(kk, []).get(kk)).push(n); });
    const used = new Uint8Array(segs.length), out = [];
    for (let n = 0; n < segs.length; n++) {
      if (used[n]) continue;
      const ring = [segs[n][0]];
      let cur = n;
      while (cur !== undefined && !used[cur]) {
        used[cur] = 1;
        const end = segs[cur][1];
        ring.push(end);
        cur = (byStart.get(key(end)) || []).find((m) => !used[m]);
      }
      if (ring.length > 3) out.push(ring);
    }
    return out;
  }
  const ringArea = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const [x0, y0] = r[i], [x1, y1] = r[(i + 1) % r.length]; a += x0 * y1 - x1 * y0; } return Math.abs(a / 2); };
  // water outlines, in grid units: drop specks smaller than ~6 cells (noise in the low delta)
  const waterRings = rings(seaSmooth, 0.5).filter((r) => ringArea(r) > 6).map((r) => chaikin(r, true, 2));

  /* --- projection: lon/lat -> overview pixels --- */
  let proj, gridToPx;
  function makeProjection() {
    // frame Egypt in the overview; the terrain data reaches further, filling the edges
    const VIEW = { lon0: 23.6, lon1: 37.6, lat0: 21.3, lat1: 33.0 };
    const k = Math.cos((27 * Math.PI) / 180);
    const spanX = (VIEW.lon1 - VIEW.lon0) * k, spanY = VIEW.lat1 - VIEW.lat0;
    const scale = Math.min(W / spanX, H / spanY) * (isMobile ? 1.15 : 1.0);
    const vx = (W - spanX * scale) / 2;
    let vy = (H - spanY * scale) / 2;
    // phones held upright: the screen is taller than the terrain data, which left an empty black
    // band above the map (and a hard line where the data ends). There the map sits at the top of
    // its frame instead of the middle, its northern edge just out of view, so it follows the hero
    // directly and the space below it is the city card's.
    const north = (D.lat1 - VIEW.lat1) * scale;       // terrain reaching above the framed area
    if (isMobile && vy - north > 0) vy = north - 0.1 * scale;
    proj = (lon, lat) => [vx + (lon - VIEW.lon0) * k * scale, vy + (VIEW.lat1 - lat) * scale];
    const [ox, oy] = proj(D.lon0, D.lat1);
    gridToPx = { ox, oy, cw: D.step * k * scale, ch: D.step * scale };
  }

  /* --- marching squares -> Path2D per style --- */
  let paths = null;
  function buildPaths() {
    const { ox, oy, cw, ch } = gridToPx;
    const P = { line: new Path2D(), lineIndex: new Path2D(), lineOut: new Path2D(), lineOutIndex: new Path2D(), coast: new Path2D() };
    const X = (i) => ox + i * cw, Y = (j) => oy + j * ch;

    const contour = (field, level, pick) => {
      for (let j = 0; j < GH - 1; j++) for (let i = 0; i < GW - 1; i++) {
        const k = j * GW + i;
        const a = field[k], b = field[k + 1], c = field[k + GW + 1], d = field[k + GW];
        const idx = (a > level) | ((b > level) << 1) | ((c > level) << 2) | ((d > level) << 3);
        if (idx === 0 || idx === 15) continue;
        const t = (p, q) => (level - p) / (q - p);
        const top = [X(i + t(a, b)), Y(j)], right = [X(i + 1), Y(j + t(b, c))];
        const bottom = [X(i + t(d, c)), Y(j + 1)], left = [X(i), Y(j + t(a, d))];
        const segs = {
          1: [[left, top]], 2: [[top, right]], 3: [[left, right]], 4: [[right, bottom]],
          5: [[left, top], [right, bottom]], 6: [[top, bottom]], 7: [[left, bottom]], 8: [[bottom, left]],
          9: [[bottom, top]], 10: [[top, right], [bottom, left]], 11: [[bottom, right]], 12: [[right, left]],
          13: [[right, top]], 14: [[top, left]],
        }[idx];
        const path = pick(k);
        for (const [p, q] of segs) { path.moveTo(p[0], p[1]); path.lineTo(q[0], q[1]); }
      }
    };

    // every 100 m, every 500 m brighter; two dashed lines inside the Qattara Depression
    for (const lv of [-100, -50]) contour(smooth, lv, (k) => (inEgypt[k] ? P.line : P.lineOut));
    for (let lv = 100; lv <= 2600; lv += 100) {
      const idx = lv % 500 === 0;
      contour(smooth, lv, (k) => (inEgypt[k] ? (idx ? P.lineIndex : P.line) : (idx ? P.lineOutIndex : P.lineOut)));
    }
    // seas and lakes: one filled shape (holes = islands), same outline stroked
    for (const r of waterRings) {
      r.forEach(([gx, gy], n) => (n ? P.coast.lineTo(X(gx), Y(gy)) : P.coast.moveTo(X(gx), Y(gy))));
      P.coast.closePath();
    }

    const toPx = (pts) => pts.map(([lo, la]) => proj(lo, la));
    const line = (pts, smoothRounds = 0) => {
      const q = smoothRounds ? chaikin(toPx(pts), false, smoothRounds) : toPx(pts);
      const p = new Path2D();
      q.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
      return p;
    };
    // the river: one smooth curve; the part inside Lake Nasser is covered by the lake shape
    const riverPx = chaikin(toPx(nile), false, 4);
    const latOf = (y) => D.lat1 - ((y - oy) / ch) * D.step; // pixel y back to latitude
    P.nile = new Path2D();
    let pen = false;
    for (const [x, y] of riverPx) {
      const la = latOf(y), inLake = la > LAKE.south + 0.05 && la < LAKE.north - 0.05;
      if (inLake) { pen = false; continue; }
      pen ? P.nile.lineTo(x, y) : P.nile.moveTo(x, y);
      pen = true;
    }

    // Lake Nasser: a filled shape around the river, widest in the middle, tapering at both ends
    const lakeLine = riverPx.filter(([, y]) => { const la = latOf(y); return la >= LAKE.south && la <= LAKE.north; });
    const maxHalf = 0.11 * ch / D.step;                   // ~0.11° half-width at the widest
    const left = [], right = [];
    lakeLine.forEach(([x, y], i) => {
      const a = lakeLine[Math.max(0, i - 1)], b = lakeLine[Math.min(lakeLine.length - 1, i + 1)];
      let nx = -(b[1] - a[1]), ny = b[0] - a[0];
      const len = Math.hypot(nx, ny) || 1; nx /= len; ny /= len;
      const t = i / (lakeLine.length - 1);
      const hw = maxHalf * Math.sin(Math.PI * t) ** 0.7 + 0.4;
      left.push([x + nx * hw, y + ny * hw]);
      right.push([x - nx * hw, y - ny * hw]);
    });
    const lakeRing = chaikin([...left, ...right.reverse()], true, 2);
    P.lake = new Path2D();
    lakeRing.forEach(([x, y], i) => (i ? P.lake.lineTo(x, y) : P.lake.moveTo(x, y)));
    P.lake.closePath();

    // delta branches start exactly where the river ends
    const cairo = nile[nile.length - 1];
    P.branches = DELTA_BRANCHES.map((b) => line([cairo, ...b.slice(1)], 3));
    P.canal = line(SUEZ_CANAL, 2);

    // everything except the seas: rivers are clipped to this so they stop at the shore
    P.land = new Path2D();
    P.land.rect(ox - 50, oy - 50, GW * cw + 100, GH * ch + 100);
    P.land.addPath(P.coast);
    P.borders = BORDERS.map(line);
    paths = P;
  }

  function render() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const tx = W / 2 - cam.x * cam.z, ty = H / 2 - cam.y * cam.z, z = cam.z;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * tx, dpr * ty);

    ctx.fillStyle = MAP_COLORS.sea;
    ctx.fill(paths.coast, "evenodd");

    const px = 1 / z;  // one screen pixel, in map units
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    const stroke = (p, color, w) => { ctx.strokeStyle = color; ctx.lineWidth = w * px; ctx.stroke(p); };
    stroke(paths.lineOut, MAP_COLORS.lineOut, 1);
    stroke(paths.lineOutIndex, MAP_COLORS.lineOutIndex, 1);
    stroke(paths.line, MAP_COLORS.line, 1);
    stroke(paths.lineIndex, MAP_COLORS.lineIndex, 1.2);
    stroke(paths.coast, MAP_COLORS.shore, 1.2);

    ctx.setLineDash([4 * px, 4 * px]);
    paths.borders.forEach((b) => stroke(b, MAP_COLORS.border, 1));
    ctx.setLineDash([]);

    // Lake Nasser: same fill and outline as the seas
    ctx.fillStyle = MAP_COLORS.sea;
    ctx.fill(paths.lake);
    stroke(paths.lake, MAP_COLORS.shore, 1.2);

    // river, delta and canal in the shoreline colour, cut off cleanly at the coast
    ctx.save();
    ctx.clip(paths.land, "evenodd");
    stroke(paths.nile, MAP_COLORS.shore, 1.6);
    paths.branches.forEach((b) => stroke(b, MAP_COLORS.shore, 1.4));
    stroke(paths.canal, MAP_COLORS.shore, 1.2);
    ctx.restore();
  }

  /* --- markers & labels (HTML on top of the canvas) --- */
  const markers = CITIES.map((c) => {
    const b = document.createElement(c.stop ? "button" : "span");
    b.className = c.stop ? "marker" : "marker marker--plain";
    b.innerHTML = `<span class="marker__dot"></span><span class="marker__label"></span>`;
    b.querySelector(".marker__label").textContent = c.name;
    if (c.stop) {
      b.type = "button";
      b.setAttribute("aria-label", c.name);
      b.addEventListener("click", () => focus(STOPS.indexOf(c), true));
    }
    layer.appendChild(b);
    return b;
  });
  const seaEls = SEAS.map((s) => {
    const d = document.createElement("span");
    d.className = "sea-label";
    d.textContent = s.name;
    layer.appendChild(d);
    return d;
  });

  function setup() {
    const r = root.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (paths && Math.round(r.width) === Math.round(W) && Math.round(r.height) === Math.round(H)) return; // nothing changed
    W = r.width; H = r.height;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    makeProjection();
    buildPaths();
    if (active < 0) { cam.x = W / 2; cam.y = H / 2; cam.z = 1; }
    else { [cam.x, cam.y] = target(active); cam.z = ZOOM; }
    apply();
  }

  // where the camera should look for a city; leave room for the info card
  function target(i) {
    const [x, y] = proj(STOPS[i].lon, STOPS[i].lat);
    return isMobile ? [x, y + (H * 0.12) / ZOOM] : [x + (W * 0.12) / ZOOM, y];
  }

  function apply() {
    if (!paths) return;
    render();
    const tx = W / 2 - cam.x * cam.z, ty = H / 2 - cam.y * cam.z;
    // moved with a transform (left/top would re-lay out the page on every frame of a zoom)
    const place = (el, lon, lat) => {
      const [x, y] = proj(lon, lat);
      el.style.transform = `translate3d(${tx + x * cam.z}px,${ty + y * cam.z}px,0)`;
    };
    CITIES.forEach((c, i) => place(markers[i], c.lon, c.lat));
    SEAS.forEach((s, i) => place(seaEls[i], s.lon, s.lat));
  }

  function focus(i, fromClick = false) {
    if (i === active) return;
    const first = active < 0;
    active = i;
    markers.forEach((m, k) => m.classList.toggle("is--active", i >= 0 && CITIES[k] === STOPS[i]));

    let to;
    if (i < 0) to = { x: W / 2, y: H / 2, z: 1 };
    else { const [x, y] = target(i); to = { x, y, z: ZOOM }; }
    gsap.to(cam, { ...to, duration: fromClick ? 1 : 0.9, ease: "power3.inOut", overwrite: true, onUpdate: apply });

    if (i < 0) {
      gsap.to(banner, { opacity: 0, y: 16, duration: 0.4, ease: "power2.out", overwrite: true });
      return;
    }
    const fill = () => fillCard(i);
    const parts = banner.querySelectorAll(".map__name, .map__meta");
    if (first) {
      fill();
      gsap.to(banner, { opacity: 1, y: 0, duration: 0.6, ease: "power3.out", overwrite: true });
      gsap.fromTo(parts, { yPercent: 100, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.7, ease: "power3.out", stagger: 0.05 });
    } else {
      gsap.to(banner, { opacity: 1, y: 0, duration: 0.3, overwrite: true });
      gsap.to(parts, {
        yPercent: -60, opacity: 0, duration: 0.25, ease: "power2.in", stagger: 0.03, overwrite: true,
        onComplete: () => {
          fill();
          gsap.fromTo(parts, { yPercent: 60, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.6, ease: "power3.out", stagger: 0.05 });
        },
      });
    }
  }

  // rebuilding the contours is heavy: wait until resizing has settled
  let resizeTimer = 0;
  const ro = new ResizeObserver(() => { clearTimeout(resizeTimer); resizeTimer = setTimeout(setup, paths ? 150 : 0); });
  ro.observe(root);
  setup();
  // the contour shapes, for reuse elsewhere (the faint lines behind the about heading)
  return { focus, shapes: () => paths && { paths, W, H, proj } };
}

/* ---------- Prayer requests: accordion, one open at a time ---------- */
function initPrayer() {
  const items = [...document.querySelectorAll(".prayer__item")];
  if (!items.length) return;
  const set = (item, open) => {
    item.classList.toggle("is--open", open);
    item.querySelector(".prayer__q").setAttribute("aria-expanded", String(open));
    item.querySelector(".prayer__panel").setAttribute("aria-hidden", String(!open));
  };
  items.forEach((item) => {
    set(item, item.classList.contains("is--open"));
    item.querySelector(".prayer__q").addEventListener("click", () => {
      const open = !item.classList.contains("is--open");
      items.forEach((other) => set(other, other === item ? open : false));
    });
    // the page below moves when a panel opens or closes: re-measure once it settles
    item.querySelector(".prayer__panel").addEventListener("transitionend", (e) => {
      if (e.propertyName !== "grid-template-rows") return;
      refreshScroll(50);
    });
  });
}

const ABOUT_BG = "lines";

/* ---------- About: scattered squares that come together into one grid as you scroll in ---------- */
// The finished grid echoes the team poster: a faint checkerboard in its greys with a few cyan
// cells. Tied to the scroll (scrolling back up scatters them again); one cheap canvas redraw
// per scroll frame, and only while the section is entering.
function initAboutSquares() {
  const section = document.getElementById("about");
  if (!section) return;
  const canvas = document.createElement("canvas");
  canvas.className = "about__squares";
  canvas.setAttribute("aria-hidden", "true");
  section.prepend(canvas);
  const ctx = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const GREYS = ["91,86,84", "75,77,80", "120,118,116"];   // the poster's tile greys
  let cells = [], cw = 0, ch = 0, dpr = 1, progress = still ? 1 : 0;

  // deterministic pseudo-random numbers, so the layout is the same on every visit
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  function build() {
    cw = canvas.clientWidth; ch = canvas.clientHeight;
    if (!cw || !ch) return false;
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    seed = 7;
    const size = cw < 700 ? 22 : 34, gap = Math.round(size * 0.14), step = size + gap;
    const cols = Math.ceil(cw / step) + 1, rows = Math.ceil(ch / step) + 1;
    const ox = (cw - cols * step) / 2, cx = cw / 2, cy = ch * 0.32;
    cells = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const on = (i + j) % 2 === 0 ? rnd() < 0.72 : rnd() < 0.12;   // mostly a checkerboard
      if (!on) continue;
      const x = ox + i * step, y = j * step;
      // start scattered outwards from the middle, turned and smaller
      const dx = x - cx, dy = y - cy, len = Math.hypot(dx, dy) || 1;
      const far = 160 + rnd() * 520;
      cells.push({
        x, y, size,
        sx: x + (dx / len) * far + (rnd() - 0.5) * 220,
        sy: y + (dy / len) * far * 0.6 + (rnd() - 0.5) * 260,
        rot: (rnd() - 0.5) * Math.PI,
        delay: rnd() * 0.45,
        color: rnd() < 0.07 ? "102,230,255" : GREYS[Math.floor(rnd() * GREYS.length)],
        alpha: 0.07 + rnd() * 0.09,
      });
      if (cells[cells.length - 1].color === "102,230,255") cells[cells.length - 1].alpha = 0.32;
    }
    return true;
  }

  const ease = (t) => 1 - Math.pow(1 - t, 3);
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    for (const c of cells) {
      const t = ease(Math.min(1, Math.max(0, (progress - c.delay) / 0.55)));
      if (t <= 0.001) continue;
      const x = c.sx + (c.x - c.sx) * t, y = c.sy + (c.y - c.sy) * t;
      const s = c.size * (0.45 + 0.55 * t), r = c.rot * (1 - t);
      ctx.fillStyle = `rgba(${c.color},${(c.alpha * Math.min(1, t * 1.6)).toFixed(3)})`;
      if (r) {
        ctx.save();
        ctx.translate(x + c.size / 2, y + c.size / 2); ctx.rotate(r);
        ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.restore();
      } else ctx.fillRect(x + (c.size - s) / 2, y + (c.size - s) / 2, s, s);
    }
  }

  let lastW = 0, t = 0;
  new ResizeObserver(() => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (Math.round(canvas.clientWidth) === lastW) return;   // ignore height-only changes
      lastW = Math.round(canvas.clientWidth);
      if (build()) draw();
    }, lastW ? 200 : 0);
  }).observe(canvas);

  if (still) return;
  let raf = 0;
  ScrollTrigger.create({
    trigger: section, start: "top 95%", end: "top 20%",
    onUpdate: (self) => {
      progress = self.progress;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); });
    },
  });
}

/* ---------- About: faint contour lines of Egypt drifting behind the heading ---------- */
// Drawn once into a canvas (redrawn only when the width changes); the drift is a CSS animation
// of the whole canvas, so it costs nothing while scrolling.
function initAboutLines(map) {
  const section = document.getElementById("about");
  if (!section) return;
  const canvas = document.createElement("canvas");
  canvas.className = "about__lines";
  canvas.setAttribute("aria-hidden", "true");
  section.prepend(canvas);
  const ctx = canvas.getContext("2d");
  let lastW = 0;

  function draw() {
    const shapes = map.shapes();
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!shapes || !cw || !ch) return;
    if (Math.round(cw) === lastW) return;
    lastW = Math.round(cw);
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    const { paths, proj } = shapes;
    // zoom in on the mountains between the Red Sea and Sinai (densest contours), the same
    // stretch of land on every screen: about 6° of longitude across the canvas (4° on phones)
    const [fx, fy] = proj(33.4, 28.2), [ex] = proj(34.4, 28.2);
    const s = cw / ((cw < 700 ? 4 : 6) * (ex - fx));
    const tx = cw / 2 - fx * s, ty = ch * 0.3 - fy * s;
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * tx, dpr * ty);
    ctx.clearRect(-1e4, -1e4, 2e4, 2e4);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    const px = 1 / s;
    const stroke = (p, a, w) => { ctx.strokeStyle = `rgba(0,0,0,${a})`; ctx.lineWidth = w * px; ctx.stroke(p); };
    stroke(paths.lineOut, 0.07, 1);
    stroke(paths.line, 0.07, 1);
    stroke(paths.lineOutIndex, 0.12, 1);
    stroke(paths.lineIndex, 0.12, 1.2);
    stroke(paths.coast, 0.16, 1.2);
    stroke(paths.nile, 0.16, 1.4);
    paths.branches.forEach((b) => stroke(b, 0.16, 1.2));
    // fade: strongest behind the heading, gone before the poster (drawn in, so the
    // drifting layer needs no CSS mask, which phones re-render on every frame)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.14, "#000");
    g.addColorStop(0.38, "#000"); g.addColorStop(0.78, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = g; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-over";
    canvas.classList.add("is--drawn");
  }

  let t = 0;
  new ResizeObserver(() => { clearTimeout(t); t = setTimeout(draw, lastW ? 200 : 0); }).observe(canvas);
  // drift only while on screen
  new IntersectionObserver(([e]) => canvas.classList.toggle("is--paused", !e.isIntersecting)).observe(canvas);
  draw();
}

/* ---------- Hero ↔ dark section transition ---------- */
// how scroll-tied animations follow the page: straight on computers (Lenis already smooths the
// wheel), eased over 0.35s on touch screens so they glide instead of stepping a frame behind
const SCRUB = touchDevice ? 0.35 : true;
function heroScroll() {
  const hero = document.querySelector(".hero");
  const clients = document.querySelector(".clients");

  const overlay = document.createElement("div");
  overlay.className = "hero__overlay";
  hero.appendChild(overlay);

  // Phones (native touch scrolling): the browser runs these three itself, in step with the finger
  // (CSS scroll-driven animations, see .css-scroll in style.css). Done from script they trail the
  // page by a frame, which shows most when swiping back up. Elsewhere (and on older phones) GSAP.
  if (!matchMedia("(hover: hover)").matches && CSS.supports("animation-timeline: view()")) {
    document.documentElement.classList.add("css-scroll");
  } else {
    // Computers: scrub true = tied straight to the (already smoothed) wheel scroll.
    // Phones without CSS scroll timelines (iOS 18 and before, some in-app browsers): the same
    // moves, eased over SCRUB seconds. Tied straight to the finger they arrive a frame late and
    // stutter; eased, they glide after the page instead.
    // clamp: on phones the hero is shorter than the screen, so the black section is already in
    // view at the top of the page; these still begin with the first scroll, not part-way through
    const st = { trigger: clients, start: "clamp(top bottom)", end: "top top", scrub: SCRUB };
    // hero content sinks while the black section slides over it, and dims
    gsap.to(".hero__top", { yPercent: 80, ease: "none", scrollTrigger: st });
    // parallax in whole pixels only, so the dither dots stay even while scrolling
    gsap.to(".hero__bg", {
      y: () => hero.offsetHeight * 0.3, ease: "none", scrollTrigger: { ...st },
      modifiers: { y: (v) => Math.round(parseFloat(v)) + "px" },
    });
    gsap.to(overlay, { opacity: 1, ease: "none", scrollTrigger: { ...st } });
  }

  // ----- Dark section: title, then a scroll-driven trip across the map -----
  // Scroll lengths, in viewport heights:
  //   0 – 1     title rises in while the section slides over the hero
  //   1 – 1.7   title leaves, map brightens
  //   1.7 – …   one STEP per city, then a short hold
  const STEP = 0.7, INTRO = 1.7, HOLD = 0.4;
  const wrap = document.querySelector(".clients__content-wrap");
  const total = INTRO + STOPS.length * STEP + HOLD;
  // section height = wrap height (wrap overlaps the sticky title by 100vh)
  wrap.style.height = `calc(var(--vh) * ${total * 100})`;

  // The map is drawn once its terrain file is in (see demReady); everything else here starts now.
  let map = null, stop = -1;                         // stop: the city the scroll is at (-1 = overview)
  demReady.then(() => {
    if (!window.EGYPT_DEM) return;                   // the file failed to load: the title and cards still work
    const build = () => {
      map = initMap();
      map.focus(stop);
      // background behind the about heading: "squares" (scattered squares that assemble into a
      // grid as you scroll in) or "lines" (faint drifting contour lines of the same map)
      if (ABOUT_BG === "lines") initAboutLines(map);
    };
    // preparing the terrain takes a moment of the phone's attention: do it in a quiet gap
    window.requestIdleCallback ? requestIdleCallback(build, { timeout: 1200 }) : setTimeout(build, 60);
  });
  if (ABOUT_BG !== "lines") initAboutSquares();

  const title = document.querySelector(".clients__title");
  // phones: the title's lines move in CSS, run by the browser in step with the finger (see
  // .css-scroll .clients__title in style.css). Each line gets its number for its stagger.
  // Elsewhere a GSAP timeline tied to the scroll moves them; it is built again whenever the
  // lines are re-made (a font arrived, the width changed).
  const cssTitle = document.documentElement.classList.contains("css-scroll");
  const range = { trigger: clients, start: "top bottom", end: "bottom bottom", scrub: SCRUB };
  let titleTl = null;
  splitLines(title, (self) => {
    if (cssTitle) { self.lines.forEach((l, i) => l.style.setProperty("--i", i)); return; }
    if (titleTl) titleTl.kill();
    titleTl = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { ...range } })
      .fromTo(self.lines, { yPercent: 100 }, { yPercent: 0, duration: 0.8, stagger: 0.1 }, 0)
      .to(self.lines, { yPercent: -120, opacity: 0, duration: 0.5, stagger: 0.08 }, 1.1)
      .to({}, { duration: 0.01 }, total - 0.01);
    // fresh lines must not flash at their start: put them straight where the scroll is
    const st = titleTl.scrollTrigger;
    st.refresh();
    titleTl.progress(st.progress);
  });
  gsap.set("#egypt-map", { opacity: 0.35 });

  gsap.timeline({
    defaults: { ease: "none" },
    scrollTrigger: {
      ...range,
      onUpdate: (self) => {
        const vh = self.progress * total;            // scrolled, in viewport heights
        const s = vh - INTRO;
        stop = s < 0 ? -1 : Math.min(STOPS.length - 1, Math.floor(s / STEP));
        if (map) map.focus(stop);
      },
    },
  })
    .to("#egypt-map", { opacity: 1, duration: 0.6 }, 1.1)
    .to(".map__hint", { opacity: 0, duration: 0.3 }, INTRO + 0.2)
    .to({}, { duration: 0.01 }, total - 0.01);
}

/* ---------- Mouse tilt ---------- */
function initTilt() {
  if (!matchMedia("(hover: hover)").matches) return;
  document.querySelectorAll("[data-tilt]").forEach((el) => {
    gsap.set(el, { transformPerspective: 900 });
    const rx = gsap.quickTo(el, "rotationX", { duration: 0.8, ease: "power3.out" });
    const ry = gsap.quickTo(el, "rotationY", { duration: 0.8, ease: "power3.out" });
    const target = el.closest(".hero") || el;
    target.addEventListener("pointermove", (e) => {
      const r = target.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      rx(-y * 18);
      ry(x * 22);
    });
    target.addEventListener("pointerleave", () => { rx(0); ry(0); });
  });
}

/* ---------- Draggable infinite marquee ---------- */
function initMarquees() {
  document.querySelectorAll(".cases__marquee").forEach((root) => {
    const tracks = root.querySelector(".cases__tracks");
    const track = tracks.querySelector(".cases__track");
    // duplicate the track twice so it can loop seamlessly
    for (let i = 0; i < 2; i++) {
      const c = track.cloneNode(true);
      c.setAttribute("aria-hidden", "true");
      tracks.appendChild(c);
    }

    const reverse = root.classList.contains("is--reverse");
    const SPEED = 40; // px per second
    let w = track.offsetWidth;
    let cur = reverse ? -w : 0, target = cur;
    let hovering = false, dragging = false, moved = false;
    let sx = 0, sy = 0, startTarget = 0, last = null;
    new ResizeObserver(() => (w = track.offsetWidth)).observe(track);

    const tick = (time) => {
      const dt = Math.min(last === null ? 0 : time - last, 64);
      last = time;
      if (!hovering && !dragging) target += (SPEED / 1000) * (reverse ? 1 : -1) * dt;
      cur += (target - cur) * (1 - Math.pow(0.01, dt / 1000));
      if (reverse ? cur < -w : cur <= -w) { cur += w; target += w; if (dragging) startTarget += w; }
      if (reverse ? cur >= 0 : cur > 0) { cur -= w; target -= w; if (dragging) startTarget -= w; }
      tracks.style.transform = `translate3d(${cur}px,0,0)`;
      raf = requestAnimationFrame(tick);
    };
    let raf = null;
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { last = null; raf = requestAnimationFrame(tick); }
      else cancelAnimationFrame(raf);
    }).observe(root);

    tracks.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") hovering = true; });
    tracks.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && !dragging) hovering = false; });

    const move = (e) => {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (e.pointerType !== "mouse" && !moved && Math.abs(dy) > 5 && Math.abs(dy) > Math.abs(dx)) { target = startTarget; up(e); return; }
      if (Math.abs(dx) > 5) moved = true;
      target = startTarget + dx;
    };
    const up = (e) => {
      dragging = false;
      const r = tracks.getBoundingClientRect();
      if (!(e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom)) hovering = false;
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
    };
    tracks.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") e.preventDefault();
      dragging = true; moved = false;
      sx = e.clientX; sy = e.clientY; startTarget = target;
      addEventListener("pointermove", move);
      addEventListener("pointerup", up);
      addEventListener("pointercancel", up);
    });
    tracks.addEventListener("click", (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); } }, { capture: true });
  });
}

/* ---------- Fundraising shop ---------- */
// Filter tabs, in order (after "전체 상품"). A tab stays even with no products yet.
const SHOP_CATEGORIES = ["영양제", "음식"];

// Details of the individual products inside the sets, by name, in this order:
// 제품설명, 섭취방법, 용량, 주원료, 부원료. A set lists its products in "parts";
// each one with details here gets a collapsible section in the card.
const PRODUCT_INFO = {
  "메타 밸런스": [
    ["제품설명", "내 몸에 필요한 다양한 비타민과 미네랄, 하루 2정으로 시작하는 똑똑한 종합 영양 관리"],
    ["섭취방법", "1일 1회, 1회 2정을 물과 함께 섭취"],
    ["용량", "700 mg × 60정 × 2개입 (84 g)"],
    ["주원료", "비타민(A•B1•B2•B6•B12•C•D•E), 나이아신, 판토텐산, 비오틴, 엽산, 아연, 망간, 셀레늄, 크롬"],
    ["부원료", "낫토분말, 밀배아추출물, 마그네슘, L-히스티딘, L-트립토판 등"],
  ],
  "헤비톡클로로필": [
    ["제품설명", "초록의 영양을 한 포에 간편하게, 다양한 식물성 원료로 매일의 영양 밸런스를 채우세요"],
    ["섭취방법", "1일 1회, 1회 1포 충분한 물과 함께 섭취"],
    ["용량", "3 g × 30포 (90 g)"],
    ["주원료", "MCT올리고펙틴분말, 찹쌀현미, 밀싹, 보리새싹, 퉁퉁마디(함초), 클로렐라, 스피루리나, 뽕잎, 브로콜리, 감초 등"],
    // ["부원료", "…"],   (to add once known)
  ],
  "에이지이 365V2": [
    ["제품설명", "활기찬 일상의 기본은 에너지 대사, 매일 필요한 비타민 B1을 간편하게 챙기세요"],
    ["섭취방법", "1일 2회, 1회 2정을 물과 함께 섭취"],
    ["용량", "4 g × 30포 (120 g)"],
    ["주원료", "비타민B1"],
    ["부원료", "이노시톨, 대두배아추출물, 트립토판, 히스티딘 등"],
  ],
};

// Fundraising products, in display order.
//   category  groups products under a filter tab (tabs are made from these automatically)
//   images    one photo, or several for a set (shown side by side)
//   price     one line, or a list of lines for several options
//   badge     optional sticker on the photo's top left corner, e.g. "특가"
//   preorder  true puts a 사전예약 label on the photo's top right corner
//   date      when it is handed out, a label next to it, e.g. "12월 27일 배부"
//   details   optional spec list shown in the card: [["label", "text"], ...]
//   parts     for a set: the products in it, matching names in PRODUCT_INFO
//   fit       "cover" for a regular photo that should fill its frame (default: packaging shown whole on white)
const PRODUCTS = [
  {
    name: "아이에스업 소식",
    category: "영양제",
    preorder: true,
    date: "12월 27일 배부",
    desc: "낱개 또는 2개 세트로 구매할 수 있어요.",
    // order: 제품설명, 섭취방법, 용량, 주원료, 부원료
    details: [
      ["제품설명", "바쁜 일상, 식사를 거르지 마세요, 단백질 17g과 식이섬유 7g으로 간편하고 든든하게 채우는 한 끼"],
      ["섭취방법", "1일 1~3회, 1회 1포씩 물, 두유 또는 우유(200~250ml)에 혼합하여 섭취"],
      ["용량", "40 g × 15포 (600 g)"],
      ["주원료", "대두단백, 대두레시틴, 난소화성말토덱스트린, 도담 쌀분말, 혼합과일농축분말, 야채혼합농축분말, 젖산철, 비타민(A•C•E), 해조칼슘 등"],
      // ["부원료", "…"],   (to add once known)
    ],
    price: ["낱개 20,000원", "2개 세트 30,000원"],
    order: ["isup-1", "isup-2"],
    images: ["assets/products/isup-sosik.png"],
  },
  {
    name: "양파 장아찌",
    category: "음식",
    preorder: true,
    date: "1월 17일 배부",
    desc: "손맛",
    price: "6,000원",
    order: ["onion"],
    images: ["assets/products/onion-jangajji.jpg"],
    fit: "cover",
  },
  {
    name: "2종 세트",
    parts: ["헤비톡클로로필", "메타 밸런스"],
    badge: "특가",
    category: "영양제",
    preorder: true,
    date: "12월 27일 배부",
    desc: "헤비톡클로로필 + 메타 밸런스",
    price: "30,000원",
    order: ["set2"],
    images: ["assets/products/heavytox-chlorophyll.png", "assets/products/meta-balance.png"],
  },
  {
    name: "3종 세트",
    parts: ["메타 밸런스", "헤비톡클로로필", "에이지이 365V2"],
    badge: "특가",
    category: "영양제",
    preorder: true,
    date: "12월 27일 배부",
    desc: "메타 밸런스 + 헤비톡클로로필 + 에이지이 365V2",
    price: "50,000원",
    order: ["set3"],
    images: ["assets/products/meta-balance.png", "assets/products/heavytox-chlorophyll.png", "assets/products/age365.png"],
  },
];

// Food sold on site at the main fundraising, shown under its own subtitle below the products,
// one group per day. To change a day's menu, edit its "items"; the names must match FOODS.
const FOOD_DAYS = [
  { date: "1월 17일", items: ["과일모찌", "고구마칩", "밀크티", "쌍화차", "커피", "양파 장아찌"] },
  { date: "1월 24일", items: ["떠먹는 케이크", "사라다빵", "호두정과", "쌍화차", "커피", "영양제"] },
];
// Each food, by name (a food sold on both days is listed once):
//   price   shown under the name, e.g. "3,000원"; a list gives several lines, e.g.
//           ["낱개 20,000원", "2개 세트 30,000원"]. Left as "" the tile shows no price.
//   images  its photo; a list of several shows them together. None shows "사진 준비 중".
//   fit     "product" shows packaging whole on white instead of filling the frame
const FOODS = {
  "과일모찌": { price: "", images: ["assets/products/food-fruit-mochi.jpg"] },
  "고구마칩": { price: "", images: ["assets/products/food-sweet-potato-chips.jpg"] },
  "밀크티": { price: "", images: ["assets/products/food-milk-tea.jpg"] },
  "쌍화차": { price: "", images: ["assets/products/food-ssanghwa-tea.jpg"] },
  "커피": { price: "", images: ["assets/products/food-coffee.jpg"] },
  "양파 장아찌": { price: "", images: ["assets/products/onion-jangajji.jpg"] },
  "떠먹는 케이크": { price: "", images: ["assets/products/food-spoon-cake.jpg"] },
  "사라다빵": { price: "", images: ["assets/products/food-salad-bread.jpg"] },
  "호두정과": { price: "", images: ["assets/products/food-walnut-jeonggwa.jpg"] },
  "영양제": { price: "", images: ["assets/products/meta-balance.png", "assets/products/heavytox-chlorophyll.png", "assets/products/age365.png"], fit: "product" },
};

/* ---------- Ordering: form -> your Google Sheet (via Google Apps Script), pay by bank transfer ---------- */
// Paste the web-app URL from Apps Script here (see apps-script/README.md). Leave "" until then.
const ORDER_ENDPOINT = "https://script.google.com/macros/s/AKfycbzh1tA7mwURnQD0RpR5blahH4y79p3ASxOfu3nbeEtYgqVGxgEzz60D4pswdvJt4kvJZg/exec";
const BANK = { name: "토스뱅크", number: "1000-7614-5098" };
// what can be ordered; ids and prices must match PRICES in apps-script/Code.gs
const ORDER_OPTIONS = [
  { id: "isup-1", name: "아이에스업 소식 · 낱개", price: 20000 },
  { id: "isup-2", name: "아이에스업 소식 · 2개 세트", price: 30000 },
  { id: "set2", name: "2종 세트 (헤비톡클로로필 + 메타 밸런스)", price: 30000 },
  { id: "set3", name: "3종 세트 (메타 밸런스 + 헤비톡클로로필 + 에이지이 365V2)", price: 50000 },
  { id: "onion", name: "양파 장아찌", price: 6000 },
];
const won = (n) => n.toLocaleString("ko-KR") + "원";
let openOrder = () => {};

function initOrder() {
  const dlg = document.getElementById("order");
  if (!dlg || typeof dlg.showModal !== "function") return;
  const form = dlg.querySelector(".order__form");
  const done = dlg.querySelector(".order__done");
  const list = dlg.querySelector(".order__list");
  const totalEl = dlg.querySelector("[data-total]");
  const errEl = dlg.querySelector(".order__error");
  const submit = dlg.querySelector(".order__submit");
  const qty = Object.fromEntries(ORDER_OPTIONS.map((o) => [o.id, 0]));
  const MAX = 20;

  const rows = ORDER_OPTIONS.map((o) => {
    const row = document.createElement("div");
    row.className = "order__item";
    row.innerHTML = `
      <div class="order__item-text"><span class="order__item-name"></span><span class="order__item-price">${won(o.price)}</span></div>
      <div class="order__qty">
        <button type="button" data-d="-1" aria-label="${o.name} 하나 빼기">−</button>
        <output aria-live="polite">0</output>
        <button type="button" data-d="1" aria-label="${o.name} 하나 더하기">+</button>
      </div>`;
    row.querySelector(".order__item-name").textContent = o.name;
    row.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      qty[o.id] = Math.min(MAX, Math.max(0, qty[o.id] + Number(b.dataset.d)));
      update();
    }));
    list.append(row);
    return [o, row];
  });

  const total = () => ORDER_OPTIONS.reduce((s, o) => s + o.price * qty[o.id], 0);
  function update() {
    rows.forEach(([o, row]) => {
      row.querySelector("output").textContent = qty[o.id];
      row.classList.toggle("is--on", qty[o.id] > 0);
      row.querySelector('[data-d="-1"]').disabled = qty[o.id] === 0;
    });
    totalEl.textContent = won(total());
  }
  const showError = (msg) => { errEl.textContent = msg; errEl.hidden = !msg; if (msg) errEl.scrollIntoView({ block: "nearest" }); };

  openOrder = (id) => {
    form.hidden = false; done.hidden = true; showError("");
    if (id && qty[id] === 0) qty[id] = 1;          // start with the product that was clicked
    update();
    dlg.showModal();
    lenis.stop();
  };
  const close = () => dlg.close();
  dlg.addEventListener("close", () => lenis.start());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });   // click outside the panel
  dlg.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", close));
  document.querySelectorAll("[data-order]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); openOrder(); }));

  dlg.querySelector("[data-copy]").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(BANK.number.replace(/-/g, "")); b.textContent = "복사됨"; }
    catch { b.textContent = "길게 눌러 복사"; }
    setTimeout(() => (b.textContent = "계좌 복사"), 2000);
  });

  // short, readable order number, e.g. 0214-K7QM
  const orderId = () => {
    const d = new Date(), A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const r = Array.from(crypto.getRandomValues(new Uint8Array(4)), (v) => A[v % A.length]).join("");
    return String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0") + "-" + r;
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = form.elements;
    const name = f.name.value.trim(), phone = f.phone.value.trim();
    const items = ORDER_OPTIONS.filter((o) => qty[o.id] > 0).map((o) => ({ id: o.id, qty: qty[o.id] }));
    if (!items.length) return showError("상품을 하나 이상 선택해 주세요.");
    if (!name) { f.name.focus(); return showError("이름을 적어 주세요."); }
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 9 || digits.length > 11) { f.phone.focus(); return showError("연락처를 확인해 주세요. 예: 010-1234-5678"); }
    const consentBox = f.consent.closest(".order__consent");
    if (!f.consent.checked) {
      consentBox.classList.add("is--error");
      consentBox.scrollIntoView({ block: "center", behavior: "smooth" });
      f.consent.focus({ preventScroll: true });
      return showError("위의 개인정보 수집 동의 칸에 체크해 주세요.");
    }
    if (!ORDER_ENDPOINT) return showError("주문 접수가 아직 연결되지 않았어요. 잠시 후 다시 시도해 주세요.");
    showError("");

    const id = orderId(), sum = total(), payer = f.payer.value.trim() || name;
    const body = new URLSearchParams({
      orderId: id, name, phone, payer, note: f.note.value.trim(),
      items: JSON.stringify(items), total: String(sum), website: f.website.value,
    });
    submit.disabled = true; submit.textContent = "보내는 중…";
    try {
      // Apps Script does not send CORS headers: the reply is unreadable, but the row is written
      await fetch(ORDER_ENDPOINT, { method: "POST", mode: "no-cors", body });
      done.querySelector("[data-oid]").textContent = id;
      done.querySelector("[data-done-total]").textContent = won(sum);
      done.querySelector("[data-payer]").textContent = payer;
      form.hidden = true; done.hidden = false;
      dlg.scrollTop = 0;
      form.reset();
      Object.keys(qty).forEach((k) => (qty[k] = 0));
      update();
    } catch {
      showError("보내지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.");
    } finally {
      submit.disabled = false; submit.textContent = "주문 신청하기";
    }
  });
  const consent = form.elements.consent;
  consent.addEventListener("change", () => {
    if (consent.checked) { consent.closest(".order__consent").classList.remove("is--error"); showError(""); }
  });
  update();
}

function initShop() {
  const tabsEl = document.getElementById("shop-tabs");
  const track = document.getElementById("shop-track");
  if (!tabsEl || !track) return;
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  const card = (p) => {
    const c = el("article", "pcard");
    const media = el("div", "pcard__media");
    const imgs = (p.images || []).filter(Boolean);
    if (imgs.length) {
      media.classList.add(p.fit === "cover" ? "pcard__media--cover" : "pcard__media--product");
      const row = el("div", "pcard__shots");
      imgs.forEach((src) => {
        const img = el("img");
        img.src = src; img.alt = ""; img.loading = "lazy";
        row.appendChild(img);
      });
      media.setAttribute("role", "img");
      media.setAttribute("aria-label", p.name + " 사진");
      media.appendChild(row);
    } else media.appendChild(el("span", "pcard__empty text-s", "사진 준비 중"));
    if (p.badge) media.appendChild(el("span", "pcard__badge", p.badge));
    const cap = el("div", "pcard__caption");
    // labels on the photo's top right corner: 사전예약 and the hand-out date (특가 is the sticker on the left)
    const tags = [p.preorder && ["사전예약", " pcard__tag--fill"], p.date && [p.date, ""]].filter(Boolean);
    if (tags.length) {
      const ul = el("ul", "pcard__tags");
      tags.forEach(([text, cls]) => ul.append(el("li", "pcard__tag" + cls, text)));
      media.append(ul);
    }
    cap.append(el("h3", "pcard__name", p.name));
    if (p.desc) cap.append(el("p", "pcard__desc", p.desc));
    const specList = (rows) => {
      const dl = el("dl", "pcard__details");
      rows.forEach(([k, v]) => {
        const row = el("div");
        row.append(el("dt", null, k), el("dd", null, v));
        dl.append(row);
      });
      return dl;
    };
    // details panel: slides up over the photo on hover (or with the button on touch screens)
    const sections = [];
    if (p.details && p.details.length) sections.push([null, p.details]);
    (p.parts || []).filter((n) => PRODUCT_INFO[n]).forEach((n) => sections.push([n, PRODUCT_INFO[n]]));
    if (sections.length) {
      const info = el("div", "pcard__info");
      info.id = "info-" + Math.random().toString(36).slice(2, 8);
      info.setAttribute("data-lenis-prevent", "");   // let it scroll on its own if it's long
      sections.forEach(([title, rows]) => {
        if (title) info.append(el("p", "pcard__info-title", title));
        info.append(specList(rows));
      });
      media.append(info);
      const btn = el("button", "pcard__more", "상세 정보");
      btn.type = "button";
      btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("aria-controls", info.id);
      btn.addEventListener("click", () => {
        const open = !c.classList.contains("is--info");
        c.classList.toggle("is--info", open);
        btn.setAttribute("aria-expanded", String(open));
      });
      cap.append(btn);
    }
    const prices = el("div", "pcard__price");
    // bold only the amount (e.g. "20,000원"), keep labels like "낱개" regular
    [].concat(p.price || "가격 미정").forEach((line) => {
      const row = el("p");
      line.split(/(\d[\d,]*\s*원)/).forEach((part, i) => {
        if (part) row.append(i % 2 ? el("strong", "pcard__amount", part) : part);
      });
      prices.append(row);
    });
    cap.append(prices);
    if (p.order && p.order.length) {
      const buy = el("button", "pcard__buy", "주문하기");
      buy.type = "button";
      buy.setAttribute("aria-label", p.name + " 주문하기");
      buy.addEventListener("click", () => openOrder(p.order[0]));
      cap.append(buy);
    }
    c.append(media, cap);
    return c;
  };

  const cats = ["전체 상품", ...new Set([...SHOP_CATEGORIES, ...PRODUCTS.map((p) => p.category).filter(Boolean)])];
  const tabs = cats.map((name, i) => {
    const t = el("button", "shop__tab", name);
    t.type = "button";
    t.setAttribute("role", "tab");
    t.setAttribute("aria-controls", "shop-track");
    t.addEventListener("click", () => select(i));
    t.addEventListener("keydown", (e) => {
      const n = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
      if (n !== undefined) { e.preventDefault(); select(n); tabs[n].focus(); }
    });
    tabsEl.appendChild(t);
    return t;
  });

  function select(i) {
    tabs.forEach((t, j) => {
      t.classList.toggle("is--active", i === j);
      t.setAttribute("aria-selected", String(i === j));
      t.tabIndex = i === j ? 0 : -1;
    });
    const list = i === 0 ? PRODUCTS : PRODUCTS.filter((p) => p.category === cats[i]);
    track.replaceChildren(...(list.length ? list.map(card) : [el("p", "shop__empty", "상품 준비 중입니다.")]));
    track.classList.remove("is--entering"); void track.offsetWidth; track.classList.add("is--entering");
    if (window.ScrollTrigger) refreshScroll();
  }

  select(0);

  // second list: the main fundraising's food, sold on site. One group per day: a bar with the
  // date, then small tiles (photo + name). The reveal attributes are picked up by initReveals.
  const daysEl = document.getElementById("food-days");
  // A tile's photos are fetched and decoded while it is still a screen away, so a tile fades in
  // with its picture already in it (loaded as it arrived, the picture popped in part way through).
  const loadPhotos = (tile) => tile.querySelectorAll("img[data-src]").forEach((img) => {
    img.src = img.dataset.src;
    img.removeAttribute("data-src");
    if (img.decode) img.decode().catch(() => {});
  });
  const aheadOfView = "IntersectionObserver" in window
    ? new IntersectionObserver((entries, io) => entries.forEach((e) => {
        if (e.isIntersecting) { io.unobserve(e.target); loadPhotos(e.target); }
      }), { rootMargin: "100% 0px" })
    : { observe: loadPhotos };
  const foodTile = (name) => {
    const { images = [], fit, price } = FOODS[name] || {};
    const tile = el("figure", "fcard");
    const media = el("div", "fcard__media" + (fit === "product" ? " fcard__media--product" : ""));
    images.forEach((src) => {
      const img = el("img");
      img.alt = ""; img.dataset.src = src;
      media.append(img);
    });
    if (images.length) aheadOfView.observe(tile);
    if (!images.length) media.append(el("span", "pcard__empty text-s", "사진 준비 중"));
    const cap = el("figcaption", "fcard__cap");
    cap.append(el("span", "fcard__name", name));
    const lines = [].concat(price || []).filter(Boolean);
    if (lines.length) {
      const prices = el("span", "fcard__price");
      // bold only the amount (e.g. "20,000원"), keep labels like "낱개" regular, as on the product cards
      lines.forEach((line) => {
        const row = el("span", "fcard__price-line");
        line.split(/(\d[\d,]*\s*원)/).forEach((part, i) => { if (part) row.append(i % 2 ? el("strong", null, part) : part); });
        prices.append(row);
      });
      cap.append(prices);
    }
    tile.append(media, cap);
    return tile;
  };
  if (daysEl) daysEl.replaceChildren(...FOOD_DAYS.map((day) => {
    const group = el("section", "fday");
    group.setAttribute("aria-label", day.date + " 현장 판매 음식");
    const head = el("div", "fday__head");
    const date = el("h4", "fday__date", day.date);
    date.setAttribute("data-reveal", "");
    head.append(date, el("span", "fday__tag", "현장 판매"));
    const grid = el("div", "fday__grid");
    grid.setAttribute("data-reveal-items", "");
    grid.append(...day.items.map(foodTile));
    group.append(head, grid);
    return group;
  }));
}

/* ---------- Mobile menu ---------- */
function initMenu() {
  const btn = document.querySelector(".menu-toggle");
  const menu = document.getElementById("mobile-menu");
  // the hero header is moved by a scroll transform, which would shrink a fixed panel inside it
  // to the header's own box: keep the panel at the top level so it covers the whole screen
  document.body.appendChild(menu);
  const set = (open) => {
    btn.setAttribute("aria-expanded", open);
    menu.classList.toggle("is--open", open);
    document.body.classList.toggle("menu-open", open);
    open ? lenis.stop() : lenis.start();
  };
  btn.addEventListener("click", () => set(btn.getAttribute("aria-expanded") !== "true"));
  // close first (smooth scroll is paused while the menu is open), then go to the section
  menu.querySelectorAll("a").forEach((a) => a.addEventListener("click", (e) => {
    const target = document.querySelector(a.getAttribute("href"));
    set(false);
    if (target) { e.preventDefault(); lenis.scrollTo(target, { duration: 1.2 }); }
  }));
}

/* ---------- Dither filter (hero + footer) ---------- */
// Ordered (Bayer 8×8) dither drawn on a canvas. Settings per section:
//   dot       CSS pixels per dither dot (bigger = chunkier)
//   palette   null keeps the photo's own colours (each channel dithered to `levels` steps),
//             or a list of colours dark → light, e.g. ["#000000", "#123a43", "#3aa3b8", "#9ff0ff"]
//   focusY    which part of the photo stays in view when it is cropped (0 top, 1 bottom)
const DITHER_HERO = {
  src: isMobile ? "assets/web/hero-m.jpg" : "assets/web/hero.jpg",   // same files as the CSS poster
  dot: 1, palette: null, levels: 5, contrast: 1.0,
  fit: "width",             // whole poster width always visible, anchored to the bottom
  fill: "#6cb0d5",          // the poster's sky colour, for the space above it; read from the poster itself when possible
  cropTop: 0.02,            // the file has a thin dark line and stray white marks along its top edge: leave that strip out
  minHeight: 0.8,           // on wide screens the poster covers at least the visible hero (canvas is 125% tall)
  // gentle motion, drawn off the main thread so scrolling stays smooth:
  //   fps     how often the dots change          shimmer  heat-haze sway near the ground, in dots
  //   glow    strength of the soft light bands drifting across the poster (0 = off)
  live: { fps: 14, shimmer: 1.4, glow: 16 },
};
const DITHER_FOOTER = {
  src: isMobile ? "assets/web/pyramid-m.jpg" : "assets/web/pyramid.jpg",   // phones: a 900px copy, a third of the download
  dot: 1, palette: null, levels: 5, contrast: 1.05,
  brightness: isMobile ? 1.12 : 1,   // phones: a touch brighter (baked in; a CSS filter costs every frame)
  focusY: 0.62,
};

const BAYER = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
];

// Returns { view, render, ready }. `view` (dot, zoom, panX, panY) can be animated;
// call render() after changing it.
function createDither(container, canvas, opts) {
  const img = new Image();
  img.src = opts.src;
  const view = { dot: opts.dot, zoom: 1, panX: 0, panY: 0 };
  let fill = opts.fill;
  const pal = opts.palette && opts.palette.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  const levels = pal ? pal.length - 1 : opts.levels - 1;
  const lut = new Uint8Array(256 * 64);          // precomputed: channel value × threshold -> output
  for (let v = 0; v < 256; v++) for (let t = 0; t < 64; t++) {
    let x = (v / 255) * (opts.brightness || 1);
    x = Math.min(1, Math.max(0, (x - 0.5) * opts.contrast + 0.5));
    const scaled = x * levels, base = Math.floor(scaled);
    const lv = Math.min(levels, base + (scaled - base > (t + 0.5) / 64 ? 1 : 0));
    lut[v * 64 + t] = pal ? lv : Math.round((lv / levels) * 255);
  }
  // a normal (GPU) canvas: pixels are read back only once per resize, and the live frames
  // drawn into it are then cheap to put on screen while scrolling
  const ctx = canvas.getContext("2d");
  // the photo is scaled and read back on a separate CPU canvas (fast readback), then the
  // finished dither is put on the visible one
  const work = document.createElement("canvas");
  const wctx = work.getContext("2d", { willReadFrequently: true });
  let blocked = false;
  const live = opts.live && !pal ? startLiveDither(canvas, ctx, lut, opts.live) : null;

  function render() {
    if (!img.complete || !img.naturalWidth) return;
    // layout size of the canvas itself (unaffected by the scroll parallax transform)
    const dot = Math.max(1, Math.round(view.dot));
    const w = Math.max(1, Math.ceil(canvas.clientWidth / dot));
    const h = Math.max(1, Math.ceil(canvas.clientHeight / dot));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (work.width !== w || work.height !== h) { work.width = w; work.height = h; }

    if (fill) { wctx.fillStyle = fill; wctx.fillRect(0, 0, w, h); }
    else wctx.clearRect(0, 0, w, h);
    const iw = img.naturalWidth, ih = img.naturalHeight;
    let s, y;
    if (opts.fit === "width") {
      // full width, bottom-anchored; only grow past that if the poster would be shorter than the hero
      s = Math.max(w / iw, (h * (w > h ? opts.minHeight || 0 : 0)) / ih) * view.zoom;
      y = h - ih * s + view.panY * h;
    } else {
      s = Math.max(w / iw, h / ih) * view.zoom;
      y = (h - ih * s) * opts.focusY + view.panY * h;
    }
    const dw = iw * s, dh = ih * s;
    const x = (w - dw) / 2 + view.panX * w;
    // without the strip along the photo's top edge, if set (cropTop): the fill colour shows there instead
    const cut = Math.round(ih * (opts.cropTop || 0));
    wctx.drawImage(img, 0, cut, iw, ih - cut, x, y + cut * s, dw, dh - cut * s);

    if (blocked) { ctx.clearRect(0, 0, w, h); ctx.drawImage(work, 0, 0); return; }
    let data;
    try { data = wctx.getImageData(0, 0, w, h); }
    catch { blocked = true; ctx.clearRect(0, 0, w, h); ctx.drawImage(work, 0, 0); return; } // opened as a file:// page: the plain photo stays instead
    const d = data.data;
    if (live) live.source(w, h, d);                // the worker animates from the undithered frame
    for (let yy = 0; yy < h; yy++) {
      const row = (yy & 7) * 8;
      for (let xx = 0; xx < w; xx++) {
        const k = (yy * w + xx) * 4, t = BAYER[row + (xx & 7)];
        if (pal) {
          const c = pal[lut[Math.round(0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2]) * 64 + t]];
          d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2];
        } else {
          d[k] = lut[d[k] * 64 + t]; d[k + 1] = lut[d[k + 1] * 64 + t]; d[k + 2] = lut[d[k + 2] * 64 + t];
        }
      }
    }
    ctx.putImageData(data, 0, 0);
  }

  // read the fill colour from the photo's own sky, so the space above the photo continues it with
  // no visible join: a patch of plain sky in the upper right (clear of the flagpole on the left),
  // just under the strip that is left out
  function sampleFill() {
    if (!opts.fill) return;
    try {
      const c = document.createElement("canvas");
      c.width = 32; c.height = 1;
      const cx = c.getContext("2d");
      const iw = img.naturalWidth, ih = img.naturalHeight, top = (opts.cropTop || 0) + 0.01;
      cx.drawImage(img, iw * 0.5, ih * top, iw * 0.45, ih * 0.05, 0, 0, 32, 1);
      const p = cx.getImageData(0, 0, 32, 1).data;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < 32; i++) { r += p[i * 4]; g += p[i * 4 + 1]; b += p[i * 4 + 2]; }
      fill = `rgb(${Math.round(r / 32)},${Math.round(g / 32)},${Math.round(b / 32)})`;
    } catch { /* file:// page: keep the fallback colour */ }
  }

  const ready = new Promise((res) => {
    if (img.complete && img.naturalWidth) res();
    else img.addEventListener("load", res, { once: true });
  }).then(() => { sampleFill(); render(); });
  let lastSize = "";
  const ro = new ResizeObserver(() => {
    const size = canvas.clientWidth + "x" + canvas.clientHeight;
    if (size === lastSize) return;                 // same size: the dithered frame is still right
    lastSize = size;
    render();
  });
  ro.observe(canvas);
  if (live) live.watch(container);
  return { view, render, ready };
}

// Animated dither: a worker re-dithers the photo several times a second with a drifting threshold
// pattern and a soft heat-haze sway towards the bottom, and hands back finished frames (drawing
// one is cheap, so it keeps going while the page scrolls).
// Pauses when the section is off screen, the tab is hidden, or reduced motion is preferred.
function startLiveDither(canvas, ctx, lut, cfg) {
  if (typeof Worker === "undefined" || typeof createImageBitmap === "undefined") return null;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  const code = `
    const B = ${JSON.stringify(BAYER)};
    const OFF = [[0,0],[4,4],[4,0],[0,4],[2,6],[6,2],[6,6],[2,2]];
    let lut, src = null, w = 0, h = 0, on = false, timer = 0, busy = false;
    const fps = ${+cfg.fps || 10}, amp = ${+cfg.shimmer || 0}, glow = ${+cfg.glow || 0};
    let wave = new Int16Array(0);
    onmessage = (e) => {
      const m = e.data;
      if (m.type === "lut") lut = m.lut;
      else if (m.type === "src") { src = m.data; w = m.w; h = m.h; }
      else if (m.type === "run") { on = m.on; if (on && !timer) tick(); }
      else if (m.type === "done") busy = false;
    };
    function tick() {
      timer = 0;
      if (!on) return;
      timer = setTimeout(tick, 1000 / fps);
      if (!src || busy) return;                    // skip a beat rather than queue frames up
      busy = true;
      const t = performance.now() / 1000, [ox, oy] = OFF[Math.floor(t * fps) % OFF.length];
      const out = new ImageData(w, h), d = out.data;
      // light bands along the diagonal (x + y), drifting slowly: a brightness offset per diagonal
      if (wave.length !== w + h) wave = new Int16Array(w + h);
      for (let i = 0; i < w + h; i++) wave[i] = glow ? Math.round(glow * (Math.sin(i * 0.009 - t * 0.9) * 0.7 + Math.sin(i * 0.023 + t * 1.7) * 0.3)) : 0;
      const lv = (v, g) => { v += g; return v < 0 ? 0 : v > 255 ? 255 : v; };
      for (let y = 0; y < h; y++) {
        const depth = y / h, wgt = depth * depth * depth;   // haze grows towards the ground
        const dx = amp ? Math.round(amp * wgt * (Math.sin(y * 0.06 + t * 2.4) + 0.5 * Math.sin(y * 0.017 - t * 1.3))) : 0;
        const row = ((y + oy) & 7) * 8, base = y * w;
        for (let x = 0; x < w; x++) {
          let sx = x + dx; if (sx < 0) sx = 0; else if (sx >= w) sx = w - 1;
          const k = (base + sx) * 4, o = (base + x) * 4, th = B[row + ((x + ox) & 7)], g = wave[x + y];
          d[o] = lut[lv(src[k], g) * 64 + th]; d[o + 1] = lut[lv(src[k + 1], g) * 64 + th]; d[o + 2] = lut[lv(src[k + 2], g) * 64 + th]; d[o + 3] = 255;
        }
      }
      createImageBitmap(out).then((bmp) => postMessage({ bmp, w, h }, [bmp]));
    }`;
  let worker;
  try { worker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" }))); }
  catch { return null; }
  worker.postMessage({ type: "lut", lut });
  worker.onmessage = (e) => {
    const { bmp, w, h } = e.data;
    if (w === canvas.width && h === canvas.height) ctx.drawImage(bmp, 0, 0); // ignore frames from before a resize
    bmp.close();
    worker.postMessage({ type: "done" });
  };
  let visible = false, sent = null;
  const update = () => {
    const on = visible && !document.hidden;
    if (on !== sent) { sent = on; worker.postMessage({ type: "run", on }); }
  };
  document.addEventListener("visibilitychange", update);

  return {
    source(w, h, data) { const copy = new Uint8ClampedArray(data); worker.postMessage({ type: "src", w, h, data: copy }, [copy.buffer]); },
    watch(el) { new IntersectionObserver(([en]) => { visible = en.isIntersecting; update(); }).observe(el); },
  };
}

// The footer's photo is fetched only once the footer is within two screens, so it doesn't compete
// with the hero for a phone's connection while the page opens.
function initFooterDither() {
  const footer = document.querySelector(".footer");
  const start = () => createDither(footer, footer.querySelector(".footer__bg"), DITHER_FOOTER);
  if (typeof IntersectionObserver === "undefined") return start();
  const io = new IntersectionObserver(([en]) => { if (en.isIntersecting) { io.disconnect(); start(); } }, { rootMargin: "200% 0px" });
  io.observe(footer);
}

// Hero: the poster is dithered once at a small, fixed dot size (redrawn only on resize),
// so every dot stays the same size.
let heroDither = null;
function initHeroDither() {
  const hero = document.querySelector(".hero");
  const canvas = hero.querySelector(".hero__bg");
  heroDither = createDither(hero, canvas, DITHER_HERO);
  // fade the dither in over the plain poster once its first frame exists
  heroDither.ready.then(() => requestAnimationFrame(() => canvas.classList.add("is--drawn")));
}

/* ---------- Boot ---------- */
// the map's terrain data is large: fetch it alongside, so the hero and the rest start without it
const demReady = new Promise((resolve) => {
  if (window.EGYPT_DEM) return resolve();
  const s = document.createElement("script");
  s.src = "js/egypt-dem.js";
  s.onload = s.onerror = resolve;
  document.head.appendChild(s);
});

// Everything starts at once; nothing waits for fonts or the map's terrain:
//  - headings are split into lines straight away and re-made by themselves when a font arrives
//  - the map is drawn when its terrain file is in (heroScroll)
// On a slow connection the page used to sit for seconds with its headings hidden and no scroll
// animations at all, waiting for every font.
initHeroDither();
heroIntro();
initShop();
initOrder();
initPrayer();
initMenu();
initMarquees();
initTilt();
initFooterDither();
heroScroll();
initReveals();

// fonts and pictures arriving change line breaks and heights: re-measure the scroll animations
if (document.fonts) {
  document.fonts.addEventListener("loadingdone", () => refreshScroll(250));
  document.fonts.ready.then(() => refreshScroll(250));
}
addEventListener("load", () => {
  refreshScroll(100);
  // opened with a link like .../#shop: go there now that the layout is final
  if (location.hash.length > 1 && document.querySelector(location.hash)) lenis.scrollTo(location.hash, { immediate: true });
});
