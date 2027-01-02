{
// ===================== JRMN site =====================
const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const f1 = n => (Math.round(n * 10) / 10).toLocaleString(undefined, {minimumFractionDigits: 1, maximumFractionDigits: 1});
const f0 = n => Math.round(n).toLocaleString();
const money = n => (n < 0 ? "−$" : "+$") + Math.abs(n).toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2});
const ord = n => n + (["th", "st", "nd", "rd"][(n % 100 - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th");
const rec = (w, l, t) => `${w}-${l}${t ? "-" + t : ""}`;
const DB = {};
const SPORT = {nba: {label: "Basketball"}, nfl: {label: "Football"}, mlb: {label: "Baseball"}};
const SPORTS = ["nba", "nfl", "mlb"];

// ---------- tooltip ----------
const tip = $("#tip");
function showTip(html, x, y) {
  tip.innerHTML = html; tip.classList.add("on");
  const r = tip.getBoundingClientRect();
  let l = x + 14, t = y + 14;
  if (l + r.width > innerWidth - 8) l = x - r.width - 14;
  if (t + r.height > innerHeight - 8) t = y - r.height - 14;
  tip.style.left = Math.max(8, l) + "px"; tip.style.top = Math.max(8, t) + "px";
}
const hideTip = () => tip.classList.remove("on");
const tipOk = (el, e) => el && !(el.dataset.pick && e.pointerType === "touch");   // tapping a traded pick opens its trade instead
document.addEventListener("pointerover", e => {
  const el = e.target.closest("[data-tip]");
  if (tipOk(el, e)) showTip(el.dataset.tip, e.clientX, e.clientY);
});
document.addEventListener("pointermove", e => {
  const el = e.target.closest("[data-tip]");
  if (tipOk(el, e)) showTip(el.dataset.tip, e.clientX, e.clientY); else if (!e.target.closest("svg.chart")) hideTip();
});
document.addEventListener("focusin", e => {
  const el = e.target.closest("[data-tip]");
  if (el && !el.dataset.pick) { const r = el.getBoundingClientRect(); showTip(el.dataset.tip, r.right, r.top); }
});
document.addEventListener("focusout", hideTip);
document.addEventListener("pointerdown", e => { if (!e.target.closest("[data-tip]") && !e.target.closest("svg.chart")) hideTip(); });
addEventListener("scroll", hideTip, {passive: true});

// ---------- helpers for leagues ----------
const L = sp => DB[sp];
const team = (sp, t) => L(sp).teams[t] || {name: "Former team", logo: null};
const initials = n => n.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";
function logo(sp, t, cls = "") {
  const T = team(sp, t);
  return T.logo ? `<img class="logo ${cls}" src="${esc(T.logo)}" alt="" loading="lazy">`
    : `<span class="logo ${cls}" aria-hidden="true">${esc(initials(T.name))}</span>`;
}
const tlink = (sp, t, cls = "") => `<a class="tm" href="#${sp}-team-${esc(t)}">${logo(sp, t, cls)}<span>${esc(team(sp, t).name)}</span></a>`;
const tname = (sp, t) => esc(team(sp, t).name);
const player = (sp, pid) => L(sp).players[pid] || {n: "Unknown player", pos: "", l: {}};
const streamEra = (sp, s, w) => sp === "mlb" && String(s) === "2026" && +w === 1;
const wkLabel = (g, sp) => `${g.s} · ${g.po ? (g.label || "Playoffs") : "Week " + g.w}${!g.po && streamEra(sp, g.s, g.w) ? "*" : ""}`;
const STREAM_NOTE = `<p class="small dim" style="margin-top:14px">* Week 1 of the 2026 baseball season was played before the 10-start weekly pitcher cap, when teams could stream as many pitchers as they liked. Its scores still count, but they run higher than the rest of the season.</p>`;
const phase = sp => { const s = curSeason(sp); return L(sp).champs[s]?.champ ? "done" : (L(sp).playoffs?.[s] || []).length ? "playoffs" : "regular"; };
const curSeason = sp => L(sp).seasons[L(sp).seasons.length - 1];

// sequential ramp class from a 0..1 value
const RAMP = ["--s1", "--s2", "--s3", "--s4", "--s5", "--s6"];
const ramp = v => `var(${RAMP[Math.max(0, Math.min(5, Math.floor(v * 6)))]})`;
const inkOn = v => v >= 4 / 6 ? "#fff" : "var(--ink)";
// light text on the top 2 dark-mode steps is wrong (they get lighter), so pick by theme
function cellInk(v) {
  const dark = document.documentElement.dataset.theme === "dark" ||
    (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
  const i = Math.max(0, Math.min(5, Math.floor(v * 6)));
  if (dark) return i >= 4 ? "#140d24" : "#f1ecff";
  return i >= 4 ? "#fff" : "#140d24";
}
const rampLegend = (lo, hi) => `<div class="legend"><span>${lo}</span><span class="ramp">${RAMP.map(r => `<i style="background:var(${r})"></i>`).join("")}</span><span>${hi}</span></div>`;

// ---------- SVG line chart (one highlighted series, others muted) ----------
const PALETTE12 = ["#5b2bd6", "#ff7650", "#1fa8c9", "#e0a400", "#2e9e5b", "#d6337a", "#7a5cff", "#8a6a3a", "#00897b", "#c2185b", "#5d6b85", "#ef6c00"];
function fitLab(t, px, fs) {
  const max = Math.max(4, Math.floor(px / (fs * .56)));
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}
function edgeFades(root = document) {
  root.querySelectorAll("nav.main, .sub nav, .seg:not(.chips), .scroll").forEach(el => {
    const upd = () => {
      const over = el.scrollWidth > el.clientWidth + 2;
      el.classList.toggle("ef-l", over && el.scrollLeft > 4);
      el.classList.toggle("ef-r", over && el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    };
    if (!el._fade) { el._fade = 1; el.addEventListener("scroll", upd, {passive: true}); }
    upd();
  });
}
function centerActive() {
  document.querySelectorAll('nav.main [aria-current=page], .sub nav [aria-current=page], .seg:not(.chips) [aria-pressed=true]').forEach(a => {
    const n = a.parentElement;
    if (n.scrollWidth > n.clientWidth + 2) n.scrollLeft = Math.max(0, a.offsetLeft - n.offsetLeft - (n.clientWidth - a.offsetWidth) / 2);
  });
}
addEventListener("resize", () => edgeFades(), {passive: true});
{
  let lastY = 0;
  addEventListener("scroll", () => {
    const y = scrollY, h = document.querySelector("header");
    if (!h) return;
    if (innerWidth > 640 || y < 140) h.classList.remove("hide");
    else if (y > lastY + 6) h.classList.add("hide");
    else if (y < lastY - 6) h.classList.remove("hide");
    lastY = y;
  }, {passive: true});
}
function lineChart(el, {xs, series, hl, everyone = false, yInvert = false, yLabel = "", fmtY = v => v, xLabel = x => x, yMin, yMax, tipFmt}) {
  const draw = () => {
    const W = el.clientWidth || 600, H = el.clientHeight || 340, m = {l: 44, r: 130, t: 14, b: 30};
    if (W < 520) m.r = 92;
    const all = series.flatMap(s => s.v.filter(v => v != null));
    const lo = yMin ?? Math.min(...all), hi = yMax ?? Math.max(...all);
    const X = i => m.l + (xs.length < 2 ? 0 : i / (xs.length - 1) * (W - m.l - m.r));
    const Y = v => yInvert ? m.t + (v - lo) / (hi - lo || 1) * (H - m.t - m.b) : H - m.b - (v - lo) / (hi - lo || 1) * (H - m.t - m.b);
    const ticks = []; const n = 5;
    for (let i = 0; i <= n; i++) ticks.push(lo + (hi - lo) * i / n);
    const path = s => s.v.map((v, i) => v == null ? "" : `${i && s.v[i - 1] != null ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join("");
    const order = [...series].sort((a, b) => (hl.includes(a.id) ? 1 : 0) - (hl.includes(b.id) ? 1 : 0));
    const lw = Math.max(44, ...xs.map(x => String(xLabel(x)).length * 6.6 + 10)), stepX = Math.max(1, Math.ceil(xs.length / Math.max(1, Math.floor((W - m.l - m.r) / lw))));
    let out = `<g class="grid">${ticks.map(t => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${m.l - 8}" y="${Y(t) + 4}" text-anchor="end">${esc(fmtY(Math.round(t)))}</text>`).join("")}</g>`;
    const shown = xs.map((_, i) => i).filter(i => i % stepX === 0), lastI = xs.length - 1, pxStep = xs.length > 1 ? (W - m.l - m.r) / lastI : 0;
    if (lastI > 0 && !shown.includes(lastI)) { while (shown.length > 1 && (lastI - shown[shown.length - 1]) * pxStep < lw) shown.pop(); if ((lastI - shown[shown.length - 1]) * pxStep >= lw * .75 || shown.length === 1) shown.push(lastI); }
    out += shown.map(i => `<text x="${X(i)}" y="${H - 8}" text-anchor="${lastI > 0 && W < 520 ? (i === 0 ? "start" : i === lastI ? "end" : "middle") : "middle"}">${esc(xLabel(xs[i]))}</text>`).join("");
    if (yLabel) out += `<text x="${m.l}" y="${m.t - 2}" font-weight="700">${esc(yLabel)}</text>`;
    const used = [];
    out += order.map(s => {
      const on = everyone ? series.indexOf(s) : hl.indexOf(s.id);
      const col = everyone ? PALETTE12[on % PALETTE12.length] : on === 0 ? "var(--hi)" : on === 1 ? "var(--acc)" : "var(--mute)";
      const last = s.v.length - 1 - [...s.v].reverse().findIndex(v => v != null);
      let lab = "";
      if (on >= 0) {
        let ly = Y(s.v[last]) + 4;
        const gap = everyone ? 14 : 16;
        for (let k = 0; k < 3; k++) for (const u of used) if (Math.abs(u - ly) < gap) ly = u + (ly >= u ? gap : -gap);
        used.push(ly);
        lab = `<circle cx="${X(last)}" cy="${Y(s.v[last])}" r="${everyone ? 4 : 5}" fill="${col}" stroke="var(--bg)" stroke-width="2"/><text x="${X(last) + 10}" y="${ly}" font-weight="700" font-size="${everyone ? 12 : 13}" style="fill:${everyone ? col : "var(--ink)"}">${esc(fitLab(s.short || s.name, (m.r - 14) - (everyone ? 46 : 0), everyone ? 12 : 13))}${everyone ? " " + esc(tipFmt ? tipFmt(s.v[last]) : fmtY(s.v[last])) : ""}</text>`;
      }
      return `<path d="${path(s)}" fill="none" stroke="${col}" stroke-width="${everyone ? 2.2 : on >= 0 ? 3 : 1.5}" stroke-linejoin="round" stroke-linecap="round" opacity="${on >= 0 ? 1 : .9}" class="${everyone ? "ln" : ""}" data-id="${esc(s.id)}"/>${lab}`;
    }).join("");
    out += `<line class="xh" y1="${m.t}" y2="${H - m.b}" stroke="var(--dim)" stroke-dasharray="3 3" opacity="0"/><rect class="hit" x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>`;
    el.setAttribute("viewBox", `0 0 ${W} ${H}`);
    el.innerHTML = out;
    const xh = el.querySelector(".xh");
    el.querySelector(".hit").onpointermove = e => {
      const r = el.getBoundingClientRect();
      const i = Math.max(0, Math.min(xs.length - 1, Math.round((e.clientX - r.left - m.l) / ((W - m.l - m.r) / Math.max(1, xs.length - 1)))));
      xh.setAttribute("x1", X(i)); xh.setAttribute("x2", X(i)); xh.setAttribute("opacity", 1);
      const rows = series.filter(s => s.v[i] != null).sort((a, b) => yInvert ? a.v[i] - b.v[i] : b.v[i] - a.v[i]);
      showTip(`<b>${esc(xLabel(xs[i]))}</b>` + rows.map(s => `${hl.includes(s.id) ? "<u>" : ""}${esc(s.name)}: ${esc(tipFmt ? tipFmt(s.v[i]) : fmtY(s.v[i]))}${hl.includes(s.id) ? "</u>" : ""}`).join("<br>"), e.clientX, e.clientY);
    };
    el.querySelector(".hit").onpointerleave = () => { xh.setAttribute("opacity", 0); hideTip(); };
  };
  const ro = new ResizeObserver(draw); ro.observe(el);
  draw();
}

// ---------- bars ----------
function bars(rows, {fmt = v => f1(v), max, diverging = false} = {}) {
  const mx = max ?? Math.max(...rows.map(r => Math.abs(r.v)), 1);
  return `<div class="bars">${rows.map(r => {
    const w = Math.abs(r.v) / mx * (diverging ? 50 : 100);
    const fill = diverging ? (r.v >= 0 ? `left:50%;width:${w}%` : `left:${50 - w}%;width:${w}%`) : `left:0;width:${w}%`;
    return `<div class="bar" ${r.tip ? `data-tip="${esc(r.tip)}" tabindex="0"` : ""}><div>${r.label}</div><div class="tr"><div class="fl ${r.v < 0 ? "neg" : ""}" style="${fill}"></div>${diverging ? '<div class="mid" style="left:50%"></div>' : ""}</div><div class="v">${esc(fmt(r.v))}</div></div>`;
  }).join("")}</div>`;
}

// ---------- court art ----------
const COURT = `<svg class="court" viewBox="0 0 600 560" aria-hidden="true"><rect x="40" y="40" width="520" height="480"/><circle cx="300" cy="40" r="90"/><rect x="210" y="320" width="180" height="200"/><circle cx="300" cy="320" r="90"/><path d="M80 520V420a220 220 0 0 1 440 0v100"/></svg>`;
const FIELD = `<svg class="court" viewBox="0 0 600 560" aria-hidden="true"><rect x="40" y="40" width="520" height="480"/>${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => `<path d="M${40 + i * 52} 40v480"/>`).join("")}<path d="M100 280h60M440 280h60"/></svg>`;
const DIAMOND = `<svg class="court" viewBox="0 0 600 560" aria-hidden="true"><path d="M300 500 L520 280 L300 60 L80 280Z"/><path d="M300 500 L40 240 M300 500 L560 240"/><circle cx="300" cy="300" r="34"/><path d="M60 220 A330 330 0 0 1 540 220"/></svg>`;
const ART = sp => sp === "nba" ? COURT : sp === "nfl" ? FIELD : DIAMOND;
const FELT = `<svg class="court" viewBox="0 0 600 560" aria-hidden="true"><ellipse cx="300" cy="280" rx="260" ry="200"/><ellipse cx="300" cy="280" rx="210" ry="152"/><rect x="230" y="236" width="44" height="64" rx="5"/><rect x="286" y="236" width="44" height="64" rx="5"/><rect x="342" y="236" width="44" height="64" rx="5"/></svg>`;

const HOMEART = `<svg class="homeart" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="hag" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity=".04"/></linearGradient></defs><circle cx="32" cy="32" r="30.5" fill="none" stroke="#fff" stroke-opacity=".06" stroke-width=".3"/><circle cx="32" cy="32" r="14" fill="none" stroke="#fff" stroke-opacity=".05" stroke-width=".3"/><path d="M37.52 9.88 L38.58 10.17 L39.66 10.44 L40.75 10.71 L41.83 11.04 L42.90 11.43 L43.95 11.87 L44.98 12.38 L45.99 12.94 L46.97 13.55 L47.92 14.22 L48.84 14.94 L49.73 15.70 L50.58 16.51 L51.39 17.37 L52.16 18.27 L52.89 19.22 L53.57 20.20 L54.21 21.22 L54.79 22.27 L55.33 23.36 L55.81 24.47 L56.24 25.61 L56.61 26.78 L56.93 27.96 L57.18 29.17 L57.38 30.39 L57.52 31.62 L57.60 32.86 L57.61 34.11 L57.57 35.37 L57.46 36.62 L57.29 37.87 L57.06 39.11 L56.73 40.34 L56.30 41.53 L55.81 42.70 L55.26 43.84 L54.66 44.96 L54.00 46.04 L53.29 47.09 L52.53 48.11 L51.73 49.09 L50.87 50.03 L49.98 50.92 L49.04 51.77 L48.06 52.58 L47.04 53.33 L45.99 54.04 L44.90 54.69 L43.78 55.29 L42.64 55.83 L41.47 56.32 L40.27 56.75 L39.06 57.13 L37.83 57.44 L36.59 57.69 L35.34 57.89 L34.08 58.02 L32.81 58.09 L31.54 58.10 L30.28 58.04 L29.02 57.93 L27.76 57.75 L26.51 57.52 L25.28 57.22 L24.06 56.86 L22.87 56.45 L21.69 55.98 L20.54 55.45 L19.41 54.86 L18.32 54.23 L17.25 53.54 L16.23 52.79 L15.23 52.00 L14.28 51.17 L13.37 50.28 L12.51 49.36 L11.69 48.39 L10.92 47.38 L10.19 46.34 L9.52 45.27 L8.91 44.16 L8.34 43.02 L7.83 41.86 L7.38 40.68 L6.99 39.47 L6.66 38.25 L6.39 37.01 L6.17 35.76 L6.02 34.50 L5.93 33.24 L5.90 31.97 L5.93 30.70 L6.03 29.44 L6.18 28.18 L6.40 26.93 L6.67 25.69 L7.01 24.47 L7.40 23.27 L7.86 22.08 L8.37 20.92 L8.93 19.79 L9.55 18.68 L10.23 17.61 L10.95 16.57 L11.73 15.56 L12.55 14.60 L13.42 13.67 L14.33 12.79 L15.28 11.96 L16.27 11.17 L17.30 10.43 L18.37 9.74 L19.47 9.11 L20.59 8.52 L21.75 8.00 L22.92 7.53 L24.12 7.12 L25.34 6.76 L26.57 6.47 L28.07 13.51 L27.18 13.73 L26.30 13.98 L25.43 14.28 L24.57 14.62 L23.74 15.00 L22.92 15.42 L22.13 15.88 L21.36 16.38 L20.61 16.92 L19.89 17.49 L19.20 18.09 L18.54 18.73 L17.91 19.40 L17.32 20.10 L16.76 20.82 L16.23 21.58 L15.75 22.36 L15.30 23.16 L14.89 23.98 L14.52 24.82 L14.19 25.68 L13.90 26.55 L13.66 27.43 L13.46 28.33 L13.30 29.23 L13.19 30.14 L13.12 31.06 L13.10 31.98 L13.12 32.90 L13.19 33.81 L13.30 34.72 L13.45 35.63 L13.65 36.52 L13.89 37.41 L14.17 38.28 L14.50 39.14 L14.87 39.98 L15.28 40.80 L15.72 41.61 L16.21 42.39 L16.73 43.14 L17.29 43.87 L17.88 44.57 L18.51 45.24 L19.17 45.88 L19.86 46.49 L20.58 47.06 L21.32 47.59 L22.09 48.09 L22.89 48.56 L23.70 48.98 L24.53 49.36 L25.39 49.71 L26.25 50.01 L27.13 50.26 L28.03 50.48 L28.93 50.65 L29.84 50.78 L30.75 50.86 L31.67 50.90 L32.59 50.89 L33.50 50.84 L34.42 50.74 L35.33 50.61 L36.22 50.42 L37.11 50.19 L37.99 49.93 L38.86 49.61 L39.70 49.26 L40.53 48.86 L41.34 48.43 L42.13 47.96 L42.89 47.45 L43.63 46.90 L44.34 46.32 L45.02 45.70 L45.67 45.05 L46.29 44.37 L46.87 43.67 L47.42 42.93 L47.93 42.17 L48.41 41.38 L48.84 40.58 L49.24 39.75 L49.59 38.90 L49.91 38.04 L50.23 37.18 L50.54 36.30 L50.82 35.41 L51.05 34.51 L51.23 33.59 L51.38 32.65 L51.48 31.71 L51.53 30.76 L51.54 29.80 L51.50 28.84 L51.41 27.88 L51.28 26.92 L51.10 25.96 L50.87 25.01 L50.60 24.06 L50.27 23.13 L49.91 22.20 L49.50 21.29 L49.04 20.40 L48.53 19.53 L47.99 18.67 L47.40 17.84 L46.77 17.03 L46.10 16.25 L45.38 15.50 L44.63 14.78 L43.85 14.09 L43.02 13.43 L42.17 12.81 L41.28 12.22 L40.36 11.67 L39.41 11.15 L38.41 10.75 L37.37 10.46Z" fill="url(#hag)"/><g transform="translate(27.71 9.91) rotate(-5.0)"><path d="M-7 -3.6 C-2 -5.2 4 -5.6 9 -3 L13.2 -1.4 L8.2 0.4 L12.4 2.6 C7 4.8 -2 5 -7 3.6 Z" fill="#fff" fill-opacity=".16"/><ellipse cx="4.2" cy="-1.9" rx="1.1" ry=".8" fill="#ff7650" fill-opacity=".55"/></g></svg>`;
// ===================== routing =====================
const SUBS = {
  poker: [["poker", "Overview"], ["poker-tours", "Tours"], ["poker-players", "Players"], ["poker-awards", "Awards and records"]],
  nba: [["nba", "Overview"], ["nba-standings", "Standings"], ["nba-results", "Results"], ["nba-hall", "Hall of Fame"], ["nba-banners", "Banners"], ["nba-recap", "Season Recap"], ["nba-records", "Records"], ["nba-shame", "Wall of Shame"], ["nba-trades", "Trades"], ["nba-draft", "Drafts"], ["nba-players", "Players"], ["nba-compare", "Compare"], ["nba-teams", "Teams"]],
  nfl: [["nfl", "Overview"], ["nfl-standings", "Standings"], ["nfl-results", "Results"], ["nfl-hall", "Hall of Fame"], ["nfl-banners", "Banners"], ["nfl-recap", "Season Recap"], ["nfl-records", "Records"], ["nfl-shame", "Wall of Shame"], ["nfl-trades", "Trades"], ["nfl-draft", "Drafts"], ["nfl-players", "Players"], ["nfl-compare", "Compare"], ["nfl-teams", "Teams"]],
  owners: [["owners", "Managers"], ["owners-rivals", "Rivalries"], ["owners-trophies", "Trophy room"]],
  mlb: [["mlb", "Overview"], ["mlb-standings", "Standings"], ["mlb-results", "Results"], ["mlb-hall", "Hall of Fame"], ["mlb-banners", "Banners"], ["mlb-recap", "Season Recap"], ["mlb-records", "Records"], ["mlb-shame", "Wall of Shame"], ["mlb-trades", "Trades"], ["mlb-draft", "Draft"], ["mlb-players", "Players"], ["mlb-compare", "Compare"], ["mlb-teams", "Teams"]],
};
const NAVSTACK = [];
function goBack() {
  if (NAVSTACK.length < 2) return;
  NAVSTACK.pop();
  const prev = NAVSTACK[NAVSTACK.length - 1];
  route.back = prev;
  location.hash = prev.h;
}
function route() {
  const h = (location.hash || "#home").slice(1) || "home";
  const isRerender = route.keep;
  if (!isRerender) {
    // the browser's own Back lands on an entry we have marked before: treat it like the site's Back button
    if (!route.back && history.state?.jrmn && NAVSTACK.length > 1 && NAVSTACK[NAVSTACK.length - 2].h === h) { NAVSTACK.pop(); route.back = NAVSTACK[NAVSTACK.length - 1]; }
    history.replaceState({jrmn: 1}, "");
    if (route.back) { /* arriving from the back button: stack already popped */ }
    else {
      const top = NAVSTACK[NAVSTACK.length - 1];
      if (top) { top.y = scrollY; top.open = [...document.querySelectorAll("#app details")].map((d, i) => d.open ? i : -1).filter(i => i >= 0); }
      if (!top || top.h !== h) NAVSTACK.push({h, label: ""});
      if (NAVSTACK.length > 40) NAVSTACK.shift();
    }
  }
  const sec = h.split("-")[0].replace(/^owner$/, "owners");
  { const ml = $("#miniled"); if (ml) ml.hidden = h === "home"; }
  document.querySelectorAll("#nav a").forEach(a => a.setAttribute("aria-current", a.dataset.s === sec ? "page" : "false"));
  const subs = SUBS[sec] || [];
  const subKey = /-team-/.test(h) ? sec + "-teams" : /-player-/.test(h) ? sec + "-players" : /-(calc|find|rank)\b/.test(h) ? sec + "-trades" : /-(compare|recap|trades|results)-/.test(h) ? h.split("-").slice(0, 2).join("-") : h;
  $("#subnav").innerHTML = subs.map(([k, n]) => `<a href="#${k}" ${k === subKey ? 'aria-current="page"' : ""}>${n}</a>`).join("");
  $(".sub").style.display = subs.length ? "" : "none";
  const app = $("#app");
  hideTip();
  try {
    let html;
    const m = h.match(/^(nba|nfl|mlb)(?:-(\w+))?(?:-(\w+))?(?:-(\w+))?$/);
    if (h === "home") html = home();
    else if (h.startsWith("poker")) html = poker(h.slice(6) || "overview");
    else if (m) html = league(m[1], m[2] || "overview", m[3], m[4]);
    else if (h === "owners") html = owners();
    else if (h === "owners-rivals") html = rivals();
    else if (h === "owners-trophies") html = trophyRoom();
    else if (h.startsWith("owner-")) html = ownerPage(h.slice(6));
    else if (h === "games") html = games();
    else html = home();
    app.innerHTML = html;
    (window.__after || []).forEach(f => f()); window.__after = [];
  } catch (err) {
    console.error(err);
    app.innerHTML = `<div class="wrap band"><h2>Something went wrong</h2><p class="dim">${esc(err.message)}</p></div>`;
  }
  const cur = NAVSTACK[NAVSTACK.length - 1];
  if (cur && cur.h === h) { const t = app.querySelector("h1"); cur.label = t ? t.textContent.trim().replace(/\s+/g, " ") : h; }
  const prev = NAVSTACK.length > 1 ? NAVSTACK[NAVSTACK.length - 2] : null;
  let bb = $("#backbtn");
  if (!bb) { bb = document.createElement("button"); bb.id = "backbtn"; bb.type = "button"; bb.onclick = goBack; document.body.appendChild(bb); }
  if (prev) { const lab = prev.label.length > 34 ? prev.label.slice(0, 32) + "…" : prev.label; bb.innerHTML = `<span class="ar" aria-hidden="true">←</span><span class="tx">Back${lab ? ` to <b>${esc(lab)}</b>` : ""}</span>`; bb.setAttribute("aria-label", `Back to ${prev.label || "previous page"}`); bb.hidden = false; }
  else bb.hidden = true;
  if (route.back) { const y = route.back.y || 0, ds = app.querySelectorAll("details"); (route.back.open || []).forEach(i => { if (ds[i]) ds[i].open = true; }); route.back = null; requestAnimationFrame(() => scrollTo({top: y})); }
  else if (!route.keep) scrollTo({top: 0});
  route.keep = false;
  document.querySelector("header")?.classList.remove("hide");
  markMine();
  requestAnimationFrame(() => { centerActive(); edgeFades(); setTimeout(() => edgeFades(), 400); });
}
const after = f => (window.__after = window.__after || []).push(f);
addEventListener("hashchange", route);
history.scrollRestoration = "manual";
// rerender part of a page without leaving it
const STATE = {};
function bindSelect(id, key, fn) {
  after(() => { const el = document.getElementById(id); if (el) el.onchange = () => { STATE[key] = el.value; fn(); }; });
}

// ===================== HOME =====================
function home() {
  const nba = L("nba"), nfl = L("nfl"), pk = DB.poker;
  const lead = sp => { const T = L(sp).tables[curSeason(sp)], c = L(sp).champs[curSeason(sp)]?.champ; return T.find(r => r.t === c) || T[0]; };
  // regular season: the leader; playoffs: the best record; season over: the champion
  const phaseLab = sp => { const s = esc(curSeason(sp)), n = SPORT[sp].label, ph = phase(sp); return ph === "done" ? `${n} champion · ${s}` : ph === "playoffs" ? `${n} · ${s} playoffs` : `${n} leader · ${s}`; };
  const phaseSub = sp => ({done: '<div class="lab">Regular season record</div>', playoffs: '<div class="lab">Best regular season</div>'})[phase(sp)] || "";
  const nbaL = lead("nba"), nflL = lead("nfl"), mlbL = lead("mlb");
  const tot = pokerTotals();
  const top = tot[0];
  const facts = didYouKnow();
  const champs = ["nba", "nfl", "mlb"].map(sp => { const s = L(sp).seasons.filter(x => L(sp).champs[x]?.champ).pop(); return {sp, s, t: L(sp).champs[s]?.champ}; }).filter(c => c.t);   // reigning champion of each league
  const lastTour = pk.tours[pk.tours.length - 1];
  after(() => setTimeout(() => /^#?(home)?$/.test(location.hash) && !document.querySelector("dialog[open]") && askWho(() => superBowlNews()), 700));
  return myPanel() + `
  <section class="hero band home-hero">${HOMEART}<div class="wrap">
    <p class="kick">Est. 2023 · Poker, hoops, football, baseball and games we made ourselves</p>
    <h1 class="script-logo">Jrmn</h1>
    <p style="max-width:60ch;color:var(--chalk);font-size:18px">Every tour, every trade, every box score the group has ever argued about, in one place.</p>
    <div class="tiles" style="margin-top:26px">
      <a class="tile" href="#nba" style="text-decoration:none"><div class="lab">${phaseLab("nba")}</div><div class="tm" style="margin:8px 0">${logo("nba", nbaL.t, "md")}<b>${tname("nba", nbaL.t)}</b></div><div class="num">${rec(nbaL.w, nbaL.l, nbaL.tie)}</div>${phaseSub("nba")}</a>
      <a class="tile" href="#nfl" style="text-decoration:none"><div class="lab">${phaseLab("nfl")}</div><div class="tm" style="margin:8px 0">${logo("nfl", nflL.t, "md")}<b>${tname("nfl", nflL.t)}</b></div><div class="num">${rec(nflL.w, nflL.l, nflL.tie)}</div>${phaseSub("nfl")}</a>
      <a class="tile" href="#mlb" style="text-decoration:none"><div class="lab">${phaseLab("mlb")}</div><div class="tm" style="margin:8px 0">${logo("mlb", mlbL.t, "md")}<b>${tname("mlb", mlbL.t)}</b></div><div class="num">${rec(mlbL.w, mlbL.l, mlbL.tie)}</div>${phaseSub("mlb")}</a>
      <a class="tile" href="#poker" style="text-decoration:none"><div class="lab">Poker money leader · all time</div><div style="margin:8px 0;font-weight:800;font-size:18px">${esc(top.p)}</div><div class="num">${money(top.cash)}</div></a>
      <a class="tile" href="#games" style="text-decoration:none"><div class="lab">Games shelf</div><div style="margin:8px 0;font-weight:800;font-size:18px">JRMN Fighting Championship</div><div class="num">5</div><div class="lab">games</div></a>
    </div>
  </div></section>
  ${jumbotron()}
  <section class="band alt"><div class="wrap">
    <div class="sec-h"><h2>Things you didn't know</h2><div class="controls"><button class="seg" id="fprev" aria-label="Previous fact" style="padding:6px 14px">‹</button><button class="seg" id="fnext" aria-label="Next fact" style="padding:6px 14px">›</button></div><p>Pulled from every verified score, game log and trade in league history.</p></div>
    <div class="facts" id="facts">${facts.map(f => `<a class="fact" href="${f.href}" style="text-decoration:none"><span class="s">${esc(f.where)}</span><span class="num">${esc(f.big)}</span><p>${f.text}</p></a>`).join("")}</div>
  </div></section>
  ${recapSpot()}
  <section class="band"><div class="wrap grid2">
    <div><div class="sec-h"><h2>Reigning champions</h2></div>
      <div class="grid3" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))">
      ${champs.map(c => `<a href="#${c.sp}-team-${esc(c.t)}" class="owner hchamp" style="text-align:center;justify-items:center"><div class="hc-row"><span class="hc-tro" aria-hidden="true">${realTrophy(c.sp, 62)}</span>${logo(c.sp, c.t, "lg")}</div><span class="dim small">${SPORT[c.sp].label} · ${esc(c.s)}</span><span class="who">${tname(c.sp, c.t)}</span></a>`).join("")}
      <a href="#poker-tours" class="owner hchamp" style="text-align:center;justify-items:center"><div class="hc-row"><span class="hc-tro" aria-hidden="true">${realTrophy("poker", 86)}</span></div><span class="dim small">Poker · ${esc(lastTour.name)}</span><span class="who">${esc(lastTour.medals[0])}</span></a>
      </div></div>
    <div><div class="sec-h"><h2>Explore</h2></div>
      <ul class="list">
        ${[["#nba-hall", "Basketball Hall of Fame", "Records, luck, streaks, rivalries"], ["#nfl-hall", "Football Hall of Fame", "Records, lineup IQ, streaks, rivalries"], ["#mlb-hall", "Baseball Hall of Fame", "JRMN Baseball's first season in the books"], ["#owners", "Owners", "Every manager's teams across all three leagues"], ["#poker", "Poker tour", "Bankroll race, medals, awards"], ["#nba-trades", "Trade vault", "Every deal and how it turned out"], ["#games", "Games", "The group's own games"]].map(([h, a, b], i) => `<li><span class="k">${i + 1}</span><a href="${h}" style="text-decoration:none"><b>${a}</b><small>${b}</small></a><span class="v">›</span></li>`).join("")}
      </ul></div>
  </div></section>`;
}
after(() => {});
function didYouKnow() {
  const out = [];
  for (const sp of SPORTS) {
    const D = L(sp), lab = SPORT[sp].label;
    const hi = D.records.find(r => r.id === "high").rows[0];
    out.push({where: `${lab} · ${wkLabel(hi, sp)}`, big: f1(hi.v), text: `${tname(sp, hi.t)} put up the highest score in league history, against ${tname(sp, hi.o)}.`, href: `#${sp}-hall`});
    const cl = D.records.find(r => r.id === "close").rows[0];
    out.push({where: `${lab} · ${wkLabel(cl, sp)}`, big: f1(cl.v), text: `The closest finish ever: ${tname(sp, cl.t)} beat ${tname(sp, cl.o)} by ${f1(cl.v)} points.`, href: `#${sp}-hall`});
    const s = curSeason(sp), T = D.tables[s];
    const lucky = [...T].sort((a, b) => b.luck - a.luck)[0], unlucky = [...T].sort((a, b) => a.luck - b.luck)[0];
    out.push({where: `${lab} · ${s} luck index`, big: "+" + lucky.luck.toFixed(1), text: `${tname(sp, lucky.t)} have ${lucky.luck.toFixed(1)} more wins than their scores earned. Against everyone, every week, they'd be ${rec(lucky.apw, lucky.apl, lucky.apt)}.`, href: `#${sp}-standings`});
    out.push({where: `${lab} · ${s} luck index`, big: unlucky.luck.toFixed(1), text: `${tname(sp, unlucky.t)} are the unluckiest team: ${Math.abs(unlucky.luck).toFixed(1)} fewer wins than their scores deserved.`, href: `#${sp}-standings`});
    const st = Object.entries(D.streaks).sort((a, b) => b[1].win[0] - a[1].win[0])[0];
    out.push({where: `${lab} · longest winning streak`, big: st[1].win[0], text: `${tname(sp, st[0])} once won ${st[1].win[0]} straight regular-season games${st[1].cur[0] === "W" && st[1].cur[1] === st[1].win[0] ? ", and the streak is still alive" : ""}.`, href: `#${sp}-team-${st[0]}`});
    const bg = D.best_starts[0];
    if (bg) out.push({where: `${lab} · ${bg.s} week ${bg.w}`, big: f1(bg.fp), text: `${esc(player(sp, bg.pid).n)}'s ${f1(bg.fp)}-point game is the best ever ${sp === "nba" ? "locked" : "by a starter"}, for ${tname(sp, bg.t)}.`, href: `#${sp}-hall`});
    const swap = bestSwap(sp);
    if (swap) out.push({where: `${lab} · ${s} schedule swap`, big: rec(...swap.r), text: `With ${tname(sp, swap.b)}'s schedule, ${tname(sp, swap.a)} would be ${rec(...swap.r)} instead of ${rec(...swap.act)}.`, href: `#${sp}-standings`});
  }
  const ln = L("nfl").lineup;
  if (ln) {
    const worst = Object.entries(ln).sort((a, b) => b[1].left - a[1].left)[0];
    out.push({where: "Football · both seasons", big: f0(worst[1].left), text: `${tname("nfl", worst[0])} have left ${f0(worst[1].left)} points on the bench, and their lineup choices cost them ${worst[1].cost} games.`, href: "#nfl-hall"});
  }
  const tot = pokerTotals();
  const pk = DB.poker;
  out.push({where: "Poker · all tours", big: money(tot[0].cash - tot[tot.length - 1].cash).replace("+", ""), text: `The gap between ${esc(tot[0].p)} at the top and ${esc(tot[tot.length - 1].p)} at the bottom of the all-time money list.`, href: "#poker"});
  const pr = pk.odds;
  out.push({where: `Poker · ${pr.tour}`, big: pr.lines[0][1], text: `The pre-tour favourite at ${pr.lines[0][1]} was ${esc(pr.lines[0][0])}, and ${esc(pk.tours[pk.tours.length - 1].medals[0])} took the gold.`, href: "#poker-awards"});
  // interleave sports
  out.forEach(f => { if (/Week 1\*/.test(f.where)) f.text += " *Played before the 10-start weekly pitcher cap."; });
  return out.sort((a, b) => ((a.where.length * 7) % 5) - ((b.where.length * 7) % 5));
}
function tickerRun() {
  const items = [];
  const add = (lab, txt, hot) => items.push(`<span class="led-i"><b class="led-l${hot ? " hot" : ""}">${esc(lab)}</b>${txt}</span>`);
  for (const sp of ["nba", "nfl"]) {
    const D = L(sp), lab = SPORT[sp].label.toUpperCase(), sz = curSeason(sp), G = D.grid[sz];
    const wk = Math.max(...Object.values(G).flatMap(x => Object.keys(x).map(Number))), seen = new Set();
    const W = Object.fromEntries(Object.entries(G).filter(([, x]) => x[wk]).map(([t, x]) => [t, x[wk]]));
    add(`${lab} · LIVE`, esc(D.status), true);
    const PO = ((D.playoffs || {})[sz] || []).filter(g => g.pa != null && g.pb != null), pw = Math.max(0, ...PO.map(g => g.w));
    if (pw > wk) for (const g of PO.filter(g => g.w === pw)) {
      const [w, wp, l, lp] = g.pa >= g.pb ? [g.a, g.pa, g.b, g.pb] : [g.b, g.pb, g.a, g.pa];
      add(`${lab} · WK ${pw} ${g.label.toUpperCase()}`, `${tname(sp, w)} <em>${f1(wp)}</em> · ${tname(sp, l)} <em>${f1(lp)}</em>`);
    }
    else for (const t in W) {
      if (seen.has(t) || !W[t].vs) continue; seen.add(t); seen.add(W[t].vs);
      const [w, l] = W[t].p >= W[t].o ? [t, W[t].vs] : [W[t].vs, t];
      const wp = Math.max(W[t].p, W[t].o), lp = Math.min(W[t].p, W[t].o);
      add(`${lab} · WK ${wk} FINAL`, `${tname(sp, w)} <em>${f1(wp)}</em> · ${tname(sp, l)} <em>${f1(lp)}</em>`);
    }
    if (D.live && D.live.games.length) for (const [a, ap, b, bp] of D.live.games) add(`${lab} · WK ${D.live.week} ${D.live.locked ? "LOCKED SO FAR" : "SO FAR"}`, `${tname(sp, a)} <em>${f1(ap)}</em> · ${tname(sp, b)} <em>${f1(bp)}</em>`, true);
    D.tables[sz].slice(0, 3).forEach((r, i) => add(`${lab} · ${["1ST", "2ND", "3RD"][i]}`, `${tname(sp, r.t)} <em>${rec(r.w, r.l, r.tie)}</em> · ${f1(r.avg)} a week`));
    for (const [t, st] of Object.entries(D.streaks)) if (st.cur[1] >= 3) add(`${lab} · ${st.cur[0] === "W" ? "ON FIRE" : "ICE COLD"}`, `${tname(sp, t)} have ${st.cur[0] === "W" ? "won" : "lost"} <em>${st.cur[1]}</em> straight`, st.cur[0] === "W");
    const top = Object.values(D.players).filter(p => p.team && p.l[sz] && p.l[sz].gp >= (D.min_games?.[sz] || 3)).sort((a, b) => b.l[sz].avg - a.l[sz].avg)[0];
    if (top) add(`${lab} · ${sz} PPG LEADER`, `${esc(top.n)} <em>${f1(top.l[sz].avg)}</em> for ${tname(sp, top.team)}`);
  }
  const ms = finished("mlb").pop(); if (ms) add(`BASEBALL · ${ms} CHAMPS`, `${tname("mlb", L("mlb").champs[ms].champ)} <em>🏆</em>`, true);
  const tot = pokerTotals(); add("POKER · MONEY LEADER", `${esc(tot[0].p)} <em>${money(tot[0].cash)}</em>`);
  return items.join('<span class="led-sep">★</span>');
}
function jumbotron() {
  const run = tickerRun();
  return `<section class="led-wrap" aria-label="Scoreboard ticker"><div class="wrap"><div class="led" title="Hover to pause"><div class="led-tag">JRMN<br>LIVE</div><div class="led-win"><div class="led-run"><div>${run}<span class="led-sep">★</span></div><div aria-hidden="true">${run}<span class="led-sep">★</span></div></div></div></div>
  <p class="dim small" style="margin:8px 0 0">Latest scores and streaks from the leagues in season, as of ${esc(DB.nba.generated || "the last update")}.</p></div></section>`;
}
function bestSwap(sp) {
  const D = L(sp), s = curSeason(sp), M = D.swap[s];
  let best = null;
  for (const k in M) {
    const [a, b] = k.split("|"); if (a === b) continue;
    const act = M[`${a}|${a}`], r = M[k];
    const d = r[0] - act[0];
    if (!best || d > best.d) best = {a, b, r, act, d};
  }
  return best;
}
after(() => {});

// ===================== LEAGUE =====================
function league(sp, page, arg, arg2) {
  const D = L(sp);
  if (page === "team") return teamPage(sp, arg);
  if (page === "player") return playerPage(sp, arg);
  const head = (title, sub) => `<section class="hero ${page === "overview" ? "" : "deep"} band">${ART(sp)}<div class="wrap"><p class="kick">${esc(D.name)} · ${SPORT[sp].label}${sp === "mlb" ? " on ESPN" : " dynasty"} · ${esc(D.status)}</p><h1>${title}</h1>${sub ? `<p style="color:var(--chalk);max-width:62ch">${sub}</p>` : ""}</div></section>`;
  const P = {overview: lgOverview, standings: lgStandings, results: lgResults, hall: lgHall, banners: lgBanners, records: lgRecords, shame: lgShame, trades: lgTrades, draft: lgDraft, players: lgPlayers, teams: lgTeams, compare: lgCompare, recap: lgRecap, ...(DYN(sp) ? {calc: lgCalc, find: lgFind, rank: lgRank} : {})}[page] || lgOverview;
  const html = P(sp, head, arg, arg2);
  if (sp !== "mlb" || !/Week 1\*/.test(html)) return html;
  // put the footnote right inside every section that shows the asterisk
  return html.split("</section>").map((part, k, arr) => k < arr.length - 1 && /Week 1\*/.test(part.replace(/data-tip="[^"]*"/g, "")) ? part.replace(/<\/div>\s*$/, STREAM_NOTE + "</div>") : part).join("</section>");
}
function seasonSeg(sp, key, id) {
  const D = L(sp); const cur = STATE[key] || curSeason(sp);
  after(() => document.querySelectorAll(`#${id} button`).forEach(b => b.onclick = () => { STATE[key] = b.dataset.v; route.keep = true; route(); }));
  return `<div class="seg" id="${id}" role="group" aria-label="Season">${D.seasons.map(s => `<button data-v="${s}" aria-pressed="${s === cur}">${s}</button>`).join("")}</div>`;
}

function lgOverview(sp, head) {
  const D = L(sp), s = curSeason(sp), T = D.tables[s];
  const lead = T[0];
  const hot = Object.entries(D.streaks).filter(([t]) => D.teams[t]).sort((a, b) => (b[1].cur[0] === "W") * b[1].cur[1] - (a[1].cur[0] === "W") * a[1].cur[1])[0];
  const cold = Object.entries(D.streaks).filter(([t]) => D.teams[t]).sort((a, b) => (b[1].cur[0] === "L") * b[1].cur[1] - (a[1].cur[0] === "L") * a[1].cur[1])[0];
  const champ = D.seasons.length > 1 ? D.champs[D.seasons[D.seasons.length - 2]]?.champ : null;
  const best = [...T].sort((a, b) => b.avg - a.avg)[0];
  const hl = STATE[sp + "hl"] || lead.t;
  after(() => {
    const el = $("#race");
    if (!el) return;
    const R = D.race[s];
    lineChart(el, {xs: R.weeks, series: Object.entries(R.rank).map(([t, v]) => ({id: t, name: team(sp, t).name, short: team(sp, t).name.slice(0, 16), v})),
      hl: [hl], yInvert: true, yMin: 1, yMax: T.length, fmtY: v => ord(v), xLabel: w => "Wk " + w, yLabel: "Standings place"});
    $("#racehl").onchange = e => { STATE[sp + "hl"] = e.target.value; route.keep = true; route(); };
  });
  const po = D.playoffs[s] || [];
  const done = D.champs[s]?.champ;
  const title = done ? `${tname(sp, done)} are the ${esc(s)} champions` : phase(sp) === "playoffs" ? `The ${esc(s)} playoffs` : `${tname(sp, lead.t)} lead the ${esc(s)} race`;
  const sub = done ? `${tname(sp, lead.t)} had the best regular season at ${rec(lead.w, lead.l, lead.tie)}; ${tname(sp, done)} won it all from the ${ord(D.tables[s].find(r => r.t === done).rank)} spot.` : `${phase(sp) === "playoffs" ? `${tname(sp, lead.t)} had the best regular season: ` : ""}${rec(lead.w, lead.l, lead.tie)} with ${f1(lead.pf)} points.${champ && champ !== lead.t || champ ? " " + esc(team(sp, champ).name) + " are the defending champions." : ""}`;
  return head(title, sub) + `
  <section class="band"><div class="wrap">
   <div class="tiles" style="--x:1">
     ${[["Best record", tlink(sp, lead.t), rec(lead.w, lead.l, lead.tie)], ["Highest scoring", tlink(sp, best.t), f1(best.avg) + " a week"],
        ["Hottest streak", tlink(sp, hot[0]), hot[1].cur[0] === "W" ? `${hot[1].cur[1]} straight wins` : "No streaks"], ["Coldest streak", tlink(sp, cold[0]), cold[1].cur[0] === "L" ? `${cold[1].cur[1]} straight losses` : "No streaks"]]
       .map(([a, b, c]) => `<div class="card"><div class="dim small">${a}</div><div style="margin:6px 0">${b}</div><div class="num" style="font-size:30px">${c}</div></div>`).join("")}
   </div>
  </div></section>
  ${oddsBlock(sp).replace('class="band"', 'class="band alt"')}
  ${po.length ? `<section class="band alt"><div class="wrap"><div class="sec-h"><h2>${esc(s)} playoff bracket</h2>${done ? "" : "<p>Upcoming games show no score yet.</p>"}</div>${bracket(sp, po)}</div></section>` : ""}
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>The standings race, week by week</h2><div class="controls"><label class="small dim" for="racehl">Follow</label><select id="racehl">${T.map(r => `<option value="${esc(r.t)}" ${r.t === hl ? "selected" : ""}>${tname(sp, r.t)}</option>`).join("")}</select></div><p>Every team's place in the standings after each week of ${esc(s)}. Hover for the full table that week.</p></div>
   <svg class="chart" id="race" role="img" aria-label="Standings place by week"></svg>
  </div></section>
  <section class="band alt"><div class="wrap grid2">
   <div><div class="sec-h"><h2>Standings</h2><a href="#${sp}-standings">Full table ›</a></div>${miniTable(sp, T)}</div>
   ${D.trades.length ? `<div><div class="sec-h"><h2>Latest trades</h2><a href="#${sp}-trades">All ${D.trades.length} ›</a></div><div style="display:grid;gap:12px">${D.trades.slice(0, 3).map(t => tradeCard(sp, t)).join("")}</div></div>` : `<div><div class="sec-h"><h2>Top scorers</h2><a href="#${sp}-players">All players ›</a></div>${bars(Object.values(D.players).filter(p => p.team).sort((a, b) => (b.l[s]?.tot || 0) - (a.l[s]?.tot || 0)).slice(0, 8).map(p => ({label: `<b>${esc(p.n)}</b> <span class="dim small">${esc(p.pos)}</span>`, v: p.l[s]?.tot || 0, tip: `<b>${esc(p.n)}</b>${esc(team(sp, p.team).name)} · ${f1(p.l[s]?.avg || 0)} per game`})), {fmt: f0})}<p class="note">Season fantasy points in this league’s scoring, from ESPN.</p></div>`}
  </div></section>`;
}
function miniTable(sp, T) {
  return `<div class="scroll"><table><thead><tr><th>#</th><th>Team</th><th class="r">Record</th><th class="r">Points</th></tr></thead><tbody>${T.map(r => `<tr><td class="num">${r.rank}</td><td class="name">${tlink(sp, r.t)}</td><td class="r"><b>${rec(r.w, r.l, r.tie)}</b></td><td class="r">${f1(r.pf)}</td></tr>`).join("")}</tbody></table></div>`;
}
function bracket(sp, games) {
  if (!games.length) return "";
  const s = games[0].s, T = (L(sp).tables || {})[s] || [];
  const seed = t => "";
  // baseball's saved files only label the final, so work back from it: who beat whom to get there
  if (!games.some(g => /semi/i.test(g.label))) {
    const fin = games.find(g => /champ/i.test(g.label)), back = (ts, w) => games.filter(g => g.w === w && ts.includes(g.win) && !/third|fifth/i.test(g.label));
    if (fin) { const se = back([fin.a, fin.b], fin.w - 1), qu = back(se.flatMap(g => [g.a, g.b]), fin.w - 2); games = games.map(g => se.includes(g) ? {...g, label: "Semifinal"} : qu.includes(g) ? {...g, label: "Quarterfinal"} : /^playoffs?$/i.test(g.label) ? {...g, label: "Consolation"} : g); }
  }
  const isQ = g => /quarter/i.test(g.label), isS = g => /semi/i.test(g.label), isF = g => /champ/i.test(g.label);
  const Q = games.filter(isQ), S = games.filter(isS), F = games.filter(isF), P = games.filter(g => !isQ(g) && !isS(g) && !isF(g));
  const side = (t, p, g) => {
    const done = g && g.win != null, won = done && g.win === t, lost = done && g.win !== t;
    return `<div class="bx-row ${won ? "w" : ""} ${lost ? "l" : ""}">${t ? `<span class="bx-seed">${seed(t) ?? ""}</span>${logo(sp, t)}<span class="bx-nm">${tname(sp, t)}</span><span class="bx-sc">${p == null ? "" : f1(p)}</span>` : `<span class="bx-nm dim" style="grid-column:1/-1">${p}</span>`}</div>`;
  };
  const card = (g, tag) => `<div class="bx-m">${tag ? `<div class="bx-tag">${tag}</div>` : ""}${side(g.a, g.pa, g)}${side(g.b, g.pb, g)}${g.win == null ? `<div class="bx-st">Week ${g.w} · upcoming</div>` : `<div class="bx-st">Week ${g.w} · final</div>`}</div>`;
  const tbd = (a, b, w, tag) => `<div class="bx-m tbd">${tag ? `<div class="bx-tag">${tag}</div>` : ""}${side(a ? a : null, a ? null : "Winner of semifinal 1")}${side(b ? b : null, b ? null : "Winner of semifinal 2")}<div class="bx-st">Week ${w} · to be decided</div></div>`;
  const wait = Q.length && !F.length && S.length < 2 && sp !== "mlb" ? (L(sp).waiting?.[s] || []).filter(x => !S.some(g => [g.a, g.b].includes(x.t))) : [];   // bye teams whose opponent isn't known yet
  const bye = t => `<div class="bx-m bye">${side(t, null)}<div class="bx-st">First-round bye</div></div>`;
  const cols = [];
  if (Q.length || S.length) {
    // pair each semifinal with the quarterfinal that feeds it
    const used = new Set();
    const slots = S.map(sg => {
      const q = Q.find(q => !used.has(q) && (q.win ? [sg.a, sg.b].includes(q.win) : false)) || Q.find(q => !used.has(q) && [q.a, q.b].some(t => [sg.a, sg.b].includes(t)));
      if (q) used.add(q);
      const byeT = q ? [sg.a, sg.b].find(t => ![q.a, q.b].includes(t)) : null;
      return {sg, q, byeT};
    });
    Q.filter(q => !used.has(q)).forEach(q => slots.push({sg: null, q, byeT: null}));
    if (Q.length) cols.push({h: `Quarterfinals · week ${Q[0].w}`, items: slots.map(x => `<div class="bx-pair">${x.byeT ? bye(x.byeT) : ""}${x.q ? card(x.q) : ""}</div>`)});
    const sw0 = S[0]?.w || wait[0]?.w;
    if (sw0) cols.push({h: `Semifinals · week ${sw0}`, items: [...slots.filter(x => x.sg).map(x => `<div class="bx-pair">${card(x.sg)}</div>`), ...wait.map(x => `<div class="bx-pair"><div class="bx-m tbd">${side(x.t, null)}${side(null, "Quarterfinal winner")}<div class="bx-st">Week ${x.w} · to be decided</div></div></div>`)]});
    const fw = F[0] ? F[0].w : sw0 ? sw0 + 1 : Q[0].w + 2;
    const sw = S.map(g => g.win);
    cols.push({h: `Championship · week ${fw}`, items: [`<div class="bx-pair">${F[0] ? card(F[0], "🏆 Title game") : tbd(sw[0], sw[1], fw, "🏆 Title game")}</div>`]});
  }
  return `<div class="bx">${cols.map((c, k) => `<div class="bx-col ${k < cols.length - 1 ? "fwd" : "last"} ${k === cols.length - 2 && c.items.length === 2 ? "join" : ""}"><div class="bx-h">${c.h}</div><div class="bx-items">${c.items.join("")}</div></div>`).join("")}</div>
   ${P.length ? `<div class="bx-place"><div class="bx-h">Placement games</div><div class="bx-pl">${P.map(g => card(g, esc(g.label))).join("")}</div></div>` : ""}
   <p class="small dim" style="margin-top:8px">Winners move right along the tree. Teams with a first-round bye go straight to the semifinals.</p>`;
}

function lgStandings(sp, head) {
  const D = L(sp), s = STATE[sp + "st"] || curSeason(sp), T = D.tables[s];
  const sortKey = STATE[sp + "sort"] || "rank";
  const rows = [...T].sort((a, b) => sortKey === "rank" ? a.rank - b.rank : sortKey === "luck" ? b.luck - a.luck : sortKey === "ap" ? (b.apw - a.apw) : b[sortKey] - a[sortKey]);
  after(() => document.querySelectorAll("#stt th button").forEach(b => b.onclick = () => { STATE[sp + "sort"] = b.dataset.k; route.keep = true; route(); }));
  const sw = D.swap[s], tms = T.map(r => r.t);
  const maxW = Math.max(...Object.values(sw).map(v => v[0]));
  const minW = Math.min(...Object.values(sw).map(v => v[0]));
  const luck = [...T].sort((a, b) => b.luck - a.luck);
  const col = (k, n) => `<th class="r"><button data-k="${k}" aria-pressed="${sortKey === k}">${n}${sortKey === k ? " ↓" : ""}</button></th>`;
  return head(`${esc(s)} standings`, "Sort by any column. All-play is each team's record if it played every other team every week, which strips out schedule luck.") + `
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>Table</h2>${seasonSeg(sp, sp + "st", "stseg")}</div>
   <div class="scroll"><table id="stt"><thead><tr><th><button data-k="rank">#</button></th><th>Team</th>${col("w", "Record")}${col("pf", "Points for")}${col("pa", "Against")}${col("avg", "Per week")}${col("ap", "All-play")}${col("luck", "Luck")}${col("hi", "Top score weeks")}${col("sd", "Swing")}</tr></thead>
   <tbody>${rows.map(r => `<tr><td class="num">${r.rank}</td><td class="name">${tlink(sp, r.t)}</td><td class="r"><b>${rec(r.w, r.l, r.tie)}</b></td><td class="r">${f1(r.pf)}</td><td class="r">${f1(r.pa)}</td><td class="r">${f1(r.avg)}</td><td class="r">${rec(r.apw, r.apl, r.apt)}</td><td class="r" style="color:${r.luck >= 0 ? "var(--hi)" : "var(--loss)"};font-weight:700">${r.luck >= 0 ? "+" : ""}${r.luck.toFixed(1)}</td><td class="r">${r.hi}</td><td class="r">±${f1(r.sd)}</td></tr>`).join("")}</tbody></table></div>
   <p class="note">Luck is actual wins minus the wins a team's scores would earn on average (its all-play win rate times games played). Swing is how far a team's weekly score typically moves from its average.</p>
  </div></section>
  <section class="band alt"><div class="wrap grid2">
   <div><div class="sec-h"><h2>Luck index</h2><p>Wins above or below what the scores earned.</p></div>
   ${bars(luck.map(r => ({label: tlink(sp, r.t), v: r.luck, tip: `<b>${tname(sp, r.t)}</b>Actual ${rec(r.w, r.l, r.tie)} · all-play ${rec(r.apw, r.apl, r.apt)}<br>Expected wins ${r.exp.toFixed(1)}`})), {fmt: v => (v >= 0 ? "+" : "") + v.toFixed(1), diverging: true})}</div>
   <div><div class="sec-h"><h2>Points against</h2><p>Who drew the toughest opponents.</p></div>
   ${bars([...T].sort((a, b) => b.pa - a.pa).map(r => ({label: tlink(sp, r.t), v: r.pa, tip: `<b>${tname(sp, r.t)}</b>${f1(r.pa)} points scored against them`})), {fmt: f0})}</div>
  </div></section>
  ${s === curSeason(sp) ? oddsBlock(sp, true) : ""}
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>Schedule swap</h2><p>Each row is a team; each column is another team's schedule. The cell is the record the row team would have with that schedule. The diagonal is the real record. Hover a cell.</p></div>
   <div class="scroll"><div class="heat" style="grid-template-columns:minmax(150px,1.6fr) repeat(${tms.length},minmax(48px,1fr));min-width:${150 + tms.length * 52}px">
    <div class="h">Team ↓ · schedule of →</div>${tms.map(t => `<div class="h" style="justify-content:center" data-tip="${esc(team(sp, t).name)}">${logo(sp, t)}</div>`).join("")}
    ${tms.map(a => `<div class="h rh">${logo(sp, a)}<span>${tname(sp, a)}</span></div>` + tms.map(b => {
      const r = sw[`${a}|${b}`], v = (r[0] - minW) / (maxW - minW || 1);
      return `<div class="c" tabindex="0" style="background:${ramp(v)};color:${cellInk(v)};${a === b ? "outline:2px solid var(--ink);outline-offset:-2px" : ""}" data-tip="<b>${esc(team(sp, a).name)}</b>${a === b ? "Actual record" : "With " + esc(team(sp, b).name) + "'s schedule"}: ${rec(...r)}">${rec(...r)}</div>`;
    }).join("")).join("")}
   </div></div>${rampLegend("Fewer wins", "More wins")}
  </div></section>`;
}

function lgResults(sp, head, yr, wkArg) {
  if (!route.keep && L(sp).grid[yr]) { STATE[sp + "rs"] = yr; STATE[sp + "wk"] = wkArg; if (!route.back) after(() => setTimeout(() => $("#wkcards")?.scrollIntoView(), 60)); }
  const D = L(sp), s = STATE[sp + "rs"] || curSeason(sp), G = D.grid[s];
  const tms = D.tables[s].map(r => r.t);
  const weeks = D.race[s].weeks;
  const all = tms.flatMap(t => weeks.map(w => G[t][w]?.p).filter(v => v != null));
  const lo = Math.min(...all), hi = Math.max(...all);
  const wk = +(STATE[sp + "wk"] || weeks[weeks.length - 1]);
  after(() => {
    const sel = $("#wksel"); if (sel) sel.onchange = e => { STATE[sp + "wk"] = e.target.value; route.keep = true; route(); };
    document.querySelectorAll("#rgrid .c[data-w]").forEach(c => c.onclick = () => { STATE[sp + "wk"] = c.dataset.w; route.keep = true; route(); setTimeout(() => $("#wkcards")?.scrollIntoView({behavior: "smooth"}), 30); });
  });
  const seen = new Set();
  const games = tms.filter(t => G[t][wk]).map(t => { const g = G[t][wk]; if (seen.has(t)) return null; seen.add(t); seen.add(g.vs); return [t, g]; }).filter(Boolean)
    .sort((a, b) => Math.max(b[1].p, b[1].o) - Math.max(a[1].p, a[1].o));
  return head(`${esc(s)} results`, "Every regular-season score, colored by how big it was. A coral line under a score marks a loss. Click a cell to open that week.") + `
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>Score grid</h2>${seasonSeg(sp, sp + "rs", "rsseg")}</div>
   <div class="scroll"><div class="heat" id="rgrid" style="grid-template-columns:minmax(150px,1.6fr) repeat(${weeks.length},minmax(46px,1fr));min-width:${150 + weeks.length * 50}px">
    <div class="h">Team</div>${weeks.map(w => `<div class="h" style="justify-content:center">${w}</div>`).join("")}
    ${tms.map(t => `<div class="h rh">${logo(sp, t)}<span>${tname(sp, t)}</span></div>` + weeks.map(w => {
      const g = G[t][w]; if (!g) return `<div class="c"></div>`;
      const v = (g.p - lo) / (hi - lo || 1);
      return `<div class="c ${g.r}" tabindex="0" data-w="${w}" style="background:${ramp(v)};color:${cellInk(v)};cursor:pointer" data-tip="<b>Week ${w}: ${g.r === "W" ? "Won" : g.r === "L" ? "Lost" : "Tied"}</b>${esc(team(sp, t).name)} ${f1(g.p)}<br>${esc(team(sp, g.vs).name)} ${f1(g.o)}">${Math.round(g.p)}</div>`;
    }).join("")).join("")}
   </div></div>${rampLegend(f0(lo) + " pts", f0(hi) + " pts")}
  </div></section>
  <section class="band alt" id="wkcards"><div class="wrap">
   <div class="sec-h"><h2>Week ${wk}${streamEra(sp, s, wk) ? "*" : ""} matchups</h2><div class="controls"><label class="small dim" for="wksel">Week</label><select id="wksel">${weeks.map(w => `<option ${w === wk ? "selected" : ""}>${w}</option>`).join("")}</select></div></div>
   <div class="grid3">${games.map(([t, g]) => {
     const [wT, wP, lT, lP] = g.p >= g.o ? [t, g.p, g.vs, g.o] : [g.vs, g.o, t, g.p];
     return `<div class="bracket"><div class="m"><div class="lb gm-lb"><span>${g.p === g.o ? "Tie" : "Won by " + f1(Math.abs(g.p - g.o))}</span>${shareBtn(`game|${sp}|${s}|${wk}|${t}`, "Share this result")}</div><div class="row w">${tlink(sp, wT)}<span class="num">${f1(wP)}</span></div><div class="row">${tlink(sp, lT)}<span class="num">${f1(lP)}</span></div></div></div>`;
   }).join("")}</div>
  </div></section>
  ${(D.playoffs[s] || []).length ? `<section class="band"><div class="wrap"><div class="sec-h"><h2>${esc(s)} playoffs</h2></div>${bracket(sp, D.playoffs[s])}</div></section>` : ""}`;
}

// ===================== BANNERS =====================
// One hanging banner per champion, oldest to newest, always centered. Each is painted once, then redrawn every frame in thin
// columns stretched by a travelling wave: still at the rod, moving most at the bottom edge.
const BN = {w: 300, h: 560, pad: 26};   // banner size, and spare room below for the wave
function lgBanners(sp, head) {
  const D = L(sp), won = D.seasons.filter(s => D.champs[s]?.champ);
  const list = won.map(s => {
    const c = D.champs[s], T = team(sp, c.champ), g = (D.playoffs[s] || []).find(x => x.label === "Championship");
    const mine = g && g.pa != null ? (g.a === c.champ ? [g.pa, g.pb] : [g.pb, g.pa]) : null;
    return {sp, s, t: c.champ, name: T.name, owner: T.owner, logo: T.logo, colors: T.colors || ["#2a1068", "#d9b45a"], mvp: c.mvp, score: mine, foe: c.runner ? team(sp, c.runner).name : ""};
  });
  after(() => hangBanners(list));
  const say = b => `${b.s} ${SPORT[sp].label} champion: ${b.name}, owned by ${b.owner}.${b.score ? ` Won the final ${f1(b.score[0])} to ${f1(b.score[1])} over ${b.foe}.` : ""}${b.mvp ? ` Finals MVP: ${b.mvp.n}, ${f1(b.mvp.fp)} points.` : ""}`;
  return head("Banners", "Win the league and your banner goes up here for good. Finals MVP is the champion's top scorer in the championship week.") + `
  <section class="rafters"><div class="wrap"><div class="bn-row">${list.map((b, i) => `<a class="bn" href="#${sp}-team-${esc(b.t)}" aria-label="${esc(say(b))}"><span class="bn-lamp" aria-hidden="true"></span><span class="bn-rod" aria-hidden="true"></span><canvas data-bn="${i}" aria-hidden="true"></canvas></a>`).join("")}</div></div><div class="bn-rail" aria-hidden="true"></div></section>`;
}
function paintBanner(b, img, k) {
  const {w: W, h: H} = BN, c = document.createElement("canvas");
  c.width = W * k; c.height = H * k;
  const x = c.getContext("2d"), [cloth, acc] = b.colors, pale = "#fff8e8";
  x.scale(k, k);
  const shape = d => { x.beginPath(); x.moveTo(d, d ? d : 0); x.lineTo(W - d, d ? d : 0); x.lineTo(W - d, H - 74 - d * .45); x.lineTo(W / 2, H - d * 1.12); x.lineTo(d, H - 74 - d * .45); x.closePath(); };
  shape(0); x.save(); x.clip();
  x.fillStyle = cloth; x.fillRect(0, 0, W, H);
  // accent field across the top with a curved lower edge
  x.fillStyle = acc; x.beginPath(); x.moveTo(0, 0); x.lineTo(W, 0); x.lineTo(W, 168); x.quadraticCurveTo(W / 2, 214, 0, 168); x.closePath(); x.fill();
  x.strokeStyle = pale; x.lineWidth = 2.5; x.beginPath(); x.moveTo(0, 172); x.quadraticCurveTo(W / 2, 218, W, 172); x.stroke();
  // woven texture: upright threads only. The wave stretches the cloth up and down, which makes thin level threads flicker as stripes
  x.globalAlpha = .06; x.fillStyle = "#fff"; for (let i = 0; i < W; i += 3) x.fillRect(i, 0, 1, H);
  x.globalAlpha = 1;
  x.restore();
  x.strokeStyle = acc; x.lineWidth = 7; x.lineJoin = "miter"; shape(3.5); x.stroke();
  x.strokeStyle = pale; x.globalAlpha = .75; x.lineWidth = 1.2; shape(11); x.stroke(); x.globalAlpha = 1;
  // soft shadow under the rod, over the trim and with no hard edge (a hard one showed as a line that came and went)
  const rod = x.createLinearGradient(0, 0, 0, 26); rod.addColorStop(0, "rgba(0,0,0,.34)"); rod.addColorStop(1, "rgba(0,0,0,0)"); x.save(); shape(0); x.clip(); x.fillStyle = rod; x.fillRect(0, 0, W, 26); x.restore();
  x.textAlign = "center"; x.textBaseline = "alphabetic";
  const mid = W / 2;
  const line = (t, y, size, color, o = {}) => {                         // one line, shrunk to fit
    const max = o.max || W - 44; let z = size;
    const font = () => { x.font = `${o.wt || 700} ${z}px ${o.ff || "Cinzel, Georgia, serif"}`; };
    if ("letterSpacing" in x) x.letterSpacing = (o.ls || 0) + "px";
    font(); while (z > 9 && x.measureText(t).width > max) { z -= .5; font(); }
    x.fillStyle = color; x.fillText(t, mid + (o.ls || 0) / 2, y);
    if ("letterSpacing" in x) x.letterSpacing = "0px";
  };
  const split = (t, size, max) => {                                      // two balanced lines when one would be too small
    x.font = `800 ${size}px Cinzel, Georgia, serif`;
    const ws = t.split(" "); if (x.measureText(t).width <= max || ws.length < 2) return [t];
    let best = null;
    for (let i = 1; i < ws.length; i++) { const p = [ws.slice(0, i).join(" "), ws.slice(i).join(" ")], m = Math.max(...p.map(q => x.measureText(q).width)); if (!best || m < best.m) best = {p, m}; }
    return best.p;
  };
  line(`JRMN ${SPORT[b.sp].label}`.toUpperCase(), 37, 15, cloth, {ls: 2});
  line(b.s, 93, 62, cloth, {wt: 800});
  line("CHAMPIONS", 118, 19, cloth, {wt: 800, ls: 4});
  // logo medallion on the seam
  const cy = 186, r = 54;
  x.save(); x.shadowColor = "rgba(0,0,0,.45)"; x.shadowBlur = 10 * k; x.shadowOffsetY = 3 * k; x.fillStyle = pale; x.beginPath(); x.arc(mid, cy, r + 5, 0, 7); x.fill(); x.restore();
  x.save(); x.beginPath(); x.arc(mid, cy, r, 0, 7); x.clip();
  if (img) { x.fillStyle = "#fff"; x.fillRect(mid - r, cy - r, r * 2, r * 2); x.imageSmoothingQuality = "high"; x.drawImage(img, mid - r, cy - r, r * 2, r * 2); }
  else { x.fillStyle = cloth; x.fillRect(mid - r, cy - r, r * 2, r * 2); line(initials(b.name), cy + 14, 40, acc, {wt: 800}); }
  x.restore();
  const rule = y => { x.strokeStyle = acc; x.lineWidth = 1.4; x.beginPath(); x.moveTo(46, y); x.lineTo(mid - 14, y); x.moveTo(mid + 14, y); x.lineTo(W - 46, y); x.stroke(); x.fillStyle = acc; x.beginPath(); x.moveTo(mid, y - 5); x.lineTo(mid + 5, y); x.lineTo(mid, y + 5); x.lineTo(mid - 5, y); x.closePath(); x.fill(); };
  const sans = "'DM Sans', system-ui, sans-serif";
  const nm = split(b.name.toUpperCase(), 25, W - 44);
  if (nm.length === 1) line(nm[0], 291, 27, pale, {wt: 800}); else nm.forEach((t, i) => line(t, 278 + i * 27, 25, pale, {wt: 800}));
  line(b.owner, 329, 16.5, acc, {wt: 700, ff: sans});
  rule(348);
  if (b.score) {
    line(`${f1(b.score[0])} – ${f1(b.score[1])}`, 382, 28, acc, {ff: "Anton, Impact, sans-serif", wt: 400, ls: 1});
    line(`def. ${b.foe}`, 402, 14, pale, {wt: 600, ff: sans});
  }
  if (b.mvp) {
    rule(420);
    line("FINALS MVP", 443, 14, acc, {wt: 800, ls: 3});
    line(b.mvp.n, 466, 20, pale, {wt: 700, max: W - 48});
    line(`${f1(b.mvp.fp)} points`, 486, 14, acc, {wt: 700, ff: sans});
  }
  x.fillStyle = acc; x.beginPath();                                       // star in the point
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 4.4 : 11; x[i ? "lineTo" : "moveTo"](mid + q * Math.cos(a), 514 + q * Math.sin(a)); }
  x.fill();
  return c;
}
async function hangBanners(list) {
  const cv = [...document.querySelectorAll("canvas[data-bn]")];
  if (!cv.length) return;
  const k = (window.devicePixelRatio || 1) > 1.5 ? 2 : 1.5, {w: W, h: H, pad} = BN;
  cv.forEach(c => { c.width = W * k; c.height = (H + pad) * k; });
  const wait = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]).catch(() => null);
  const pic = src => new Promise(r => { if (!src) return r(null); const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
  if (document.fonts) await wait(Promise.all(["700 20px Cinzel", "800 20px Cinzel", "400 20px Anton", "600 14px 'DM Sans'", "700 14px 'DM Sans'"].map(f => document.fonts.load(f))), 3000);
  const art = await Promise.all(list.map(async b => paintBanner(b, await wait(pic(b.logo), 6000), k)));
  const top = 24 * k;                                                     // the strip at the rod hangs still, so its thin trim line never shimmers
  const N = 150, sw = W * k / N;                                          // 2px columns (whole device pixels, so no seams)
  const SH = 48, sc = document.createElement("canvas"); sc.width = N; sc.height = SH;
  const sx = sc.getContext("2d"), shade = sx.createImageData(N, SH);
  const draw = (c, a, i, t) => {
    const x = c.getContext("2d"), f = i * 1.7;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "source-over"; x.clearRect(0, 0, c.width, c.height);
    const wave = u => Math.sin(u * 6.2 - t * 1.15 + f) * 8 + Math.sin(u * 3.1 - t * .7 + f * 2) * 6;
    for (let n = 0; n < N; n++) { const o = n < N - 1 ? sw + 1 : sw; x.drawImage(a, n * sw, 0, o, top, n * sw, 0, o, top); x.drawImage(a, n * sw, top, o, H * k - top, n * sw, top, o, H * k - top + wave(n / N) * k); }   // 1px overlap: no gaps between columns on any graphics card
    // folds: light and shade follow the slope of the wave. Worked out as one small picture and laid over the cloth in a single draw:
    // iPhones sometimes painted a column solid white when each column was filled on its own with an almost invisible gradient
    const px = shade.data;
    for (let n = 0; n < N; n++) {
      const d = (wave((n + 1) / N) - wave((n - 1) / N)) * N / 2 / 68;      // -1..1
      const v = d > 0 ? 0 : 255, m = Math.min(.42, Math.abs(d) * (d > 0 ? .4 : .2)) * 255;
      for (let r = 0; r < SH; r++) { const q = (r * N + n) * 4; px[q] = px[q + 1] = px[q + 2] = v; px[q + 3] = m * (.05 + .95 * r / (SH - 1)); }
    }
    sx.putImageData(shade, 0, 0);
    x.globalCompositeOperation = "source-atop"; x.drawImage(sc, 0, 0, N, SH, 0, 0, c.width, c.height); x.globalCompositeOperation = "source-over";
  };
  const still = matchMedia("(prefers-reduced-motion:reduce)").matches;
  const seen = new Set(cv);
  if (window.IntersectionObserver && !still) { const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? seen.add(e.target) : seen.delete(e.target))); cv.forEach(c => io.observe(c)); }
  let last = 0;
  const tick = now => {
    if (!cv[0].isConnected) return;                                       // left the page: stop
    if (now - last > 30) { last = now; cv.forEach((c, i) => seen.has(c) && draw(c, art[i], i, now / 1000)); }
    requestAnimationFrame(tick);
  };
  if (still) cv.forEach((c, i) => draw(c, art[i], i, 1)); else requestAnimationFrame(tick);
}

function lgHall(sp, head) {
  const D = L(sp);
  const cur = STATE[sp + "rec"] || "high";
  const R = D.records.find(r => r.id === cur) || D.records[0];
  after(() => document.querySelectorAll("#recseg button").forEach(b => b.onclick = () => { STATE[sp + "rec"] = b.dataset.v; route.keep = true; route(); }));
  const champs = D.seasons.map(s => ({s, c: D.champs[s]})).filter(x => x.c.champ);
  const AT = D.alltime.filter(a => a.n);
  const tms = AT.map(a => a.t);
  const h2h = D.h2h;
  const streakW = Object.entries(D.streaks).filter(([t]) => D.teams[t]).sort((a, b) => b[1].win[0] - a[1].win[0]).slice(0, 5);
  const streakL = Object.entries(D.streaks).filter(([t]) => D.teams[t]).sort((a, b) => b[1].loss[0] - a[1].loss[0]).slice(0, 5);
  const hiW = AT.map(a => ({t: a.t, v: a.hi})).sort((a, b) => b.v - a.v);
  const sdList = D.tables[curSeason(sp)].slice().sort((a, b) => a.sd - b.sd);
  const recRow = (x, i) => {
    const val = R.fmt === "margin" ? f1(x.v) : f1(x.v);
    const sub = R.id === "shootout" ? `${esc(team(sp, x.t).name)} ${f1(x.tv)}, ${esc(team(sp, x.o).name)} ${f1(x.ov)}` : R.fmt === "margin" ? `${f1(x.tv)} to ${f1(x.ov)} vs ${esc(team(sp, x.o).name)}` : `vs ${esc(team(sp, x.o).name)} (${f1(x.ov)})`;
    return `<li><span class="k">${i + 1}</span><div>${tlink(sp, x.t)}<small>${sub} · ${esc(wkLabel(x, sp))}${x.po ? ' <span class="tag po">Playoffs</span>' : ""}</small></div><span class="v">${val}</span></li>`;
  };
  const efficiency = D.lineup ? Object.entries(D.lineup).sort((a, b) => b[1].pct - a[1].pct) : null;
  return head("Hall of Fame", "The records, rivalries and oddities of league history. Everything here is rebuilt from verified weekly finals; player numbers come from game logs.") + `
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>Champions</h2></div>
   <div class="grid3">${champs.map(x => `<div class="owner champcard" style="background:var(--lane);color:#fff;border:0"><div class="cc-prize" aria-hidden="true">${realTrophy(sp, 104)}</div><span class="small" style="color:var(--chalk)">${esc(x.s)} champion</span><div class="tm">${logo(sp, x.c.champ, "lg")}<a href="#${sp}-team-${esc(x.c.champ)}" class="who" style="text-decoration:none">${tname(sp, x.c.champ)}</a></div><span class="small" style="color:var(--chalk)">Runner-up: ${tname(sp, x.c.runner)}${x.c.third && sp === "mlb" ? " · Third: " + tname(sp, x.c.third) : ""}</span></div>`).join("")}
   ${D.seasons.filter(s => !D.champs[s].champ).map(s => `<div class="owner champcard tbd"><div class="cc-prize" aria-hidden="true">${realTrophy(sp, 104)}</div><span class="small dim">${esc(s)} champion</span><span class="who">To be decided</span><span class="small dim">${(D.playoffs[s] || []).length ? "Playoffs under way" : "Regular season under way"}</span></div>`).join("")}</div>
  </div></section>
  <section class="band alt"><div class="wrap">
   <div class="sec-h"><h2>Record book</h2><div class="seg chips" id="recseg" role="group" aria-label="Record">${D.records.filter(r => r.rows.length).map(r => `<button data-v="${r.id}" aria-pressed="${r.id === R.id}">${esc(r.title)}</button>`).join("")}</div></div>
   <ul class="list" style="max-width:820px">${R.rows.map(recRow).join("")}</ul>
   ${R.id === "low" || R.id === "blowout" ? `<p class="note">Lowest scores and blowouts skip weeks where a team scored under half that week's average, since an unset lineup is not a real game.</p>` : ""}
  </div></section>
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>All-time table</h2><p>Regular season across ${D.seasons.join(" and ")}, plus playoff record and titles.</p></div>
   <div class="scroll"><table><thead><tr><th>Team</th><th class="r">Record</th><th class="r">Win %</th><th class="r">Points</th><th class="r">Per week</th><th class="r">Top score weeks</th><th class="r">Playoffs</th><th class="r">Titles</th></tr></thead>
   <tbody>${AT.map(a => `<tr><td class="name">${tlink(sp, a.t)}</td><td class="r"><b>${rec(a.w, a.l, a.tie)}</b></td><td class="r">${(a.pct * 100).toFixed(1)}%</td><td class="r">${f0(a.pf)}</td><td class="r">${f1(a.avg)}</td><td class="r">${a.hi}</td><td class="r">${a.po ? rec(a.pow, a.pol) : "–"}</td><td class="r">${a.titles ? "🏆".repeat(0) + `<b>${a.titles}</b>` : "0"}</td></tr>`).join("")}</tbody></table></div>
  </div></section>
  <section class="band alt"><div class="wrap">
   <div class="sec-h"><h2>Head to head</h2><p>All-time record of the row team against the column team, regular season and playoffs. Hover a cell.</p></div>
   <div class="scroll"><div class="heat" style="grid-template-columns:minmax(150px,1.6fr) repeat(${tms.length},minmax(48px,1fr));min-width:${150 + tms.length * 52}px">
    <div class="h">Team ↓ · vs →</div>${tms.map(t => `<div class="h" style="justify-content:center" data-tip="${esc(team(sp, t).name)}">${logo(sp, t)}</div>`).join("")}
    ${tms.map(a => `<div class="h rh">${logo(sp, a)}<span>${tname(sp, a)}</span></div>` + tms.map(b => {
      if (a === b) return `<div class="c" style="background:var(--bg2)"></div>`;
      const r = h2h[`${a}|${b}`] || [0, 0, 0], n = r[0] + r[1] + r[2];
      const v = n ? (r[0] + r[2] / 2) / n : .5;
      return `<div class="c" tabindex="0" style="background:${ramp(v)};color:${cellInk(v)}" data-tip="<b>${esc(team(sp, a).name)} vs ${esc(team(sp, b).name)}</b>${rec(...r)} all time">${n ? r[0] + "-" + r[1] : "–"}</div>`;
    }).join("")).join("")}
   </div></div>${rampLegend("Losing record", "Winning record")}
  </div></section>
  <section class="band"><div class="wrap grid2">
   ${D.best_starts.length ? `<div><div class="sec-h"><h2>${sp === "nba" ? "Best locked games" : "Best starting performances"}</h2><p>${sp === "nba" ? "Biggest single games that counted for a team, from locked games that add up exactly to the official scores." : "Biggest single scores by a player in a starting lineup."}</p></div>
   <ul class="list">${D.best_starts.slice(0, 10).map((x, i) => `<li><span class="k">${i + 1}</span><div><b>${esc(player(sp, x.pid).n)}</b> <span class="dim small">${esc(player(sp, x.pid).pos)}</span><small>for ${esc(team(sp, x.t).name)} · ${esc(x.s)} week ${x.w}${x.date ? " · " + esc(x.date) : ""}</small></div><span class="v">${f1(x.fp)}</span></li>`).join("")}</ul></div>` : `<div><div class="sec-h"><h2>Biggest weeks of the season</h2><p>The best weekly team scores.</p></div>${bars(D.records.find(r => r.id === "high").rows.slice(0, 8).map(x => ({label: tlink(sp, x.t), v: x.v, tip: `<b>${esc(team(sp, x.t).name)}</b>${esc(wkLabel(x, sp))} vs ${esc(team(sp, x.o).name)}`})), {fmt: f1})}</div>`}
   <div><div class="sec-h"><h2>Streaks</h2><p>Regular season, carried across seasons.</p></div>
   <h3 style="margin:6px 0">Longest winning streaks</h3>
   ${bars(streakW.map(([t, v]) => ({label: tlink(sp, t), v: v.win[0], tip: `<b>${esc(team(sp, t).name)}</b>${v.win[0]} wins from ${v.win[1][0]} week ${v.win[1][1]} to ${v.win[2][0]} week ${v.win[2][1]}`})), {fmt: v => v})}
   <h3 style="margin:18px 0 6px">Longest losing streaks</h3>
   ${bars(streakL.map(([t, v]) => ({label: tlink(sp, t), v: v.loss[0], tip: `<b>${esc(team(sp, t).name)}</b>${v.loss[0]} losses from ${v.loss[1][0]} week ${v.loss[1][1]} to ${v.loss[2][0]} week ${v.loss[2][1]}`})), {fmt: v => v})}
   </div>
  </div></section>
  ${efficiency ? `<section class="band alt"><div class="wrap grid2">
   <div><div class="sec-h"><h2>Lineup IQ</h2><p>Points each team started, as a share of the best lineup it could have set from its own roster, regular season, both years.</p></div>
   ${bars(efficiency.map(([t, e]) => ({label: tlink(sp, t), v: e.pct, tip: `<b>${esc(team(sp, t).name)}</b>${f0(e.act)} of a possible ${f0(e.opt)}<br>${f0(e.left)} points left on the bench`})), {fmt: v => v.toFixed(1) + "%", max: 100})}</div>
   <div><div class="sec-h"><h2>Games lost from the bench</h2><p>Losses where the best possible lineup would have beaten the opponent's actual score.</p></div>
   ${bars(efficiency.slice().sort((a, b) => b[1].cost - a[1].cost).map(([t, e]) => ({label: tlink(sp, t), v: e.cost, tip: `<b>${esc(team(sp, t).name)}</b>${e.cost} of ${e.n} games`})), {fmt: v => v})}</div>
  </div></section>` : ""}
  <section class="band"><div class="wrap grid2">
   <div><div class="sec-h"><h2>Weekly top scorer</h2><p>Weeks each team posted the league's best score.</p></div>${bars(hiW.map(x => ({label: tlink(sp, x.t), v: x.v})), {fmt: v => v})}</div>
   <div><div class="sec-h"><h2>Steady or streaky, ${esc(curSeason(sp))}</h2><p>How far a team's weekly score usually swings from its average. Smaller is steadier.</p></div>${bars(sdList.map(r => ({label: tlink(sp, r.t), v: r.sd, tip: `<b>${esc(team(sp, r.t).name)}</b>Averages ${f1(r.avg)}, usually within ±${f1(r.sd)}`})), {fmt: v => "±" + f1(v)})}</div>
  </div></section>
  <section class="band alt"><div class="wrap grid2">
   <div><div class="sec-h"><h2>Most active managers</h2><p>Adds, waiver claims${D.trades.length ? " and trades" : ""}, ${D.seasons.length > 1 ? "every season" : "this season"}.</p></div>${activity(sp)}</div>
   ${D.best_games.length ? `<div><div class="sec-h"><h2>Biggest single games</h2><p>Best games by any player on a league roster, from game logs, whether started or not.</p></div>
   <ul class="list">${D.best_games.slice(0, 8).map((x, i) => `<li><span class="k">${i + 1}</span><div><b>${esc(player(sp, x.pid).n)}</b><small>${esc(x.date || x.s + " week " + x.w)}</small></div><span class="v">${f1(x.fp)}</span></li>`).join("")}</ul></div>` : `<div><div class="sec-h"><h2>Season leaders</h2><p>Most fantasy points by a rostered player.</p></div><ul class="list">${Object.values(D.players).filter(p => p.team).sort((a, b) => (b.l[curSeason(sp)]?.tot || 0) - (a.l[curSeason(sp)]?.tot || 0)).slice(0, 8).map((p, i) => `<li><span class="k">${i + 1}</span><div><b>${esc(p.n)}</b> <span class="dim small">${esc(p.pos)}</span><small>${esc(team(sp, p.team).name)}</small></div><span class="v">${f0(p.l[curSeason(sp)]?.tot || 0)}</span></li>`).join("")}</ul></div>`}
  </div></section>`;
}
function activity(sp) {
  const D = L(sp), tot = {};
  for (const s in D.activity) for (const t in D.activity[s]) {
    const a = D.activity[s][t]; const o = tot[t] = tot[t] || {adds: 0, waivers: 0, trades: 0, faab: 0};
    for (const k in o) o[k] += a[k] || 0;
  }
  const rows = Object.entries(tot).filter(([t]) => D.teams[t]).sort((a, b) => (b[1].adds + b[1].trades) - (a[1].adds + a[1].trades));
  const tr = D.trades.length > 0;
  return `<div class="scroll"><table><thead><tr><th>Team</th><th class="r">Adds</th><th class="r">Waiver claims</th>${tr ? '<th class="r">Trades</th>' : ""}<th class="r">FAAB spent</th></tr></thead><tbody>${rows.map(([t, a]) => `<tr><td class="name">${tlink(sp, t)}</td><td class="r"><b>${a.adds}</b></td><td class="r">${a.waivers}</td>${tr ? `<td class="r">${a.trades}</td>` : ""}<td class="r">$${a.faab}</td></tr>`).join("")}</tbody></table></div>`;
}

// ---------- trades ----------
// player names that open his profile
const plink = (sp, pid, n) => pid && L(sp).players[pid] ? `<a class="plink nmk" href="#${sp}-player-${esc(pid)}">${esc(n)}</a>` : esc(n);
const NAMES = {};
function linkNames(sp, html) {                                // links every full player name in ready-made text, never inside tags or other links
  const N = NAMES[sp] = NAMES[sp] || (() => { const m = {}; Object.entries(L(sp).players).forEach(([pid, p]) => { if (p.n && p.n.includes(" ")) m[esc(p.n)] = pid; });
    return {m, re: new RegExp("(?<![\\p{L}\\d])(" + Object.keys(m).sort((a, b) => b.length - a.length).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(?![\\p{L}\\d])", "gu")}; })();
  let inA = 0;
  return html.split(/(<(?:"[^"]*"|[^">])*>)/).map((x, i) => {
    if (i % 2) { if (/^<a[\s>]/.test(x)) inA++; else if (/^<\/a/.test(x)) inA--; return x; }
    return inA ? x : x.replace(N.re, n => `<a class="plink nmk" href="#${sp}-player-${N.m[n]}">${n}</a>`);
  }).join("");
}
function assetLine(sp, i) {
  const unit = sp === "nba" ? "games" : "games";
  if (i.k === "faab") return `<div class="asset"><div>$${esc(i.amt)} FAAB</div><div class="v"></div></div>`;
  if (i.k === "pick") {
    const base = `${esc(i.season)} round ${i.round} pick${i.orig ? ` <span class="dim small">(${esc(team(sp, i.orig).name)})</span>` : ""}`;
    if (!i.pid) return `<div class="asset"><div>${base}<small>Not drafted yet</small></div><div class="v"></div></div>`;
    return `<div class="asset"><div>${base}<small>Became #${i.no} ${plink(sp, i.pid, i.n)} · ${i.gp ? `${f1(i.avg)} per game over ${i.gp} ${unit}` : "no games yet"}${i.now ? " · now " + esc(team(sp, i.now).name) : ""}</small></div><div class="v">${i.gp ? f0(i.tot) : ""}</div></div>`;
  }
  const p = player(sp, i.pid);
  return `<div class="asset"><div><b>${plink(sp, i.pid, i.n)}</b> <span class="dim small">${esc(i.pos)}</span>${p.inj ? ` <span class="tag inj"${DYN(sp) && injOutlook(sp, i.pid) ? ` data-tip="${esc(injTag(sp, i.pid))}"` : ""}>${esc(p.inj)}</span>` : ""}<small>${i.gp ? `${f1(i.avg)} per game over ${i.gp} ${unit} since` : "No games since"}${i.now && i.now !== undefined ? " · now " + esc(team(sp, i.now).name) : " · now a free agent"}</small></div><div class="v">${i.gp ? f0(i.tot) : ""}</div></div>`;
}
// ---------- trade verdicts: the JRMN desk (per-game value, not raw totals) ----------
const TODAY = new Date();
const hashStr = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const pickName = (sp, i) => `${i.season} ${ord(i.round)}-round pick${i.orig ? ` (${team(sp, i.orig).name}'s)` : ""}`;
const REPL = {};
const posOf = p => p.el && p.el.length ? p.el : [p.pos];
// a player who can fill several spots is compared at the one where he helps most
const playerRepl = (sp, p, pos) => p && p.el && p.el.length > 1 ? Math.min(...p.el.map(x => replLevel(sp, x))) : replLevel(sp, pos || (p && p.pos) || "");
// today's per-game level: season average, recent form and last season. The weights come from testing two seasons of game logs
// for the mix that best predicted the games still to come. Last season counts like a few extra games, so a short or hurt
// season never erases a proven player (fewer for football players 23 and under, whose roles change fastest).
function formLevel(sp, p) {
  const s = curSeason(sp), c = (p.l || {})[s], prev = p.l[Object.keys(p.l).sort().filter(y => y !== s).pop()] || {gp: 0, avg: 0};
  if (!c || !c.gp) return prev.gp ? prev.avg : 0;
  const w = sp === "nba" ? .25 : .15, sea = p.hl ?? c.avg, a = p.rf != null ? sea * (1 - w) + p.rf * w : sea;   // hl: season average with the first games back from a long absence counted half
  const k = (sp === "nba" ? 3 : (p.age ?? 30) > 23 ? 4 : 1) * Math.min(1, prev.gp / 8);
  const g = c.gp * Math.min(1, c.gp / 3);   // one or two games (often cut short) barely count
  return k ? (g * a + k * prev.avg) / (g + k) : a;
}
// room to grow: young players' seasons swing far more than veterans', and a dynasty team keeps the good outcomes and can move on from the bad ones
const upside = (sp, age) => (sp === "nba" ? UP.nba : UP.nfl) * Math.max(0, Math.min(1, (26 - age) / 4));
const UP = {nba: .15, nfl: .2};
const ncdf = z => { const t = 1 / (1 + .2316419 * Math.abs(z)), d = .3989423 * Math.exp(-z * z / 2) * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - d : d; };
const aboveTypical = (d, sd) => sd < .01 ? Math.max(0, d) : d * ncdf(d / sd) + sd * .3989423 * Math.exp(-d * d / sd / sd / 2);
function replLevel(sp, pos) {
  // a typical rostered player at this position: the median per-game of rostered players with enough games
  const key = sp + "|" + pos;
  if (key in REPL) return REPL[key];
  const s = curSeason(sp), mg = L(sp).min_games || 5;
  const pool = Object.values(L(sp).players).filter(p => p.team && p.l[s] && p.l[s].gp >= mg);
  const at = pool.filter(p => posOf(p).includes(pos));
  const arr = (at.length >= 6 ? at : pool).map(p => p.l[s].avg).sort((a, b) => a - b);
  return REPL[key] = arr.length ? arr[Math.floor(arr.length / 2)] : 0;
}
function assetValue(sp, i) {
  // per-game level while healthy; a small sample since the trade is blended with the player's full season
  const s = curSeason(sp), mg = L(sp).min_games || 5, need = Math.max(3, Math.round(mg / 2));
  const p = i.pid ? player(sp, i.pid) : null;
  const seasons = p ? Object.keys(p.l).sort() : [];
  const base = p ? (p.l[s] && p.l[s].gp ? p.l[s] : seasons.length ? p.l[seasons[seasons.length - 1]] : null) : null;
  let avg = i.avg || 0, basis = "since";
  if (!i.gp && base && base.gp) { avg = base.avg; basis = "healthy"; }
  else if (i.gp && i.gp < need && base && base.gp > i.gp) { avg = (i.avg * i.gp + base.avg * need) / (i.gp + need); basis = "blend"; }
  else if (!i.gp) basis = "none";
  if (i.lvl != null) { avg = i.lvl; basis = "blend"; }
  const repl = playerRepl(sp, p, i.pos);
  const surplus = Math.max(0, avg - repl);
  return {avg, basis, repl, surplus, value: surplus + avg * .08};
}
const DEPTH = [1, .65, .4, .25, .15, .1];
const leagueBase = sp => { const k = sp + "|*"; if (k in REPL) return REPL[k]; const s = curSeason(sp), mg = L(sp).min_games || 5; const arr = Object.values(L(sp).players).filter(p => p.team && p.l[s] && p.l[s].gp >= mg).map(p => p.l[s].avg).sort((a, b) => a - b); return REPL[k] = arr.length ? arr[Math.floor(arr.length / 2)] : 1; };
// next draft's firsts follow the original team's place in the standings: in the 2026 drafts the top three picks turned out
// several times better than the last three, in both sports. Later years are anyone's guess, so they stay level.
const pickSpot = (sp, i) => {
  const s = curSeason(sp), T = L(sp).tables[s] || [], k = T.findIndex(r => r.t === String(i.orig));
  if (i.round !== 1 || +i.season !== +s + 1 || k < 0 || !T.some(r => r.w + r.l >= 3)) return 1;
  return k >= T.length - 3 ? 1.25 : k < 3 ? .75 : 1;
};
const pickVal = (sp, i) => pickSpot(sp, i) * leagueBase(sp) * ([0, .3, .1, .04][i.round] ?? .02) * (+i.season > 2027 ? .85 : 1);
// ---- dynasty factors: age curves, 5-year window, team status ----
// share of peak production by age (1 = prime), by sport and position
const AGE_CURVE = {
  nba: {_: [[19, .62], [20, .68], [21, .74], [22, .8], [23, .86], [24, .92], [25, .97], [26, 1], [29, 1], [30, .97], [31, .93], [32, .88], [33, .82], [34, .75], [35, .67], [36, .58], [37, .48], [38, .38], [39, .28], [40, .2], [41, .13], [42, .07], [43, .03], [44, 0]]},
  nfl: {
    RB: [[20, .78], [21, .86], [22, .94], [23, 1], [26, 1], [27, .93], [28, .83], [29, .71], [30, .59], [31, .47], [33, .3], [35, .12], [37, 0]],
    WR: [[20, .7], [21, .76], [22, .84], [23, .91], [24, .97], [25, 1], [28, 1], [29, .94], [30, .87], [31, .79], [32, .7], [33, .6], [35, .4], [37, .18], [39, 0]],
    TE: [[21, .6], [22, .68], [23, .78], [24, .88], [25, .95], [26, 1], [29, 1], [30, .92], [31, .84], [32, .75], [33, .65], [35, .45], [37, .22], [39, 0]],
    QB: [[21, .7], [22, .78], [23, .85], [24, .91], [25, .96], [26, 1], [33, 1], [34, .95], [35, .89], [36, .82], [37, .74], [38, .65], [40, .45], [42, .2], [44, 0]],
    _: [[20, .9], [23, 1], [33, 1], [36, .85], [40, .6], [44, .2], [46, 0]]
  }
};
function ageFactor(sp, pos, age) {
  const c = (AGE_CURVE[sp] || {})[pos] || (AGE_CURVE[sp] || {})._;
  if (!c || age == null) return 1;
  if (age <= c[0][0]) return c[0][1];
  for (let k = 1; k < c.length; k++) if (age <= c[k][0]) { const [a0, v0] = c[k - 1], [a1, v1] = c[k]; return v0 + (v1 - v0) * (age - a0) / (a1 - a0); }
  return 0;
}
const WINDOW = [1, .85, .72, .61, .52], WSUM = WINDOW.reduce((a, b) => a + b, 0);
const DYN = sp => sp === "nba" || sp === "nfl";
// ---- injuries: weigh by how serious and how long, not just the tag ----
// typical weeks out by body part (basketball; Sleeper gives no return dates), and what lingers after
const INJ_WEEKS = {Achilles: 40, Knee: 5, Foot: 5, Toe: 3, Ankle: 2.5, Hamstring: 3, Calf: 3, Groin: 2.5, Quadriceps: 3, Hip: 2.5, Back: 2.5,
  Shoulder: 3, Oblique: 3, Leg: 3, Wrist: 3, Hand: 2.5, Thumb: 2.5, Finger: 1.5, Elbow: 3, Concussion: 1.5, Illness: 1, Personal: 1, Rest: .3, Undisclosed: 2};
function seasonWeeksLeft(sp) {
  const D = L(sp), m = /week (\d+)/i.exec(D.status || ""), wk = m ? +m[1] : 0;
  if (/playoff/i.test(D.status || "")) return 2;
  if (/off|complete|draft/i.test(D.status || "")) return 0;
  return Math.max(1, (D.reg_weeks || 14) + 3 - wk);
}
function injOutlook(sp, pid) {
  const p = player(sp, pid), st = p.inj || "";
  if (!st) return null;
  const body = p.injb || "", out = p.outw ?? 0, left = seasonWeeksLeft(sp);
  let wks, carry = 0, decline = 1, sev;
  if (/^(DTD|Questionable|GTD|Day)/i.test(st)) { wks = .3; sev = "day to day"; }
  else if (/Doubtful/i.test(st)) { wks = 1; sev = "likely to miss a game or two"; }
  else if (/Sus/i.test(st)) { wks = 1; sev = "suspended"; }
  else {
    const base = sp === "nba" ? (INJ_WEEKS[body] ?? 2.5) : /IR|PUP|NA/i.test(st) ? 6 : 1.5;
    // a long absence is itself a sign of a serious injury: expect at least as long again as half of it
    wks = out < 0 ? left : Math.max(base - out, out * .5, .5);
    if (/IR|PUP|NA/i.test(st) && sp === "nba") wks = Math.max(wks, 6);
    if (body === "Achilles") { carry = .4; decline = .9; }
    else if ((body === "Knee" && (out >= 6 || out < 0)) || (/^(Ankle|Foot|Leg)$/.test(body) && out >= 8)) { carry = .15; decline = .96; }   // two months out with a leg injury is a serious one, whatever the tag says
    else if (out < 0 || wks >= left) carry = .1;
    sev = wks >= left ? "likely out for the rest of the season" : `about ${Math.max(1, Math.round(wks))} more week${Math.round(wks) > 1 ? "s" : ""} out`;
  }
  const miss = left ? Math.min(1, wks / left) : 0;
  const share = left / ((L(sp).reg_weeks || 14) + 3);   // how much of this season is still to play
  const minor = !carry && wks < 6;   // he comes back the same player, so it hardly touches what he is worth
  return {st, body, out, wks, miss, carry, decline, sev, left, minor, cost: miss * share * (minor ? .5 : 1)};
}
const injTag = (sp, pid) => { const o = injOutlook(sp, pid); return o ? `${o.st}${o.body ? " (" + o.body.toLowerCase() + ")" : ""}, ${o.sev}` : ""; };
const PICK_ST = {win: .85, build: 1.15};   // picks suit a rebuilding team more than a contender
function dynastyValue(sp, x) {
  // 5-year value, scaled so a prime player who holds steady keeps his current value
  const p = x.i.pid ? player(sp, x.i.pid) : null, pos = x.i.pos || (p && p.pos) || "";
  const age = p && p.age != null ? +p.age : null;
  if (age == null || !x.avg) return {dv: x.value, age, f5: 1};
  const f0 = Math.max(.03, ageFactor(sp, pos, age));
  const up = upside(sp, age);
  let dv = 0;
  // injuries: this season loses the share he'll miss, next season what lingers, and a lasting dip for the worst ones
  const io = x.inj ? injOutlook(sp, x.i.pid) : null;
  WINDOW.forEach((w, y) => {
    // missed games take away part of a season; only the worst injuries lower his level for good
    let a = x.avg * ageFactor(sp, pos, age + y) / f0;
    if (io && y > 0) a *= io.decline;
    const played = io ? (y === 0 ? 1 - io.cost : y === 1 ? 1 - io.carry : 1) : 1;
    dv += (aboveTypical(a - x.repl, x.repl * up * Math.sqrt(y)) + a * .08) * w * played;
  });
  const f5 = ageFactor(sp, pos, age + 4) / f0;
  return {dv: dv / WSUM, age, f5};
}
function teamStatus(sp, tm, t) {
  // contending, on the bubble or rebuilding when the trade was made
  const D = L(sp), s = t.s, w = +t.w || 0, seasons = D.seasons, prev = seasons[seasons.indexOf(s) - 1];
  const G = (D.grid || {})[s] || {};
  const played = w > 1 ? w - 1 : 0;
  let rows, basis;
  if (played >= 3) {
    rows = Object.entries(G).map(([k, wk]) => { let W = 0, P = 0; for (const [n, g] of Object.entries(wk)) if (+n <= played) { W += g.r === "W" ? 1 : g.r === "T" ? .5 : 0; P += g.p; } return {t: k, W, P}; });
    basis = `after ${played} weeks`;
  } else if (prev && D.tables[prev]) {
    rows = D.tables[prev].map(r => ({t: r.t, W: r.w + (r.tie || 0) / 2, P: r.pf}));
    basis = `${prev} finish`;
  } else return {k: "new", label: "Startup season", rank: null, basis: ""};
  rows.sort((a, b) => b.W - a.W || b.P - a.P);
  const rank = rows.findIndex(r => r.t === tm) + 1, n = rows.length;
  if (!rank) return {k: "new", label: "New team", rank: null, basis};
  const k = rank <= Math.ceil(n * .4) ? "win" : rank <= Math.ceil(n * .6) ? "mid" : "build";
  return {k, rank, n, basis, label: k === "win" ? "Contending" : k === "mid" ? "On the bubble" : "Rebuilding"};
}
const STATUS_W = {win: [.65, .35], mid: [.5, .5], build: [.3, .7], new: [.5, .5]};
// ---- today's view: what each side banked since the deal, plus what it holds now ----
const FUT = 2;   // future value counts as about two seasons of today's level (5-year window, discounted)
const curLevel = (sp, i, x) => {
  // today's per-game level, or what he did since the deal when there is nothing else
  return DYN(sp) ? formLevel(sp, player(sp, i.pid)) || x.avg : x.avg;
};
function laterTrade(sp, t, tm, match) {
  return L(sp).trades.filter(t2 => !t2.reversed && t2.ms > t.ms && t2.sides[tm] && Object.entries(t2.sides).some(([k, its]) => k !== tm && its.some(match)))
    .sort((a, b) => a.ms - b.ms)[0];
}
// how much of a side's value is help right now; the rest is the five-year outlook
const NOW_SHARE = {win: .45, mid: .35, build: .25, new: .35};
// what one piece weighs on its own, used to split the return when several pieces were flipped together
function nowValue(sp, i, lvl, repl) {   // help this season and next, so a player about to fade isn't paid twice
  const p = player(sp, i.pid), pos = i.pos || p.pos, f = p.age != null ? Math.min(1, ageFactor(sp, pos, +p.age + 1) / Math.max(.03, ageFactor(sp, pos, +p.age))) : 1;
  const one = a => Math.max(0, a - repl) + a * .08;
  return (one(lvl) + one(lvl * f)) / 2;
}
function flipWeight(sp, i) {
  if (i.k === "pick" && !i.pid) return pickVal(sp, i) * 1.8;
  const x = assetValue(sp, i), lvl = curLevel(sp, i, x);
  return .2 + FUT * dynastyValue(sp, {i, ...x, avg: lvl, value: Math.max(0, lvl - x.repl) + lvl * .08}).dv;
}
function flipShare(sp, i, t2, tm) {
  const out = Object.entries(t2.sides).filter(([k]) => k !== tm).flatMap(([, its]) => its).filter(j => j.k !== "faab"), all = out.reduce((a, j) => a + flipWeight(sp, j), 0);
  const me = out.find(j => i.pid ? j.pid === i.pid : j.k === "pick" && j.season === i.season && j.round === i.round && j.orig === i.orig) || i;
  return all ? Math.min(1, flipWeight(sp, me) / all) : 1;
}
// a team that bought to win is judged on whether it won: every finished season since the deal moves its side up or down
const RESULT = {champ: .12, final: -.05, po: -.12, miss: -.25};
function seasonResults(sp, t, tm, st) {
  const D = L(sp), mine = t.sides[tm] || [], sent = Object.entries(t.sides).filter(([k]) => k !== tm).flatMap(([, i]) => i);
  const age = its => { const a = its.filter(i => i.k === "p" && i.pid && player(sp, i.pid).age != null).map(i => +player(sp, i.pid).age); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
  const a = age(mine), b = age(sent), picks = its => its.filter(i => i.k === "pick").length;
  const buy = st.k !== "build" && a != null && ((b == null && a >= 25) || (b != null && a - b >= 2) || (b != null && picks(sent) > picks(mine) && a >= b));
  const out = D.seasons.filter(s => s >= t.s && D.champs[s] && D.champs[s].champ).map(s => ({s, r: D.champs[s].champ === tm ? "champ" : D.champs[s].runner === tm ? "final" : (D.playoffs[s] || []).some(g => g.po && (g.a === tm || g.b === tm)) ? "po" : "miss"}));
  const adj = buy ? Math.max(-.4, Math.min(.3, out.reduce((x, o) => x + RESULT[o.r], 0) * (st.k === "new" ? .5 : 1))) : 0;
  return {buy, out, adj};
}
const TODAYV = {};
function todayValue(sp, t, tm, depth = 0) {
  const key = `${sp}|${t.id}|${tm}|${depth}`;
  if (key in TODAYV) return TODAYV[key];
  TODAYV[key] = {v: 0, bank: 0, wins: 0, title: 0, futV: 0, rows: []};   // guards against loops
  const base = leagueBase(sp), typ = L(sp).typical_start || base, SW = L(sp).reg_weeks || 14;
  const st = teamStatus(sp, tm, t);
  let bank = 0, wins = 0, title = 0;
  const fut = [], rows = [];
  for (const i of t.sides[tm] || []) {
    if (i.k === "faab") continue;
    const row = {i, bank: 0, wins: 0, title: 0, fut: 0, state: ""};
    if (i.k === "pick" && !i.pid) {
      const t2 = depth < 8 && laterTrade(sp, t, tm, j => j.k === "pick" && j.season === i.season && j.round === i.round && j.orig === i.orig && !j.pid);
      if (t2) { row.fut = todayValue(sp, t2, tm, depth + 1).v * flipShare(sp, i, t2, tm); row.state = "flipped"; row.flip = t2; }
      else { row.fut = pickVal(sp, i) * 1.8 * (PICK_ST[st.k] || 1); row.state = "pick"; }
    } else {
      const x = assetValue(sp, i), imp = i.imp || {};
      const pos = i.pos || player(sp, i.pid).pos || "";
      const tS = typ * (playerRepl(sp, player(sp, i.pid), pos) / base || 1);
      row.bank = Math.max(0, ((imp.pts || 0) - (imp.st || 0) * tS) / SW);
      row.wins = (imp.won || 0) * base * .05;
      const q = imp.st ? (imp.pts / imp.st) / tS : 0;   // how good his starts were next to a typical starter there
      row.title = (imp.titles || []).length && imp.trd ? base * .5 * Math.min(1, (imp.tst || 0) / imp.trd) * Math.max(0, Math.min(1, q - .6)) : 0;
      if (i.now === tm) {
        const lvl = curLevel(sp, i, x);
        const d = dynastyValue(sp, {i, ...x, avg: lvl, value: Math.max(0, lvl - x.repl) + lvl * .08, inj: true});
        const io = injOutlook(sp, i.pid), miss = io ? io.miss * (io.minor ? .4 : 1) : 0, sh = NOW_SHARE[st.k] ?? .35;
        row.fut = FUT * (sh * nowValue(sp, i, lvl, x.repl) * (1 - miss * .5) + (1 - sh) * d.dv); row.state = "kept"; row.age = d.age; row.f5 = d.f5; row.inj = injTag(sp, i.pid);
      } else {
        const t2 = depth < 8 && laterTrade(sp, t, tm, j => (j.k === "p" && j.pid === i.pid) || (i.k === "pick" && j.k === "pick" && j.season === i.season && j.round === i.round && j.orig === i.orig));
        if (t2) { row.fut = todayValue(sp, t2, tm, depth + 1).v * flipShare(sp, i, t2, tm); row.state = "flipped"; row.flip = t2; }
        else row.state = i.now ? "gone" : "dropped";
      }
    }
    bank += row.bank; wins += row.wins; title += row.title; fut.push(row.fut); rows.push(row);
  }
  const futV = fut.sort((a, b) => b - a).reduce((a, v, k) => a + v * (DEPTH[k] ?? .05), 0);
  const sr = depth ? {buy: false, out: [], adj: 0} : seasonResults(sp, t, tm, st);
  return TODAYV[key] = {v: (bank + wins + title + futV) * (1 + sr.adj), bank, wins, title, futV, rows, sr};
}
function tradeVerdict(sp, t) {
  const sides = Object.entries(t.sides).map(([tm, items]) => {
    const pieces = items.filter(i => (i.k === "p" || (i.k === "pick" && i.pid))).map(i => ({i, ...assetValue(sp, i)})).sort((a, b) => b.value - a.value);
    const open = items.filter(i => i.k === "pick" && !i.pid);
    const faab = items.filter(i => i.k === "faab").reduce((a, i) => a + (+i.amt || 0), 0);
    const dyn = DYN(sp);
    pieces.forEach(x => Object.assign(x, dyn ? dynastyValue(sp, x) : {dv: x.value, age: null, f5: 1}));
    // a player since dropped to waivers carries no future premium: nobody kept him
    pieces.forEach(x => { if (dyn && x.i.pid && !x.i.now && x.dv > x.value) { x.dv = x.value; x.fa = true; } });
    const st = dyn ? teamStatus(sp, tm, t) : {k: "new"}, [wn, wd] = STATUS_W[st.k] || STATUS_W.new;
    const nowV = pieces.reduce((a, x, k) => a + x.value * (DEPTH[k] ?? .05), 0) + open.reduce((a, i) => a + pickVal(sp, i) * (dyn ? .4 : 1), 0);
    const byDyn = [...pieces].sort((a, b) => b.dv - a.dv);
    const dynV = byDyn.reduce((a, x, k) => a + x.dv * (DEPTH[k] ?? .05), 0) + open.reduce((a, i) => a + pickVal(sp, i) * 1.8, 0);
    const tv = dyn ? todayValue(sp, t, tm) : null;
    const value = dyn ? tv.v : nowV;
    const pts = pieces.reduce((a, x) => a + (x.i.tot || 0), 0);
    const firsts = open.filter(i => i.round === 1).length;
    const ages = pieces.filter(x => x.age != null && x.i.k === "p");
    const avgAge = ages.length ? ages.reduce((a, x) => a + x.age, 0) / ages.length : null;
    return {tm, name: team(sp, tm).name, pieces, open, faab, value, nowV, dynV, tv, st, avgAge, pts, firsts, star: pieces[0]};
  });
  if (DYN(sp) && sides.length === 2) {
    // buying or selling: did this side get older or younger, and did it take on picks?
    const [x, y] = sides;
    for (const [me, them] of [[x, y], [y, x]]) {
      const older = me.avgAge != null && them.avgAge != null ? me.avgAge - them.avgAge : 0;
      const pickTilt = me.open.length - them.open.length;
      me.dir = older >= 2 || (pickTilt < 0 && older >= 0) ? "buy" : older <= -2 || pickTilt > 0 ? "sell" : "even";
    }
  }
  const days = Math.max(0, Math.round((TODAY - new Date(t.day + "T12:00:00")) / 864e5));
  const r = hashStr(t.id || t.day);
  const pickOne = arr => arr[r % arr.length];
  const ranked = [...sides].sort((a, b) => b.value - a.value);
  const [A, B] = ranked;
  const total = sides.reduce((a, s) => a + s.value, 0);
  const margin = A && B ? (A.value - B.value) / Math.max(.01, A.value) : 1;
  const gap = A && B ? (A.value - B.value) / leagueBase(sp) / (DYN(sp) ? FUT : 1) : 1;   // today's view runs on a bigger scale
  const openPicks = sides.flatMap(s => s.open);
  const loserFuture = B && (B.firsts > 0 || (B.open.length >= 2 && B.open.length > A.open.length));
  const allSmall = sides.every(s => s.pieces.every(x => x.basis === "none" || (x.i.gp || 0) < 2));
  const counts = sides.map(s => s.pieces.length + s.open.length);
  const consolidation = A && B && A.pieces.length < B.pieces.length && A.star && B.star && A.star.avg > B.star.avg;
  let verdict, tone, call, small = false;
  if (t.reversed) {
    verdict = "Reversed"; tone = "even"; call = "The commissioner undid this deal within days, so the players went back and nothing changed hands.";
  } else if (t.partial) {
    verdict = t.full ? "Full trade on file" : t.note || Object.keys(t.sides).length < 2 ? "Partial record" : "Pieced together"; tone = "even"; call = t.full ? "Every piece of this one is on file." : "ESPN keeps no full list for this deal, so this is a read on the pieces that can be traced.";
  } else if ((!t.calc && !sides.some(s => s.pieces.length)) || total < .01) {
    verdict = openPicks.length ? "Jury's out" : "Too early"; tone = "even";
    call = openPicks.length ? "This one is a bet on the future. Nothing in it has been used or played enough to judge." : "Nothing in this deal has a big enough sample to call it.";
  } else if (A.value < leagueBase(sp) * .18 * (DYN(sp) ? FUT : 1) || (DYN(sp) && gap < .1 && margin >= .4)) {   // little at stake, or a clear gap in a small deal
    small = margin >= (DYN(sp) ? .4 : .6) && A.value >= leagueBase(sp) * .07 * (DYN(sp) ? FUT : 1);
    verdict = small ? "Small edge: " + A.name : "Too close to call"; tone = small ? "win" : "even";
    call = small ? pickOne(["Not much changed hands, but one side clearly did better.", "A minor deal with a clear, if small, winner.", "Low stakes, but the edge is real."]) : pickOne(["Nothing in this deal moves the needle either way.", "A small swap with little riding on it.", "Too little changed hands to pick a side."]);
  } else if (margin < .15 || gap < .1) {
    verdict = "Too close to call"; tone = "even";
    call = pickOne([DYN(sp) ? "From today's view, both sides got roughly what they paid for." : "Per game, both sides got roughly what they paid for.", "A genuinely fair deal so far.", "Neither side has a real edge yet."]);
  } else {
    const big = margin > .5 && gap > .3;
    const onPicks = A.open.reduce((a, i) => a + pickVal(sp, i), 0) > A.value * .5;
    verdict = `${(loserFuture && !big) || onPicks ? "Leaning " + A.name : A.name + (big ? " win big" : " win")}`; tone = "win";
    call = consolidation ? `${A.name} took the best player in the deal, and in this format the best piece matters more than the number of pieces.`
      : big ? pickOne([DYN(sp) ? "Looking at it today, it isn't close." : "Game for game, it isn't close.", "From where things stand now, this one's a heist.", "The gap is enormous."])
      : pickOne(["A clear edge, but not a fleecing.", "The edge is real, if not decisive.", "Ahead on what it has done and what it still holds, with time to change it."]);
  }
  if (allSmall && !t.calc && !t.partial && tone === "win" && !small) { verdict = "Early lean: " + A.name; call += " The sample since the deal is tiny, so these numbers lean on each player's full season."; }
  const gradeOf = s => {
    if (["Too early", "Jury's out", "Partial record", "Pieced together", "Full trade on file", "Reversed"].includes(verdict)) return "–";
    if (verdict === "Too close to call") return "B";
    if (small) return s === A ? "B+" : "C+";
    const sh0 = s.value / Math.max(.01, total) * sides.length;
    const cap = gap < .15 ? .2 : .35;   // a clear edge in a small deal is still a small deal
    const sh1 = gap < .3 ? 1 + Math.max(-cap, Math.min(cap, sh0 - 1)) : sh0;
    const sh = s === A ? Math.max(1.15, sh1) : s === B && sides.length === 2 ? Math.min(.94, sh1) : sh1;   // the grades always agree with the verdict
    return sh >= 1.6 ? "A+" : sh >= 1.35 ? "A" : sh >= 1.15 ? "B+" : sh >= .95 ? "B" : sh >= .8 ? "C+" : sh >= .6 ? "C" : sh >= .4 ? "D" : "F";
  };
  const basisNote = x => x.basis === "healthy" ? " when healthy (no games since)" : x.basis === "blend" ? ` (only ${x.i.gp} game${x.i.gp > 1 ? "s" : ""} since, blended with his season)` : x.basis === "none" ? " (no games yet)" : ` over ${x.i.gp} games`;
  const notes = ranked.map(s => {
    const bits = [];
    s.pieces.forEach((x, k) => {
      const lvl = x.avg - x.repl;
      const tier = lvl > x.repl * .6 ? "a difference-maker" : lvl > x.repl * .2 ? "a clear starter" : lvl > -x.repl * .1 ? "about a typical starter" : "below a typical starter";
      const nm = x.i.k === "pick" ? `the ${esc(pickName(sp, x.i))}, which became <b>${esc(x.i.n)}</b>,` : `<b>${esc(x.i.n)}</b>`;
      bits.push(`${nm} ${x.basis === "none" ? "hasn't played yet" : `gives ${f1(x.avg)} per game${basisNote(x)}, ${tier} at ${esc(x.i.pos || "")} (typical ${f1(x.repl)})`}`);
    });
    if (s.open.length) bits.push(`still to come: ${s.open.map(i => esc(pickName(sp, i))).join(", ")}`);
    if (s.faab) bits.push(`$${s.faab} of FAAB`);
    const gone = s.pieces.filter(x => x.i.pid && x.i.now !== s.tm);
    if (gone.length) bits.push(`${gone.map(x => esc(x.i.n)).join(", ")} ${gone.length > 1 ? "are" : "is"} already gone (${gone.map(x => x.i.now ? "now " + esc(team(sp, x.i.now).name) : "a free agent").join("; ")})`);
    const hurt = s.pieces.filter(x => x.i.pid && player(sp, x.i.pid).inj && x.i.now === s.tm);
    if (hurt.length) bits.push(`health watch: ${hurt.map(x => `${esc(x.i.n)} (${esc(player(sp, x.i.pid).inj)})`).join(", ")}`);
    return {s, text: bits.length ? bits.join("; ") + "." : "Nothing on this side has produced yet."};
  });
  let bottom;
  const ppg = s => s.star ? `${esc(s.star.i.n)} at ${f1(s.star.avg)} a game` : "nothing yet";
  if (small) bottom = `A small win for ${esc(A.name)}: ${A.pieces.length ? ppg(A) : "the picks"} against ${B.pieces.length || B.open.length ? (B.pieces.length ? ppg(B) : "picks") : "very little"}.`;
  else if (tone === "win" && DYN(sp) && A.tv && B && B.tv) {
    const best = x => { const r = [...x.tv.rows].sort((a, b) => (b.bank + b.fut + b.title) - (a.bank + a.fut + a.title))[0]; return r ? esc(r.i.n || pickName(sp, r.i)) + (r.state === "flipped" ? " (and what he was flipped for)".replace("he was", r.i.k === "pick" && !r.i.pid ? "it was" : "he was") : "") : "very little"; };
    const yrs = [...new Set(A.tv.rows.filter(r => r.title > 0).flatMap(r => r.i.imp.titles))];
    bottom = yrs.length ? `${esc(A.name)} won the ${yrs.join(" and ")} title with this deal's ${A.tv.rows.filter(r => r.title > 0).map(r => esc(r.i.n)).join(" and ")} in the lineup, and that outweighs what ${esc(B.name)} got.`
      : `From today's view ${esc(A.name)} come out ahead, led by ${best(A)}. ${esc(B.name)}'s best return is ${best(B)}.`;
  }
  else if (tone === "win" && loserFuture) bottom = `${esc(A.name)} have the better players right now (best piece: ${ppg(A)}), but ${esc(B.name)} still hold ${B.firsts ? (B.firsts === 1 ? "a first-round pick" : B.firsts + " first-round picks") : "future picks"}, so the final word could change.`;
  else if (tone === "win") bottom = `${esc(A.name)} ${margin > .5 ? "fleeced" : "got the better of"} ${esc(B.name)} on quality: their best piece is ${ppg(A)} against ${ppg(B)}.${counts[0] !== counts[1] ? " Raw totals would mislead here, since the sides got different numbers of pieces." : ""}`;
  else if (openPicks.length && verdict !== "Partial record") bottom = `Check back once ${openPicks.length === 1 ? "that pick is" : "those picks are"} used. Until then, this is a bet on the future.`;
  else if (t.reversed) bottom = "Reversed by the commissioner, so it doesn't count for either side.";
  else if (verdict === "Partial record") bottom = A && A.star ? `Of what's left, ${ppg(A)} is the best piece.` : "Not enough left on record to judge.";
  else bottom = `${days} days in, call it even game for game.`;
  return {verdict, tone, call, notes, bottom, days, sides: ranked, dyn: DYN(sp), win: tone === "win" && A ? A.tm : "=", grades: Object.fromEntries(sides.map(s => [s.tm, gradeOf(s)]))};
}
// everything a flipped piece turned into, step by step up to today
function flipTrail(sp, t2, tm, depth = 0) {
  const rows = todayValue(sp, t2, tm, depth + 1).rows;
  return rows.map(r => { const n = r.i.n || pickName(sp, r.i); return r.state === "flipped" && depth < 6 ? `${n} (then flipped for ${flipTrail(sp, r.flip, tm, depth + 1)})` : n + (r.state === "dropped" ? " (since cut)" : ""); }).join(" and ") || "nothing on record";
}
const resultWord = {champ: "won the title", final: "lost in the final", po: "lost in the playoffs", miss: "missed the playoffs"};
function resultLine(sp, tv, tm) {
  const sr = tv.sr; if (!sr || !sr.buy) return "";
  const o = L(sp).odds, live = o && o.season === curSeason(sp) && phase(sp) === "regular" ? (o.rows || []).find(r => r.t === tm) : null;
  const bits = sr.out.map(q => `${q.s}: ${resultWord[q.r]}`); const now = live ? `${o.season}: ${live.title < 1 ? "under 1" : f0(live.title)}% title chance right now` : "";
  return [bits.length ? bits.join("; ") + (sr.adj ? ` (${sr.adj > 0 ? "helps" : "hurts"} the grade)` : "") : "", now].filter(Boolean).join("; ");
}
function dynastyRead(sp, v) {
  const rows = v.sides.map(x => {
    const st = x.st || {}, tv = x.tv || {rows: []};
    const where = st.rank ? `${ord(st.rank)} of ${st.n}, ${esc(st.basis)}` : esc(st.basis || "");
    const dir = x.dir === "buy" ? "buying for now" : x.dir === "sell" ? "selling for the future" : "";
    const fit = (st.k === "win" && x.dir === "buy") || (st.k === "build" && x.dir === "sell") ? "fits where they stood" : (st.k === "win" && x.dir === "sell") || (st.k === "build" && x.dir === "buy") ? "is an unusual move for where they stood" : "";
    // since the deal
    const R = tv.rows.filter(r => r.i.imp);
    const st_ = R.reduce((a, r) => a + (r.i.imp.st || 0), 0), pts = R.reduce((a, r) => a + (r.i.imp.pts || 0), 0), won = R.reduce((a, r) => a + (r.i.imp.won || 0), 0);
    const titles = [...new Set(R.flatMap(r => r.title > 0 ? r.i.imp.titles : []))];
    const since = st_ ? `${st_} ${sp === "nba" ? "lock" : "start"}${st_ > 1 ? "s" : ""} for them, ${f0(pts)} pts${won ? `, swung ${won} win${won > 1 ? "s" : ""}` : ""}${titles.length ? `, part of the ${titles.join(" and ")} title run` : ""}` : `no ${sp === "nba" ? "locks" : "starts"} for them yet`;
    // today
    const nm = r => esc(r.i.n || pickName(sp, r.i));
    const now = tv.rows.map(r => r.state === "kept" ? `${nm(r)} still there${r.age != null ? ` (age ${Math.floor(r.age)}${r.f5 >= 1.03 ? ", rising" : r.f5 <= .97 ? ", past his peak" : ""}${r.inj ? "; " + esc(r.inj) : ""})` : r.inj ? ` (${esc(r.inj)})` : ""}`
      : r.state === "flipped" ? `${nm(r)} flipped for ${esc(flipTrail(sp, r.flip, x.tm))}`
      : r.state === "pick" ? `${nm(r)} still to come`
      : r.state === "dropped" ? `${nm(r)} cut` : `${nm(r)} gone`).join("; ");
    return `<li>${logo(sp, x.tm)}<div><b>${esc(x.name)}</b> <span class="vd-st ${esc(st.k || "")}">${esc(st.label || "")}</span>${where ? ` <span class="dim small">(${where})</span>` : ""}${dir ? `<small>At the deal: ${dir}${fit ? `, which ${fit}` : ""}</small>` : ""}<small>Since: ${since}</small>${now ? `<small>Today: ${now}</small>` : ""}${resultLine(sp, tv, x.tm) ? `<small>Went for it: ${resultLine(sp, tv, x.tm)}</small>` : ""}</div></li>`;
  }).join("");
  return `<div class="vd-dyn"><div class="vd-dk">Dynasty read, from today</div><ul>${rows}</ul></div>`;
}
// live numbers inside a hand-written take: {avg:Name}, {locks:Name} (basketball), {starts:Name} (football), {pts:Name} come from the trade card itself, so they never go out of date
function fillTake(t, txt) {
  let ok = true;
  const out = txt.replace(/\{(avg|locks|starts|pts):([^}]+)\}/g, (_, k, n) => {
    const i = Object.values(t.sides).flat().find(x => x.n === n);
    if (!i || !i.imp || (k === "avg" && !i.gp)) { ok = false; return ""; }
    return k === "avg" ? f1(i.avg) : k === "pts" ? f0(i.imp.pts) : `${i.imp.st || "no"} ${k.slice(0, -1)}${i.imp.st === 1 ? "" : "s"}`;
  });
  return ok ? out : null;
}
function shownVerdict(sp, t) {
  const v = tradeVerdict(sp, t);
  let tk = (DB.takes || {})[`${sp}:${t.id}`];
  // a hand-written take names the side it was written for (w); if the nightly numbers have since flipped the
  // verdict, show the automatic summary until the take is rewritten, never a take arguing the other way
  const stale = tk && !tk.v && tk.w !== undefined && tk.w !== v.win;
  if (stale) tk = null;
  if (tk) { const tx = fillTake(t, tk.t); tk = tx == null ? null : {...tk, t: tx}; }   // a number it needs is missing: automatic summary
  const ids = Object.keys(t.sides);
  const verdict = tk && tk.v || v.verdict;
  const grades = tk && tk.g ? Object.fromEntries(ids.map((tm, k) => [tm, tk.g[k]])) : v.grades;
  const tone = tk && tk.v ? "win" : v.tone;
  return {v, tk, verdict, grades, tone};
}
function verdictBlock(sp, t) {
  const {v, tk, verdict, grades, tone} = shownVerdict(sp, t);
  const line = n => [...n.s.pieces.map(x => `<span class="vd-p"><b>${esc(x.i.n)}</b>${x.basis === "none" ? " no games" : ` ${f1(x.avg)}/g`}<i>${x.basis === "none" ? "" : `${x.avg - x.repl >= 0 ? "+" : "−"}${f1(Math.abs(x.avg - x.repl))} vs ${esc(x.i.pos || "")} norm`}${x.basis === "healthy" ? " · when healthy" : x.basis === "blend" ? ` · ${x.i.gp} gp, blended` : x.i.gp ? ` · ${x.i.gp} gp` : ""}${v.dyn && x.age != null ? ` · age ${Math.floor(x.age)}${x.avg ? ` · 5-yr ${x.f5 >= 1.03 ? "▲" : x.f5 <= .97 ? "▼" : "▬"}${x.f5 >= 1.03 || x.f5 <= .97 ? Math.round(Math.abs(x.f5 - 1) * 100) + "%" : " steady"}` : ""}` : ""}</i></span>`), ...n.s.open.map(i => `<span class="vd-p"><b>${esc(i.season)} ${ord(i.round)}</b> <i>pick to come</i></span>`), ...(n.s.faab ? [`<span class="vd-p"><b>$${n.s.faab}</b> <i>FAAB</i></span>`] : [])].join("");
  return `<details class="verdict ${tone}"><summary><span class="vd-k">Trade overview</span><span class="vd-v">${esc(verdict)}</span><span class="vd-g">${Object.entries(grades).map(([tm, g]) => `<span class="vd-gr" data-tip="${esc(team(sp, tm).name)}">${logo(sp, tm)}<b>${g}</b></span>`).join("")}</span></summary>
   <div class="vd-body"><p class="vd-call"><b>The JRMN desk:</b> ${linkNames(sp, tk ? esc(tk.t) : esc(v.call) + " " + v.bottom)}</p>
   ${v.dyn && !t.reversed ? linkNames(sp, dynastyRead(sp, v)) : ""}
   ${v.notes.map(n => `<div class="vd-n">${logo(sp, n.s.tm)}<div><b>${esc(n.s.name)}</b><div class="vd-ps">${linkNames(sp, line(n)) || '<span class="dim small">Nothing on record</span>'}</div></div></div>`).join("")}
   <details class="how"><summary>How is this judged?</summary><p>${v.dyn ? "From today's view of a dynasty league. Each side gets credit for what it has already banked (starter points above a typical starter at the position, wins those points swung, and title runs the players started in), plus what it still holds. Players still on the roster are valued on their per-game level (this season, recent games and last season together, weighed for whether the team was contending or rebuilding at the time), carried over the next five years on an age curve for their position, so young players still climbing gain value and veterans past their peak lose it. Injuries are weighed by how serious they are, not by the tag: a day-to-day or a short absence barely moves the grade, and in basketball the first five games back from three or more weeks out count half, since players usually start slowly and recover, while an injury expected to wipe out the rest of the season costs this season's value, and the worst ones (an Achilles, or a knee that has kept him out for weeks) also cost some of next season and a little after. With no return dates from Sleeper, the length is estimated from the body part and how long he has already been out. The five-year outlook is only part of it: help right now counts too, and counts most for contenders. A player or pick traded on is worth his share of whatever he was flipped for, followed through every later deal up to today, and a player cut is worth nothing more. A team that got older or gave up picks to win is also judged on whether it did: a title lifts its grade, and each finished season without one lowers it, most of all a missed playoffs, and unused picks are valued by round. A side's best piece counts fully and extra pieces count for less, because lineup spots are limited. Where each team stood when it made the deal (contending, on the bubble or rebuilding) decides how much weight win-now help and the future get." : "Points per game while healthy (games missed to injury don't count against anyone), compared with a typical rostered player at the same position. A side's best piece counts fully and extra pieces count for less, because lineup spots are limited. Short samples since the trade are blended with the player's full season, and unused picks are valued by round."}</p></details></div></details>`;
}
function tradeCard(sp, t) {
  if (t.partial) return partialCard(sp, t);
  const sides = Object.entries(t.sides);
  const val = items => items.reduce((a, i) => a + (i.tot || 0), 0);
  const tot = sides.reduce((a, [, it]) => a + val(it), 0) || 1;
  const d = new Date(t.day + "T12:00:00");
  return `<article class="trade"><div class="th"><span>${d.toLocaleDateString(undefined, {month: "long", day: "numeric", year: "numeric"})}</span><span class="th-r">${sides.length}-team trade${shareBtn(`trade|${sp}|${t.id}`, "Share this trade")}</span></div><div class="sides">${sides.map(([tm, items]) => `<div class="side">${tlink(sp, tm)}<div class="gets">Received</div>${items.map(i => assetLine(sp, i)).join("") || '<div class="dim small">Nothing</div>'}<div class="meter" data-tip="<b>${esc(team(sp, tm).name)}</b>${f0(val(items))} fantasy points produced since by what they received"><i style="width:${val(items) / tot * 100}%"></i></div><div class="small dim" style="margin-top:4px">${f0(val(items))} pts produced since</div></div>`).join("")}</div>${verdictBlock(sp, t)}</article>`;
}
function partialCard(sp, t) {
  const sides = Object.entries(t.sides);
  const d = new Date(t.day + "T12:00:00");
  return `<article class="trade"><div class="th"><span>${d.toLocaleDateString(undefined, {month: "long", day: "numeric", year: "numeric"})}</span><span class="th-r">${t.full ? "Full trade" : "Pieces traced"}${sides.length > 1 ? shareBtn(`trade|${sp}|${t.id}`, "Share this trade") : ""}</span></div><div class="sides">${sides.map(([tm, items]) => `<div class="side">${tlink(sp, tm)}<div class="gets">Received</div>${items.map(i => `<div class="asset"><div><b>${plink(sp, i.pid, i.n)}</b> <span class="dim small">${esc(i.pos)}</span><small>${f1(i.avg)} per game in 2026 · ${f0(i.tot)} season points</small></div><div class="v">${f0(i.tot)}</div></div>`).join("") || '<div class="dim small">Nothing</div>'}</div>`).join("") || `<div class="side dim small">This deal went through, but which players were in it can't be told for sure.</div>`}</div>${t.note ? `<p class="small dim" style="margin:0;padding:0 16px 12px">${linkNames(sp, esc(t.note))}</p>` : ""}${sides.length ? verdictBlock(sp, t) : ""}</article>`;
}
function lgTrades(sp, head, one) {
  const D = L(sp), only = one && D.trades.find(t => t.id === one);
  if (only) return head("Trade", "One deal from the trade vault.") + `<section class="band"><div class="wrap"><div class="ctop">${tradeTabs(sp, 0) || `<a href="#${sp}-trades">All trades</a>`}</div>${tradeCard(sp, only).replace('<details class="verdict', '<details open class="verdict')}<p><a href="#${sp}-trades">See all ${D.trades.length} trades</a></p></div></section>`;
  const ft = STATE[sp + "tt"] || "all", fs = STATE[sp + "ts"] || "all", q = (STATE[sp + "tq"] || "").toLowerCase();
  const list = D.trades.filter(t => (ft === "all" || t.sides[ft]) && (fs === "all" || t.day.slice(0, 4) === fs || t.s === fs) &&
    (!q || Object.values(t.sides).flat().some(i => (i.n || "").toLowerCase().includes(q))));
  after(() => {
    $("#tteam").onchange = e => { STATE[sp + "tt"] = e.target.value; route.keep = true; route(); };
    $("#tseas").onchange = e => { STATE[sp + "ts"] = e.target.value; route.keep = true; route(); };
    const qi = $("#tq"); qi.oninput = () => { STATE[sp + "tq"] = qi.value; clearTimeout(qi._t); qi._t = setTimeout(() => { route.keep = true; route(); const n = $("#tq"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); };
  });
  const tms = Object.keys(D.teams);
  const cnt = {}; D.trades.forEach(t => Object.keys(t.sides).forEach(k => cnt[k] = (cnt[k] || 0) + 1));
  const P = D.partners;
  const maxP = Math.max(...Object.values(P), 1);
  const intro = sp === "mlb" ? `All ${D.trades.length} trades of the 2026 season. Who went where was checked against every day's rosters. Points are for the full 2026 season, because baseball has no game-by-game log here.` : `All ${D.trades.length} trades in league history. Under each side is the fantasy production of everything it received since the deal, from game logs, wherever those players went next.`;
  return head("Trade vault", intro) + `
  <section class="band"><div class="wrap">
   ${DYN(sp) ? `<div class="ctop">${tradeTabs(sp, 0)}</div>` : ""}<div class="sec-h"><h2>${list.length} trade${list.length === 1 ? "" : "s"}</h2><div class="controls">
    <select id="tteam" aria-label="Team"><option value="all">All teams</option>${tms.map(t => `<option value="${esc(t)}" ${ft === t ? "selected" : ""}>${tname(sp, t)}</option>`).join("")}</select>
    <select id="tseas" aria-label="Season"><option value="all">All seasons</option>${D.seasons.map(s => `<option ${fs === s ? "selected" : ""}>${s}</option>`).join("")}</select>
    <input type="search" id="tq" placeholder="Search a player" value="${esc(STATE[sp + "tq"] || "")}" aria-label="Search a player">
   </div></div>
   <div style="display:grid;gap:14px">${list.map(t => tradeCard(sp, t)).join("") || '<p class="dim">No trades match.</p>'}</div>
  </div></section>
  <section class="band alt"><div class="wrap grid2">
   <div><div class="sec-h"><h2>Busiest traders</h2></div>${bars(Object.entries(cnt).filter(([t]) => D.teams[t]).sort((a, b) => b[1] - a[1]).map(([t, v]) => ({label: tlink(sp, t), v})), {fmt: v => v})}</div>
   <div><div class="sec-h"><h2>Trade partners</h2><p>How often each pair has dealt with each other.</p></div>
    <div class="scroll"><div class="heat" style="grid-template-columns:minmax(120px,1.4fr) repeat(${tms.length},minmax(40px,1fr));min-width:${120 + tms.length * 44}px">
     <div class="h"></div>${tms.map(t => `<div class="h" style="justify-content:center" data-tip="${esc(team(sp, t).name)}">${logo(sp, t)}</div>`).join("")}
     ${tms.map(a => `<div class="h rh">${logo(sp, a)}<span>${tname(sp, a)}</span></div>` + tms.map(b => {
       if (a === b) return `<div class="c" style="background:var(--bg2)"></div>`;
       const v = P[[a, b].sort().join("|")] || 0; const x = v / maxP;
       return `<div class="c" tabindex="0" style="background:${v ? ramp(x) : "var(--bg)"};color:${cellInk(x)}" data-tip="<b>${esc(team(sp, a).name)} and ${esc(team(sp, b).name)}</b>${v} trade${v === 1 ? "" : "s"}">${v || ""}</div>`;
     }).join("")).join("")}
    </div></div></div>
  </div></section>`;
}

// ---------- drafts ----------
const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;
function lastName(n) {
  const w = String(n).trim().split(/\s+/);
  if (w.length > 2 && SUFFIX.test(w[w.length - 1])) return w.slice(-2).join(" ");
  return w[w.length - 1];
}
function draftSeg(D, yrs, y, proj) {
  const nxt = String(+yrs[yrs.length - 1] + 1);
  return `<div class="seg" id="dyseg" role="group" aria-label="Draft">${yrs.map(s => `<button data-v="${s}" aria-pressed="${s === y}">${s} ${D.drafts[s].kind.split(" ")[0]}</button>`).join("")}${proj ? `<button data-v="proj" aria-pressed="${y === "proj"}">${nxt} Projected</button>` : ""}</div>`;
}
function projDraft(sp, seg = "") {
  const D = L(sp);
  if (!D.future_picks) return "";
  const cur = curSeason(sp), nxt = String(+cur + 1), T = (D.tables[cur] || []).filter(r => r.games || r.w + r.l + (r.tie || 0));
  if (!T.length) return "";
  const order = [...T].sort((a, b) => (a.w + (a.tie || 0) / 2) - (b.w + (b.tie || 0) / 2) || a.pf - b.pf);
  const fp = D.future_picks[nxt] || {}, rounds = D.draft_rounds || 3, n = order.length;
  const cells = Array.from({length: rounds}, (_, r) => `<div class="h num" style="font-size:18px">${r + 1}</div>` + order.map((o, i) => {
    const own = (fp[r + 1] || {})[o.t] || o.t, traded = own !== o.t;
    return `<div class="c${traded ? " tp" : ""}" tabindex="0"${traded ? pickAttr(nxt, r + 1, o.t, `Projected pick ${r + 1}.${String(i + 1).padStart(2, "0")}`) : ""} style="background:var(--bg2);padding:6px 4px;text-align:center;line-height:1.15" data-tip="<b>Pick ${r + 1}.${String(i + 1).padStart(2, "0")}</b>${esc(team(sp, own).name)}${traded ? "<br>Originally " + esc(team(sp, o.t).name) + "&#39;s. Click for the full trade." : ""}">${traded ? `<span class="tp-from">${logo(sp, o.t)}</span>` : ""}${logo(sp, own)}<br><span class="small num">${r + 1}.${String(i + 1).padStart(2, "0")}</span></div>`;
  }).join("")).join("");
  const s = L(sp).status || "";
  return `<section class="band"><div class="wrap">
   <div class="sec-h"><h2>Draft order</h2>${seg}</div>
   <p class="dim" style="margin:-4px 0 12px">${/playoff/i.test(s) ? "The regular season is over, so this is the order as it stands." : "If the season ended today."} The order is the reverse of the current standings: worst record picks first, with points for breaking ties, the same way this year's draft was set. ${/playoff/i.test(s) ? "" : esc(s) + ". It updates every day with the standings."}</p>
   <div class="scroll"><div class="heat" style="grid-template-columns:44px repeat(${n},minmax(84px,1fr));min-width:${44 + n * 88}px">
    <div class="h">Rd</div>${order.map(o => `<div class="h" style="justify-content:center;flex-direction:column;gap:2px;font-size:11px" title="${esc(team(sp, o.t).name)}">${rec(o.w, o.l, o.tie)}</div>`).join("")}
    ${cells}
   </div></div>
   ${Object.values(fp).some(x => Object.keys(x).length) ? `<p class="small dim" style="margin-top:6px"><span class="tp-key"></span> Traded pick: the big logo is the team that owns it now, the small one is the team it originally belonged to. Tap one to see the full trade.</p>` : ""}
  </div></section>`;
}
function lgDraft(sp, head) {
  const D = L(sp), yrs = Object.keys(D.drafts).sort();
  const hasProj = sp !== "mlb" && !!(D.future_picks && projDraft(sp));
  if (hasProj && STATE[sp + "dy"] === "proj") {
    after(() => document.querySelectorAll("#dyseg button").forEach(b => b.onclick = () => { STATE[sp + "dy"] = b.dataset.v; route.keep = true; route(); }));
    const nxt = String(+curSeason(sp) + 1);
    return head(`Projected ${esc(nxt)} rookie draft`, `Where every pick would land if the order were set today, and who owns it after trades.`) + projDraft(sp, draftSeg(D, yrs, "proj", true));
  }
  const y = STATE[sp + "dy"] && D.drafts[STATE[sp + "dy"]] ? STATE[sp + "dy"] : yrs[yrs.length - 1];
  const d = D.drafts[y];
  after(() => document.querySelectorAll("#dyseg button").forEach(b => b.onclick = () => { STATE[sp + "dy"] = b.dataset.v; route.keep = true; route(); }));
  const ming = D.min_games;
  const val = p => { let gp = 0, tot = 0; for (const s in p.l) { gp += p.l[s].gp; tot += p.l[s].tot; } return {gp, avg: gp ? tot / gp : 0}; };
  const vals = d.picks.map(p => val(p).avg).filter(v => v > 0);
  const hi = Math.max(...vals, 1);
  const slots = Math.max(...d.picks.map(p => p.slot));
  const rounds = d.rounds;
  const ranked = d.picks.map(p => ({...p, ...val(p)})).filter(p => p.gp >= ming).sort((a, b) => b.avg - a.avg);
  ranked.forEach((p, i) => p.vr = i + 1);
  const steals = ranked.map(p => ({...p, gain: p.no - p.vr * (d.picks.length / Math.max(ranked.length, 1))})).sort((a, b) => b.gain - a.gain).slice(0, 6);
  return head(`${esc(y)} ${esc(d.kind.toLowerCase())}`, `${d.picks.length} picks, ${rounds} rounds. Each pick is colored by the player's fantasy points per game since. Players need ${ming} games to be judged; too few shows as too soon to judge.`) + `
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>Draft board</h2>${draftSeg(D, yrs, y, hasProj)}</div>
   <div class="scroll"><div class="heat" style="grid-template-columns:44px repeat(${slots},minmax(104px,1fr));min-width:${44 + slots * 108}px">
    <div class="h">Rd</div>${Array.from({length: slots}, (_, i) => {
      const fp = d.picks.find(p => p.r === 1 && p.slot === i + 1);
      return `<div class="h" style="justify-content:center">${fp ? logo(sp, fp.t) : i + 1}</div>`;
    }).join("")}
    ${Array.from({length: rounds}, (_, r) => `<div class="h num" style="font-size:18px">${r + 1}</div>` + Array.from({length: slots}, (_, s) => {
      const p = d.picks.find(x => x.r === r + 1 && x.slot === s + 1);
      if (!p) return `<div class="c"></div>`;
      const v = val(p), x = v.avg / hi, judged = v.gp >= ming;
      const pl = player(sp, p.pid);
      const traded = p.orig && p.orig !== p.t;
      const path = traded ? `<br><br><b>Traded pick</b>Originally ${esc(team(sp, p.orig).name)}'s. Click for the full trade.` : "";
      return `<div class="c${traded ? " tp" : ""}" tabindex="0"${traded ? pickAttr(y, p.r, p.orig, `Pick ${p.no}, ${p.n}`) : ""} style="background:${judged ? ramp(x) : "var(--bg2)"};color:${judged ? cellInk(x) : "var(--dim)"};padding:4px 6px;line-height:1.2;text-align:center;font-weight:600" data-tip="${esc(path ? "" : "")}<b>#${p.no} ${esc(p.n)}</b>${esc(p.pos)} · drafted by ${esc(team(sp, p.t).name)}${p.now && p.now !== p.t ? "<br>→ now " + esc(team(sp, p.now).name) : !p.now ? "<br>→ now a free agent" : ""}<br>${judged ? f1(v.avg) + " per game over " + v.gp + " games" : v.gp ? "Too soon to judge (" + v.gp + " games)" : "No games yet"}${pl.inj ? "<br>" + esc(pl.inj) : ""}${esc(path)}">${traded ? `<span class="tp-from" title="">${logo(sp, p.orig)}</span>` : ""}${esc(lastName(p.n))}<br><span style="font-size:13px;opacity:.8">${judged ? f1(v.avg) : "–"}</span>${traded ? `<span class="tp-by">${esc(initials(team(sp, p.t).name))}</span>` : ""}</div>`;
    }).join("")).join("")}
   </div></div>${rampLegend("Fewer points per game", "More")}
   ${d.picks.some(p => p.orig && p.orig !== p.t) ? `<p class="small dim" style="margin-top:6px"><span class="tp-key"></span> Traded pick: the small logo is the team whose pick it originally was, the corner tag is the team that used it. Tap one to see the full trade.</p>` : ""}
  </div></section>
  ${tradedPicks(sp, d, y)}
  <section class="band alt"><div class="wrap">
   <div class="sec-h"><h2>Report cards</h2><p>Every team's ${esc(y)} ${esc(d.kind.toLowerCase())}, graded on what its picks have produced since.</p></div>
   ${draftCards(sp, d, ming, val)}
  </div></section>
  <section class="band"><div class="wrap grid2">
   <div><div class="sec-h"><h2>Best of the class</h2><p>Points per game, at least ${ming} games.</p></div>
    <ul class="list">${ranked.slice(0, 8).map((p, i) => `<li><span class="k">${i + 1}</span><div><b>${esc(p.n)}</b> <span class="dim small">${esc(p.pos)} · pick ${p.no}</span><small>Drafted by ${esc(team(sp, p.t).name)}${p.now && p.now !== p.t ? " → now " + esc(team(sp, p.now).name) : !p.now ? " → now a free agent" : ""}</small></div><span class="v">${f1(p.avg)}</span></li>`).join("")}</ul></div>
   <div><div class="sec-h"><h2>Steals</h2><p>Players producing far above where they were picked.</p></div>
    <ul class="list">${steals.map((p, i) => `<li><span class="k">${i + 1}</span><div><b>${esc(p.n)}</b> <span class="dim small">pick ${p.no}</span><small>${esc(team(sp, p.t).name)} · ${ord(p.vr)} best per game in the class</small></div><span class="v">${f1(p.avg)}</span></li>`).join("")}</ul></div>
  </div></section>`;
}

// ---------- records page ----------
function seasonRows(sp) {
  const D = L(sp);
  return D.seasons.flatMap(s => (D.tables[s] || []).map(r => ({...r, s, done: !!D.champs[s]?.champ})));
}
const sLab = r => `${r.s}${r.done ? "" : " so far"}`;
function recTile(sp, {lab, big, t, sub, href}) {
  return `<a class="rtile" href="${href || (t ? `#${sp}-team-${esc(t)}` : "#")}"><span class="rt-lab">${lab}</span><span class="rt-big">${big}</span>${t ? `<span class="rt-tm">${logo(sp, t)}<b>${tname(sp, t)}</b></span>` : ""}<span class="rt-sub">${sub || ""}</span></a>`;
}
function bestPlayerSeason(sp) {
  const D = L(sp), out = [];
  for (const [pid, p] of Object.entries(D.players)) for (const [s, l] of Object.entries(p.l || {})) {
    const need = Math.max(5, D.min_games || 5);
    if (l.gp >= need && l.avg) out.push({pid, s, avg: l.avg, gp: l.gp, n: p.n});
  }
  return out.sort((a, b) => b.avg - a.avg);
}
function lgRecords(sp, head) {
  const D = L(sp), R = id => D.records.find(r => r.id === id)?.rows || [];
  const S = seasonRows(sp);
  const by = (f, dir = -1) => [...S].sort((a, b) => dir * (f(a) - f(b)))[0];
  const pct = r => (r.w + r.tie / 2) / Math.max(1, r.w + r.l + r.tie);
  const hi = R("high")[0], bl = R("blowout")[0], cl = R("close")[0], rob = R("robbed")[0], sto = R("stole")[0], sh = R("shootout")[0];
  const bestRec = by(pct), mostPF = by(r => r.pf), bestAvg = by(r => r.avg), bestAP = by(r => r.apw / Math.max(1, r.apw + r.apl + r.apt)), luck = by(r => r.luck), steady = by(r => r.sd, 1);
  const st = Object.entries(D.streaks).sort((a, b) => b[1].win[0] - a[1].win[0])[0];
  const titles = [...D.alltime].sort((a, b) => b.titles - a.titles || b.pct - a.pct)[0];
  const allPct = [...D.alltime].sort((a, b) => b.pct - a.pct)[0];
  const bg = (D.best_starts[0] || D.best_games?.[0]);
  const bps = bestPlayerSeason(sp)[0];
  const act = Object.entries(D.activity).flatMap(([s, o]) => Object.entries(o).map(([t, v]) => ({s, t, ...v})));
  const trades = [...act].sort((a, b) => b.trades - a.trades)[0], adds = [...act].sort((a, b) => b.adds - a.adds)[0];
  const game = [
    hi && {lab: "Highest score", big: f1(hi.v), t: hi.t, sub: `${wkLabel(hi, sp)} vs ${tname(sp, hi.o)}`},
    bl && {lab: "Biggest blowout", big: "+" + f1(bl.v), t: bl.t, sub: `${f1(bl.tv)} to ${f1(bl.ov)} over ${tname(sp, bl.o)} · ${wkLabel(bl, sp)}`},
    cl && {lab: "Closest finish", big: f1(cl.v), t: cl.t, sub: `${f1(cl.tv)} to ${f1(cl.ov)} over ${tname(sp, cl.o)} · ${wkLabel(cl, sp)}`},
    sh && {lab: "Highest combined score", big: f1(sh.v), t: sh.t, sub: `${f1(sh.tv)} to ${f1(sh.ov)} vs ${tname(sp, sh.o)} · ${wkLabel(sh, sp)}`},
    sto && {lab: "Fewest points in a win", big: f1(sto.v), t: sto.t, sub: `Beat ${tname(sp, sto.o)} (${f1(sto.ov)}) · ${wkLabel(sto, sp)}`},
    bg && {lab: "Best single-player game", big: f1(bg.fp), t: bg.t, sub: `${esc(player(sp, bg.pid).n)} · ${esc(bg.s)} week ${bg.w}`, href: `#${sp}-hall`},
  ].filter(Boolean);
  const season = [
    {lab: "Best record", big: rec(bestRec.w, bestRec.l, bestRec.tie), t: bestRec.t, sub: sLab(bestRec)},
    {lab: "Most points in a season", big: f0(mostPF.pf), t: mostPF.t, sub: `${sLab(mostPF)} · ${f1(mostPF.avg)} a week`},
    {lab: "Best scoring average", big: f1(bestAvg.avg), t: bestAvg.t, sub: `${sLab(bestAvg)} · per week`},
    {lab: "Best all-play record", big: rec(bestAP.apw, bestAP.apl, bestAP.apt), t: bestAP.t, sub: `${sLab(bestAP)} · against every team, every week`},
    {lab: "Luckiest season", big: "+" + luck.luck.toFixed(1), t: luck.t, sub: `${sLab(luck)} · wins above what the scores earned`},
    {lab: "Most consistent", big: "±" + f1(steady.sd), t: steady.t, sub: `${sLab(steady)} · smallest week-to-week swing`},
    bps && {lab: "Best player season", big: f1(bps.avg), t: D.players[bps.pid]?.team || null, sub: `${esc(bps.n)} · ${esc(bps.s)} · per game over ${bps.gp} games`, href: `#${sp}-players`},
  ].filter(Boolean);
  const career = [
    {lab: "Longest winning streak", big: st[1].win[0], t: st[0], sub: `${st[1].win[1].join(" wk ")} to ${st[1].win[2].join(" wk ")}`},
    {lab: "Most titles", big: titles.titles, t: titles.t, sub: titles.titles ? "League championships" : "Nobody has more"},
    {lab: "Best all-time win rate", big: (allPct.pct * 100).toFixed(1) + "%", t: allPct.t, sub: `${rec(allPct.w, allPct.l, allPct.tie)} all time`},
    trades && trades.trades && {lab: "Most trades in a season", big: trades.trades, t: trades.t, sub: `${trades.s}`},
    adds && {lab: "Most pickups in a season", big: adds.adds, t: adds.t, sub: `${adds.s} · waiver and free-agent adds`},
  ].filter(Boolean);
  const top = (title, rows, f, fmt, sub) => `<div><h3 style="margin:0 0 6px">${title}</h3><ul class="list">${rows.slice(0, 5).map((r, i) => `<li><span class="k">${i + 1}</span><div>${tlink(sp, r.t)}<small>${sub(r)}</small></div><span class="v">${fmt(f(r))}</span></li>`).join("")}</ul></div>`;
  return head("Record book", "Every league record in one place: single games, seasons and all time. Season records include the current season so far; game records count regular season and playoffs.") + `
  <section class="band"><div class="wrap"><div class="sec-h"><h2>Single-game records</h2></div><div class="rgrid">${game.map(x => recTile(sp, x)).join("")}</div></div></section>
  <section class="band alt"><div class="wrap"><div class="sec-h"><h2>Season records</h2></div><div class="rgrid">${season.map(x => recTile(sp, x)).join("")}</div></div></section>
  <section class="band"><div class="wrap"><div class="sec-h"><h2>All-time records</h2></div><div class="rgrid">${career.map(x => recTile(sp, x)).join("")}</div></div></section>
  <section class="band alt"><div class="wrap"><div class="sec-h"><h2>The top fives</h2><p>Season leaderboards, every season combined.</p></div><div class="grid3">
   ${top("Most points in a season", [...S].sort((a, b) => b.pf - a.pf), r => r.pf, f0, r => sLab(r))}
   ${top("Best records", [...S].sort((a, b) => pct(b) - pct(a) || b.pf - a.pf), r => r, r => rec(r.w, r.l, r.tie), r => sLab(r))}
   ${top("Highest weekly average", [...S].sort((a, b) => b.avg - a.avg), r => r.avg, f1, r => sLab(r))}
  </div><p class="small dim" style="margin-top:14px">Looking for the top 10 of every game record? It's in the <a href="#${sp}-hall">Hall of Fame</a> record book.</p></div></section>`;
}

// ---------- wall of shame ----------
function shameCard(sp, {crime, big, t, sub, n}) {
  return `<a class="mug" href="#${sp}-team-${esc(t)}"><div class="mug-board"><span>JRMN PD</span><span>No. ${String(n).padStart(3, "0")}</span></div>
   <div class="mug-photo">${logo(sp, t, "lg")}</div>
   <div class="mug-plate"><b>${tname(sp, t)}</b><span class="mug-crime">${crime}</span></div>
   <div class="mug-big">${big}</div><div class="mug-sub">${sub}</div></a>`;
}
function lgShame(sp, head) {
  const D = L(sp), R = id => D.records.find(r => r.id === id)?.rows || [];
  const S = seasonRows(sp);
  const pct = r => (r.w + r.tie / 2) / Math.max(1, r.w + r.l + r.tie);
  const lo = R("low")[0], bl = R("blowout")[0], rob = R("robbed")[0];
  const worstRec = [...S].sort((a, b) => pct(a) - pct(b) || a.pf - b.pf)[0];
  const fewPF = [...S].sort((a, b) => a.avg - b.avg)[0];
  const mostPA = [...S].sort((a, b) => b.pa / Math.max(1, b.games) - a.pa / Math.max(1, a.games))[0];
  const unl = [...S].sort((a, b) => a.luck - b.luck)[0];
  const ls = Object.entries(D.streaks).sort((a, b) => b[1].loss[0] - a[1].loss[0])[0];
  const cold = Object.entries(D.streaks).filter(([, s]) => s.cur[0] === "L").sort((a, b) => b[1].cur[1] - a[1].cur[1])[0];
  const lastPlace = D.seasons.filter(s => D.champs[s]?.champ).map(s => ({s, r: D.tables[s][D.tables[s].length - 1]}));
  // the draft bust: earliest judged pick with the lowest output in its draft
  let bust = null;
  for (const [y, d] of Object.entries(D.drafts)) {
    const val = p => { let gp = 0, tot = 0; for (const s in p.l) { gp += p.l[s].gp; tot += p.l[s].tot; } return {gp, avg: gp ? tot / gp : 0}; };
    const judged = d.picks.map(p => ({...p, ...val(p)})).filter(p => p.gp >= D.min_games);
    if (judged.length < 6) continue;
    const sorted = [...judged].sort((a, b) => a.avg - b.avg);
    judged.forEach(p => p.pr = sorted.indexOf(p) / (sorted.length - 1));
    const cand = judged.filter(p => p.r <= 2).sort((a, b) => a.pr - b.pr)[0];
    if (cand && (!bust || cand.pr < bust.pr)) bust = {...cand, y, kind: d.kind};
  }
  const ln = D.lineup ? Object.entries(D.lineup).sort((a, b) => b[1].left - a[1].left)[0] : null;
  let n = 1;
  const cards = [
    lo && {crime: "Lowest score ever", big: f1(lo.v), t: lo.t, sub: `${wkLabel(lo, sp)}, losing to ${tname(sp, lo.o)} (${f1(lo.ov)})`},
    bl && {crime: "Worst beating ever", big: "−" + f1(bl.v), t: bl.o, sub: `${f1(bl.ov)} to ${f1(bl.tv)} against ${tname(sp, bl.t)} · ${wkLabel(bl, sp)}`},
    rob && {crime: "Lost with the most points", big: f1(rob.v), t: rob.t, sub: `Still lost to ${tname(sp, rob.o)} (${f1(rob.ov)}) · ${wkLabel(rob, sp)}`},
    {crime: "Worst season record", big: rec(worstRec.w, worstRec.l, worstRec.tie), t: worstRec.t, sub: sLab(worstRec)},
    {crime: "Weakest offense", big: f1(fewPF.avg), t: fewPF.t, sub: `${sLab(fewPF)} · points a week`},
    {crime: "Leakiest defense", big: f1(mostPA.pa / Math.max(1, mostPA.games)), t: mostPA.t, sub: `${sLab(mostPA)} · points allowed a week`},
    {crime: "Unluckiest season", big: unl.luck.toFixed(1), t: unl.t, sub: `${sLab(unl)} · wins below what the scores earned`},
    ls && {crime: "Longest losing streak", big: ls[1].loss[0], t: ls[0], sub: `${ls[1].loss[1].join(" wk ")} to ${ls[1].loss[2].join(" wk ")}`},
    cold && cold[1].cur[1] >= 2 && {crime: "Coldest right now", big: "L" + cold[1].cur[1], t: cold[0], sub: `Lost ${cold[1].cur[1]} straight and counting`},
    ln && {crime: "Benched the most points", big: f0(ln[1].left), t: ln[0], sub: `Left on the bench; bad lineups cost ${ln[1].cost} games`},
    bust && {crime: "Biggest early draft bust", big: f1(bust.avg), t: bust.t, sub: `${esc(bust.n)}, pick ${bust.no} in the ${esc(bust.y)} ${esc(bust.kind.toLowerCase())} · per game`},
  ].filter(Boolean).map(c => ({...c, n: n++}));
  // shame index: appearances in the bottom lists
  const idx = {};
  const bump = (t, k, w = 1) => { if (!t) return; (idx[t] = idx[t] || {t, pts: 0, why: {}}); idx[t].pts += w; idx[t].why[k] = (idx[t].why[k] || 0) + 1; };
  R("low").forEach(r => bump(r.t, "bottom-10 scores"));
  R("blowout").forEach(r => bump(r.o, "top-10 beatings taken"));
  R("robbed").forEach(r => bump(r.t, "heartbreak losses"));
  lastPlace.forEach(x => bump(x.r.t, "last-place finishes", 3));
  const shame = Object.values(idx).sort((a, b) => b.pts - a.pts);
  return head("Wall of Shame", "The lowest scores, the worst beatings, the unluckiest seasons and the picks nobody wants to talk about. Every number is real.") + `
  <section class="band shame"><div class="wrap"><div class="mugs">${cards.map(c => shameCard(sp, c)).join("")}</div></div></section>
  <section class="band alt"><div class="wrap grid2">
   <div><div class="sec-h"><h2>The shame index</h2><p>One point for every bottom-10 score, top-10 beating taken and heartbreak loss; three for finishing last. Hover a bar.</p></div>
    ${bars(shame.map(x => ({label: tlink(sp, x.t), v: x.pts, tip: `<b>${esc(team(sp, x.t).name)}</b>${Object.entries(x.why).map(([k, v]) => `${v} ${k}`).join("<br>")}`})), {fmt: v => v + " pts"})}</div>
   <div><div class="sec-h"><h2>Last place</h2><p>Finished dead last in the regular season.</p></div>
    ${lastPlace.length ? `<ul class="list">${lastPlace.map(x => `<li><span class="k">🚽</span><div>${tlink(sp, x.r.t)}<small>${esc(x.s)} · ${rec(x.r.w, x.r.l, x.r.tie)} · ${f1(x.r.avg)} a week</small></div><span class="v">${esc(x.s)}</span></li>`).join("")}</ul>` : `<p class="dim">No finished seasons yet. Someone's name is going here.</p>`}
    <h3 style="margin:22px 0 6px">Lowest scores ever</h3>
    <ul class="list">${R("low").slice(0, 5).map((r, i) => `<li><span class="k">${i + 1}</span><div>${tlink(sp, r.t)}<small>${wkLabel(r, sp)} vs ${tname(sp, r.o)}</small></div><span class="v">${f1(r.v)}</span></li>`).join("")}</ul></div>
  </div></section>`;
}

function tradedPicks(sp, d, yr) {
  const tp = d.picks.filter(p => p.orig && p.orig !== p.t);
  if (!tp.length) return "";
  const chip = t => `<span class="tpc">${logo(sp, t)}<span>${tname(sp, t)}</span></span>`;
  return `<section class="band"><div class="wrap">
   <div class="sec-h"><h2>Traded picks</h2><p>${tp.length} of ${d.picks.length} picks changed hands before they were used. Each row runs from the original owner, through every trade, to the team that made the pick. Tap a step to see the full trade.</p></div>
   <div class="scroll"><table><thead><tr><th>Pick</th><th>Player</th><th>Original owner</th><th>Path</th><th>Used by</th></tr></thead><tbody>
   ${tp.map(p => `<tr><td class="num" style="font-size:18px">${p.r}.${String(p.slot).padStart(2, "0")}<div class="dim small">#${p.no}</div></td><td><b>${plink(sp, p.pid, p.n)}</b><div class="dim small">${esc(p.pos)}</div></td><td>${chip(p.orig)}</td>
     <td><div class="tpath">${(p.via || []).map(v => `<span class="tpv" tabindex="0"${pickAttr(yr, p.r, p.orig, `Pick ${p.no}, ${p.n}`)} data-tip="<b>${esc(dayTxt(v.day))}</b>${esc(Array.isArray(v.from) ? v.from.map(f => team(sp, f).name).join(" / ") : team(sp, v.from).name)} traded it to ${esc(team(sp, v.to).name)}">${logo(sp, Array.isArray(v.from) ? v.from[0] : v.from)}<i>→</i>${logo(sp, v.to)}<small>${esc(v.day.slice(5).replace("-", "/"))}/${esc(v.day.slice(2, 4))}</small></span>`).join("")}</div></td><td>${chip(p.t)}</td></tr>`).join("")}
   </tbody></table></div>
  </div></section>`;
}
// ---------- one traded pick: every trade it was part of, in full ----------
const dayTxt = day => new Date(day + "T12:00:00").toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"});
const pickAttr = (y, r, orig, lab) => ` role="button" aria-haspopup="dialog" aria-label="${esc(lab)}. Show the full trade" data-pick="${esc([y, r, orig].join("|"))}"`;
function openPick(sp, y, r, orig) {
  const D = L(sp), is = i => i.k === "pick" && i.season === y && +i.round === +r && i.orig === orig;
  const list = D.trades.filter(t => Object.values(t.sides).some(a => a.some(is))).sort((a, b) => a.ms - b.ms);
  if (!list.length) return;
  const p = D.drafts[y]?.picks.find(x => x.r === +r && x.orig === orig), owner = p ? p.t : Object.entries(list[list.length - 1].sides).find(([, a]) => a.some(is))[0];
  const l = p && Object.values(p.l || {}).reduce((a, x) => ({gp: a.gp + x.gp, tot: a.tot + x.tot}), {gp: 0, tot: 0});
  let d = $("#pickd");
  if (!d) {
    d = document.createElement("dialog"); d.id = "pickd"; d.setAttribute("aria-labelledby", "pkh"); document.body.appendChild(d);
    d.addEventListener("click", e => { if (e.target === d || e.target.closest("#pkx") || e.target.closest("a[href^='#']")) d.close(); });
    d.addEventListener("close", () => document.documentElement.classList.remove("noscroll"));
    addEventListener("hashchange", () => d.open && d.close());
  }
  const row = i => is(i) ? `<div class="pk-this"><span class="pk-tag">This pick</span>${assetLine(sp, i)}</div>` : assetLine(sp, i);
  d.innerHTML = `<div class="pk-top"><div><p class="small dim">${esc(y)} draft · ${p ? `pick #${p.no}` : `round ${r}`} · traded ${list.length === 1 ? "once" : list.length === 2 ? "twice" : list.length + " times"}</p><h2 id="pkh">${p ? plink(sp, p.pid, p.n) : `${esc(y)} ${ord(+r)}-round pick`}</h2>${p ? `<p class="small dim">${esc(p.pos)} · ${l.gp ? `${f1(l.tot / l.gp)} per game over ${l.gp} games` : "no games yet"}</p>` : ""}</div><button type="button" id="pkx">Close</button></div>
   <div class="pk-body"><div class="pk-own"><div><small>Original owner</small><span class="tpc">${logo(sp, orig)}<span>${tname(sp, orig)}</span></span></div><i aria-hidden="true">→</i><div><small>${p ? "Used by" : "Owned by"}</small><span class="tpc">${logo(sp, owner)}<span>${tname(sp, owner)}</span></span></div></div>
   ${list.map((t, k) => `<article class="trade"><div class="th"><span>${dayTxt(t.day)}</span><span class="th-r">${t.reversed ? "Reversed" : list.length > 1 ? `Trade ${k + 1} of ${list.length}` : "The trade"}${shareBtn(`trade|${sp}|${t.id}`, "Share this trade")}</span></div><div class="sides">${Object.entries(t.sides).sort(([, a], [, b]) => b.some(is) - a.some(is)).map(([tm, a]) => `<div class="side">${tlink(sp, tm)}<div class="gets">Received</div>${[...a].sort((m, n) => is(n) - is(m)).map(row).join("") || '<div class="dim small">Nothing</div>'}</div>`).join("")}</div>${verdictBlock(sp, t)}</article>`).join("")}</div>`;
  hideTip(); document.documentElement.classList.add("noscroll"); d.showModal(); d.scrollTop = 0; $("#pkx").focus({preventScroll: true});
}
document.addEventListener("click", e => { const el = e.target.closest("[data-pick]"); if (el) openPick(location.hash.slice(1).split("-")[0], ...el.dataset.pick.split("|")); });
document.addEventListener("keydown", e => { const el = (e.key === "Enter" || e.key === " ") && e.target.closest?.("[data-pick]"); if (el) { e.preventDefault(); el.click(); } });
// ---------- draft report cards ----------
const GRADES = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F"];
function draftCards(sp, d, ming, val) {
  const N = d.picks.length;
  const judged = d.picks.map(p => ({...p, ...val(p)})).filter(p => p.gp >= ming);
  if (judged.length < 6) return `<p class="dim">Too soon to grade this draft: fewer than 6 picks have played ${ming} games.</p>`;
  const sorted = [...judged].sort((a, b) => a.avg - b.avg);
  judged.forEach(p => { p.pct = sorted.indexOf(p) / (sorted.length - 1); p.exp = 1 - (p.no - 1) / Math.max(1, N - 1); });
  const teams = [...new Set(d.picks.map(p => p.t))];
  const rows = teams.map(t => {
    const mine = judged.filter(p => p.t === t), all = d.picks.filter(p => p.t === t);
    if (!mine.length) return {t, inc: true, all};
    const q = mine.reduce((a, p) => a + p.pct, 0) / mine.length;
    const v = mine.reduce((a, p) => a + (p.pct - p.exp), 0) / mine.length;
    const best = [...mine].sort((a, b) => b.avg - a.avg)[0];
    const steal = [...mine].sort((a, b) => (b.pct - b.exp) - (a.pct - a.exp))[0];
    const miss = [...mine].filter(p => p.r <= Math.ceil(d.rounds / 3)).sort((a, b) => (a.pct - a.exp) - (b.pct - b.exp))[0];
    const hits = mine.filter(p => p.pct >= .75).length;
    return {t, q, v, score: q + .6 * v, best, steal, miss, hits, n: mine.length, all};
  });
  const graded = rows.filter(r => !r.inc).sort((a, b) => b.score - a.score);
  graded.forEach((r, i) => { r.g = GRADES[Math.min(GRADES.length - 1, Math.round(i / Math.max(1, graded.length - 1) * (graded.length > 8 ? 10 : 8)))]; });
  const gcol = g => g[0] === "A" ? "var(--win)" : g[0] === "B" ? "#2e86de" : g[0] === "C" ? "#d68b00" : "var(--loss)";
  const line = r => {
    if (r.g[0] === "A") return `Nailed it. ${r.hits} of ${r.n} judged picks are in the top quarter of the class.`;
    if (r.g[0] === "B") return `Solid haul, with ${esc(r.best.n)} leading the way.`;
    if (r.g[0] === "C") return `Middle of the pack. A few hits, a few shrugs.`;
    return `Rough one. Most of these picks are producing below where they went.`;
  };
  return `<div class="rcards">${[...graded, ...rows.filter(r => r.inc)].map(r => r.inc ? `<div class="rcard"><div class="rc-top">${tlink(sp, r.t)}<span class="rc-g" style="background:var(--bg2);color:var(--dim)">INC</span></div><p class="small dim">None of their ${r.all.length} picks have played ${ming} games yet.</p></div>` : `
   <div class="rcard"><div class="rc-top">${tlink(sp, r.t)}<span class="rc-g" style="background:${gcol(r.g)}">${r.g}</span></div>
    <p class="small" style="margin:0">${line(r)}</p>
    <dl class="rc-dl"><dt>Best pick</dt><dd><b>${esc(r.best.n)}</b> · pick ${r.best.no} · ${f1(r.best.avg)} per game</dd>
    ${r.steal && r.steal !== r.best && r.steal.pct - r.steal.exp > .15 ? `<dt>Steal</dt><dd><b>${esc(r.steal.n)}</b> · pick ${r.steal.no} · ${f1(r.steal.avg)} per game</dd>` : ""}
    ${r.miss && r.miss !== r.best && r.miss.pct - r.miss.exp < -.25 ? `<dt>Miss</dt><dd><b>${esc(r.miss.n)}</b> · pick ${r.miss.no} · ${f1(r.miss.avg)} per game</dd>` : ""}
    <dt>Graded on</dt><dd>${r.n} of ${r.all.length} picks with ${ming}+ games</dd></dl>
   </div>`).join("")}</div>
   <p class="small dim" style="margin-top:10px">Grades are on a curve within this draft: each pick's points per game is ranked in the class, then compared to where it was taken. Picks with fewer than ${ming} games aren't counted yet. Teams shown are the teams that made the picks.</p>`;
}

// ---------- players ----------
function lgPlayers(sp, head) {
  const D = L(sp), s = curSeason(sp);
  const ft = STATE[sp + "pt"] || "all", fp = STATE[sp + "pp"] || "all", q = (STATE[sp + "pq"] || "").toLowerCase();
  const rostered = Object.entries(D.players).filter(([, p]) => p.team);
  const poss = [...new Set(rostered.map(([, p]) => p.pos).filter(Boolean))].sort();
  const ming = D.min_games;
  const list = rostered.filter(([, p]) => (ft === "all" || p.team === ft) && (fp === "all" || p.pos === fp) && (!q || p.n.toLowerCase().includes(q)))
    .map(([pid, p]) => ({pid, ...p, cur: p.l[s] || {gp: 0, avg: 0, tot: 0, best: 0}}))
    .sort((a, b) => (b.cur.gp >= ming) - (a.cur.gp >= ming) || b.cur.avg - a.cur.avg);
  after(() => {
    $("#pteam").onchange = e => { STATE[sp + "pt"] = e.target.value; route.keep = true; route(); };
    $("#ppos").onchange = e => { STATE[sp + "pp"] = e.target.value; route.keep = true; route(); };
    const qi = $("#pq"); qi.oninput = () => { STATE[sp + "pq"] = qi.value; clearTimeout(qi._t); qi._t = setTimeout(() => { route.keep = true; route(); const n = $("#pq"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); };
  });
  const prev = D.seasons[D.seasons.length - 2];
  return head(`Every rostered player, ${esc(s)}`, `Fantasy points per game from each player's game log. Players need ${ming} games to be ranked.`) + `
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>${list.length} players</h2><div class="controls">
    <select id="pteam" aria-label="Team"><option value="all">All teams</option>${Object.keys(D.teams).map(t => `<option value="${esc(t)}" ${ft === t ? "selected" : ""}>${tname(sp, t)}</option>`).join("")}</select>
    <select id="ppos" aria-label="Position"><option value="all">All positions</option>${poss.map(p => `<option ${fp === p ? "selected" : ""}>${esc(p)}</option>`).join("")}</select>
    <input type="search" id="pq" placeholder="Search a player" value="${esc(STATE[sp + "pq"] || "")}" aria-label="Search a player">
   </div></div>
   <div class="scroll"><table><thead><tr><th>#</th><th>Player</th><th>Pos</th><th>Team</th><th class="r">Games</th><th class="r">Per game</th><th class="r">Best game</th>${prev ? `<th class="r">${prev} per game</th>` : ""}</tr></thead><tbody>
   ${list.slice(0, 200).map((p, i) => `<tr><td class="num">${p.cur.gp >= ming ? i + 1 : ""}</td><td class="name"><a class="plink" href="#${sp}-player-${esc(p.pid)}"><b>${esc(p.n)}</b></a>${p.inj ? ` <span class="tag inj">${esc(p.inj)}</span>` : ""}</td><td>${esc(p.pos)}</td><td>${tlink(sp, p.team)}</td><td class="r">${p.cur.gp}</td><td class="r"><b>${p.cur.gp >= ming ? f1(p.cur.avg) : p.cur.gp ? "Too soon" : "–"}</b></td><td class="r">${p.cur.gp && p.cur.best != null ? f1(p.cur.best) : "–"}</td>${prev ? `<td class="r">${p.l[prev]?.gp ? f1(p.l[prev].avg) : "–"}</td>` : ""}</tr>`).join("")}
   </tbody></table></div>
  </div></section>`;
}

// ===================== PLAYER PROFILES =====================
const dstr = ms => new Date(ms).toLocaleDateString("en-US", {timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric"});
const HOW = {draft: "Drafted", trade: "Trade", waiver: "Waivers", free_agent: "Free agent", commissioner: "Commissioner move"};
// Team jerseys: hub/jerseys.py puts each design on its team as `uni`: [cloth, trim, letters, chest word, font, size, slant, pattern].
const UPAT = (k, a) => {
  const R = (n, f) => Array.from({length: n}, (_, i) => f(i)).join(""), st = (d, w, o) => `<path d="${d}" stroke="${a}" stroke-width="${w}" stroke-opacity="${o}" fill="none"/>`;
  switch (k) {
    case "ice": return `<path d="M0 250 V206 ${R(12, i => `L${i * 20 + 10} ${[172, 192, 160, 186][i % 4]} L${i * 20 + 20} 208`)} V250Z" fill="${a}" fill-opacity=".34"/>`;
    case "rays": return R(18, i => { const q = i * Math.PI / 9; return st(`M110 235 L${110 + 320 * Math.cos(q)} ${235 + 320 * Math.sin(q)}`, 9, .16); });
    case "waves": return R(6, j => st(`M-10 ${150 + j * 17} ${R(8, i => `q8 -13 16 0 t16 0`)}`, 4, .3));
    case "bricks": return R(16, j => st(`M0 ${j * 16} H220 ${R(9, i => `M${i * 28 + (j % 2) * 14} ${j * 16} v16`)}`, 1.6, .55));
    case "burst": return R(12, i => { const q = i * Math.PI / 6; return `<path d="M110 150 L${110 + 260 * Math.cos(q)} ${150 + 260 * Math.sin(q)} L${110 + 260 * Math.cos(q + .26)} ${150 + 260 * Math.sin(q + .26)}Z" fill="${a}" fill-opacity=".15"/>`; });
    case "camo": return R(26, i => `<ellipse cx="${(i * 67) % 220}" cy="${(i * 43) % 250}" rx="${17 + i % 4 * 5}" ry="${8 + i % 3 * 4}" transform="rotate(${i * 37 % 60 - 30} ${(i * 67) % 220} ${(i * 43) % 250})" fill="${["#2c3518", "#7d8a48", "#3a2f1a"][i % 3]}" fill-opacity=".75"/>`);
    case "dots": return R(130, i => `<circle cx="${(i % 11) * 21 + (Math.floor(i / 11) % 2) * 10}" cy="${Math.floor(i / 11) * 21 + 6}" r="3" fill="${a}" fill-opacity=".28"/>`);
    case "pin": return R(16, i => st(`M${i * 14 + 5} 0 V250`, 1.5, .5));
    case "stars": return R(60, i => `<circle cx="${(i * 83) % 220}" cy="${(i * i * 31 + i * 17) % 250}" r="${.7 + i % 3 * .6}" fill="#fff" fill-opacity=".8"/>`);
    case "bubbles": return R(30, i => `<circle cx="${(i * 71) % 220}" cy="${250 - (i * 29) % 150}" r="${3 + i % 4 * 2}" stroke="${a}" stroke-opacity=".45" stroke-width="1.6" fill="none"/>`);
    case "worm": return R(3, j => st(`M-10 ${205 + j * 17} ${R(6, i => `q10 -20 20 0 t20 0`)}`, 6, .3));
    case "scales": return R(15, j => st(R(14, i => `M${i * 18 - 9 + (j % 2) * 9} ${j * 17} a9 11 0 0 0 18 0`), 1.6, .4));
    case "tiger": return R(9, i => `<path d="M0 ${70 + i * 21} Q34 ${72 + i * 21} ${64 - i % 2 * 14} ${84 + i * 21} Q30 ${82 + i * 21} 0 ${82 + i * 21}Z M220 ${70 + i * 21} Q186 ${72 + i * 21} ${156 + i % 2 * 14} ${84 + i * 21} Q190 ${82 + i * 21} 220 ${82 + i * 21}Z" fill="${a}"/>`);
    case "dunes": return `<path d="M0 185 Q60 150 120 188 T220 176 V250 H0Z" fill="${a}" fill-opacity=".28"/><path d="M0 214 Q70 186 130 214 T220 204 V250 H0Z" fill="${a}" fill-opacity=".4"/>`;
    case "zig": return R(3, j => `<path d="M-6 ${206 + j * 14} ${R(13, i => `l9 -9 l9 9`)}" stroke="${["#c8202f", "#1d6b3a", "#e8b93c"][j]}" stroke-width="5" fill="none"/>`);
    case "wood": return R(13, i => st(`M${i * 18} 0 Q${i * 18 + (i % 2 ? 11 : -9)} 125 ${i * 18 + 3} 250`, 2.2, .3));
    case "peaks": return `<path d="M20 250 L70 178 L92 208 L118 160 L148 206 L166 184 L206 250Z" fill="${a}" fill-opacity=".2"/>`;
  }
  return "";
};
let UID = 0;
function jersey(sp, t, num) {
  const [c, a, ink, word, font, size, slant, pat] = (t && team(sp, t).uni) || ["#2a1068", "#d9ccff", "#fff", "JRMN", "Yellowtail", 48, -9, "pin"], id = "pj" + ++UID;
  const body = sp === "nba" ? "M62 14 Q66 62 34 82 L34 232 Q110 246 186 232 L186 82 Q154 62 158 14 L138 14 Q110 56 82 14Z"
    : sp === "nfl" ? "M74 16 L36 28 Q14 40 4 92 L42 106 L46 90 L44 232 Q110 246 176 232 L174 90 L178 106 L216 92 Q206 40 184 28 L146 16 Q110 46 74 16Z"
    : "M78 16 L40 28 Q20 38 2 98 L42 116 L48 98 L46 232 Q110 246 174 232 L172 98 L178 116 L218 98 Q200 38 180 28 L142 16 L110 58Z";
  const neck = sp === "nba" ? "M82 14 Q110 56 138 14" : sp === "nfl" ? "M74 16 Q110 46 146 16" : "M78 16 L110 58 L142 16";
  const txt = (x, y, f, s, v, e) => `<text x="${x}" y="${y}" text-anchor="middle" font-family="${f}" font-size="${s}" fill="${ink}" stroke="${c}" stroke-width="${e}" stroke-linejoin="round" paint-order="stroke">${esc(v)}</text>`;
  return `<svg class="pj" viewBox="0 0 220 250" role="img" aria-label="${esc(word)} jersey${num != null ? ", number " + esc(num) : ""}"><defs><clipPath id="${id}c"><path d="${body}"/></clipPath><linearGradient id="${id}s" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".28"/><stop offset=".3" stop-color="#fff" stop-opacity=".1"/><stop offset=".72" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient></defs>
   <path d="${body}" fill="${c}"/><g clip-path="url(#${id}c)">${UPAT(pat, a)}${sp === "mlb" ? `<path d="M110 56 V250" stroke="${a}" stroke-width="2.5"/>` : ""}<path d="M0 230 Q110 244 220 230" stroke="${a}" stroke-width="6" fill="none"/><path d="${neck}" stroke="${a}" stroke-width="15" fill="none"/><path d="${neck}" stroke="${c}" stroke-width="8.5" fill="none"/><rect width="220" height="250" fill="url(#${id}s)"/></g>
   <path d="${body}" fill="none" stroke="${a}" stroke-width="4.5" stroke-linejoin="round"/>
   <g transform="rotate(${slant} 110 106)">${txt(110, 116, font, size, word, 7)}${slant < -7 ? `<path d="M64 128 Q112 119 160 125 Q112 125 64 128Z" fill="${ink}" stroke="${ink}" stroke-width="1.5"/>` : ""}</g>
   ${num != null ? txt(110, 206, "Anton", 74, num, 8) : ""}</svg>`;
}
const ACI = {fmvp: "★", champ: "🏆", mvp: "1st", pos: "◆", week: "WK", rec: "▲", pick: "①"};
// The Claude artifact holds the photos in 48 packs (data/photos-NN.json) instead of single files; the website never needs this.
const PACKS = {};
window.packPhoto = (img, key, n) => {
  img.onerror = () => { const b = img.closest(".pshot"); if (b) { b.parentElement.classList.remove("photo"); b.remove(); } };
  const f = `data/photos-${String(n).padStart(2, "0")}.json`;
  (PACKS[f] = PACKS[f] || fetch(f).then(r => { if (!r.ok) throw 0; return r.json(); })).then(j => { if (!j[key]) throw 0; img.src = "data:image/webp;base64," + j[key]; }).catch(() => img.onerror());
};
function playerPage(sp, pid) {
  const key = "prof_" + sp;
  if (!DB[key]) {
    fetch(`data/profiles-${sp}.json`, {cache: "no-cache"}).then(r => r.json()).then(j => { DB[key] = j; route.keep = true; route(); });
    return `<section class="hero band"><div class="wrap"><h1>Loading profile</h1></div></section>`;
  }
  const p = DB[key][pid]; if (!p) return `<div class="wrap band"><h2>Player not found</h2></div>`;
  const D = L(sp), cur = p.st.length && !p.st[p.st.length - 1].to ? p.st[p.st.length - 1] : null, nowT = cur ? cur.t : null;   // no team now = free agent kit, no logo
  const seas = D.seasons, all = seas.flatMap(s => (p.g?.[s] || []).map(g => ({s, w: g[0], fp: g[1], k: g[2]})));
  const mine = all.filter(g => g.k != null), sum = a => a.reduce((x, g) => x + g.fp, 0), avg = a => a.length ? sum(a) / a.length : null;
  const best = a => a.length ? Math.max(...a.map(g => g.fp)) : null;
  const starts = (s, t) => (p.sw || []).filter(x => x[0] === s && (t == null || x[2] === t)).length;
  const LK = sp === "nba" ? "Locks" : "Starts";   // basketball: weeks where one of his games counted
  const first = p.st[0], tms = [...new Set(p.st.map(x => x.t))];
  // --- season history: one line per season; the dropdown holds each team that season, how he got there, and his numbers there
  const how = (x, s) => {
    if (x.s !== s) return "Kept from last season";
    if (x.how === "draft") return `${esc(x.pick[0])}, ${ord(x.pick[2])} overall (round ${x.pick[1]}) · ${dstr(x.from)}`;
    if (x.how === "trade") return `<b class="trd">⇄ Traded</b>${x.prev ? ` from ${tname(sp, x.prev)}` : ""} · ${dstr(x.from)}${x.for?.length ? `<br>For ${linkNames(sp, esc(x.for.join(", ")))}` : ""}${x.with?.length ? `<br>Arrived with ${linkNames(sp, esc(x.with.join(", ")))}` : ""}`;
    return `${x.how === "waiver" ? "Claimed on waivers" : x.how === "commissioner" ? "Moved by the commissioner" : "Signed as a free agent"}${x.bid ? ` for $${x.bid}` : ""} · ${dstr(x.from)}`;
  };
  const left = (x, s) => x.end === "gap" ? "<br>Left the team later that season (date not in the saved ESPN files)" : x.end === "drop" && x.to && leftIn(x) === s ? `<br>Dropped · ${dstr(x.to)}` : "";
  const leftIn = x => { const i = p.st.indexOf(x), nx = p.st[i + 1]; let z = x.s; seas.forEach(s => { if (s >= x.s && all.some(g => g.s === s && g.k === i)) z = s; }); return nx && nx.s < z ? nx.s : z; };
  const nums = v => v.map(([l, n, c]) => `<span class="${c || ""}"><b>${n}</b><small>${l}</small></span>`).join("");
  const seasons = seas.map(s => {
    const g = all.filter(x => x.s === s), rows = [];
    g.forEach(x => { const q = rows[rows.length - 1]; if (q && q.k === x.k) q.g.push(x); else rows.push({k: x.k, g: [x]}); });
    p.st.forEach((x, i) => { if (x.s === s && !rows.some(r => r.k === i)) { const at = rows.findIndex(r => r.k != null && r.k > i); rows.splice(at < 0 ? rows.length : at, 0, {k: i, g: []}); } });
    if (!rows.length && sp === "mlb") rows.push({k: null, g: []});
    if (!rows.length || (sp !== "mlb" && !rows.some(r => r.k != null))) return "";
    const sw = (p.sw || []).filter(x => x[0] === s); rows.forEach(r => { r.st = 0; });
    sw.forEach(x => {                                            // each start goes to the stint it happened in, even if he had two with that team
      const c = rows.filter(r => r.k != null && p.st[r.k].t === x[2]); if (!c.length) return;
      const far = r => r.g.length ? Math.max(0, r.g[0].w - x[1], x[1] - r.g[r.g.length - 1].w) : 99;
      c.sort((m, n) => far(m) - far(n))[0].st++;
    });
    const own_ = rows.filter(r => r.k != null), chain = own_.map(r => p.st[r.k].t).filter((t, i, z) => t !== z[i - 1]), trades = own_.filter(r => p.st[r.k].s === s && p.st[r.k].how === "trade").length;
    const m = sp === "mlb", T = m ? p.tot : {gp: g.length, avg: avg(g), tot: sum(g)}, has = T.gp > 0;
    const top = nums([["Per game", has ? f1(T.avg) : "–", "main"], ["Games", T.gp || "–"], ["Total", has ? f1(T.tot) : "–", "wide"], ...(m ? [] : [[LK, sw.length, "wide"]])]);
    return `<details class="sea"><summary><span class="yr">${s}</span><span class="who">${chain.map((t, i) => `${i ? `<i aria-hidden="true">→</i>` : ""}<span class="t">${logo(sp, t)}<span class="${chain.length > 1 ? "nm" : ""}${chain.length > 2 ? " many" : ""}">${tname(sp, t)}</span></span>`).join("")}${chain.length ? "" : `<span class="dim">Not on a JRMN team</span>`}${chain.length > 1 ? `<small>${new Set(chain).size} teams${trades ? ` · ${trades} trade${trades === 1 ? "" : "s"}` : ""}</small>` : ""}</span><span class="ns">${top}</span><span class="chev" aria-hidden="true"></span></summary>
     <div class="stints">${rows.map(r => { const x = r.k == null ? null : p.st[r.k];
      return `<div class="stint"><div class="sw">${x ? `${tlink(sp, x.t)}<p>${how(x, s)}${left(x, s)}</p>` : `<span class="dim">${m ? "Never on a JRMN team" : "Not on a JRMN team"}</span>`}</div>${m ? "" : `<span class="ns">${r.g.length ? nums([["Per game", f1(avg(r.g)), "main"], ["Games", r.g.length], ["Best", f1(best(r.g))], ["Total", f1(sum(r.g)), "wide"], [LK, x ? r.st : "–"]]) : r.st ? nums([[LK, r.st]]) : `<small class="dim">${p.pos === "DEF" ? "" : "No games"}</small>`}</span>`}</div>`; }).join("")}${m && own_.length > 1 ? `<p class="small dim" style="padding-bottom:12px">Baseball has season totals only, so the numbers can't be split by team.</p>` : ""}</div></details>`;
  }).reverse().join("");
  // --- every game, shaded by the team he played for
  after(() => {
    const el = $("#pgames"); if (!el) return;
    const W = Math.max(320, el.clientWidth), H = 250, m = {l: 34, r: 8, t: 46, b: 26}, n = all.length, bw = (W - m.l - m.r) / n, mx = Math.max(...all.map(g => g.fp), 10) * 1.08;
    const Y = v => m.t + (H - m.t - m.b) * (1 - Math.max(0, v) / mx), stepY = mx > 45 ? 20 : 10;
    const seg = []; all.forEach((g, i) => { const q = seg[seg.length - 1]; if (q && q.k === g.k && q.s === g.s) q.b = i; else seg.push({k: g.k, s: g.s, a: i, b: i}); });
    const X = i => m.l + i * bw; let o = "";
    for (let v = 0; v <= mx; v += stepY) o += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--rule)"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    seg.forEach((q, j) => {
      const t = q.k == null ? null : p.st[q.k].t, w = X(q.b + 1) - X(q.a), L_ = t && team(sp, t).logo;
      if (j) o += `<line x1="${X(q.a)}" x2="${X(q.a)}" y1="8" y2="${H - m.b + 4}" stroke="${seg[j - 1].s !== q.s ? "var(--dim)" : "var(--acc)"}" stroke-width="1.5" stroke-dasharray="${seg[j - 1].s !== q.s ? "2 4" : "0"}"/>`;
      if (w > 34 && L_) o += `<image href="${esc(L_)}" x="${X(q.a) + 6}" y="8" width="26" height="26" style="clip-path:circle(50%)"/>`;
      if (t && w > 48 + team(sp, t).name.length * 9) o += `<text x="${X(q.a) + 38}" y="25" style="font-weight:700;fill:var(--ink)">${tname(sp, t)}</text>`;
      for (let i = q.a; i <= q.b; i++) { const g = all[i]; o += `<rect data-tip="<b>${f1(g.fp)} points</b>${g.s} week ${g.w}${t ? `<br>${esc(team(sp, t).name)}` : ""}" x="${X(i) + bw * .12}" y="${Y(g.fp)}" width="${Math.max(1, bw * .76)}" height="${Math.max(1, Y(0) - Y(g.fp))}" rx="${Math.min(2, bw / 4)}" fill="${t ? (q.k % 2 ? "var(--s4)" : "var(--hi)") : "var(--mute)"}"/>`; }
    });
    seas.forEach(s => { const i = all.findIndex(g => g.s === s), c = all.filter(g => g.s === s).length; if (c) o += `<text x="${X(i + c / 2)}" y="${H - 6}" text-anchor="middle" style="font-weight:700">${s}</text>`; });
    el.innerHTML = `<svg class="ch" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Fantasy points in every game">${o}</svg>`;
  });
  const tile = (n, l, s) => `<div class="tile"><div class="num">${n}</div><div class="lab">${l}</div>${s ? `<div class="small" style="opacity:.85">${s}</div>` : ""}</div>`;
  const cs = curSeason(sp), cg = all.filter(g => g.s === cs), rk = p.rk?.[cs];
  const tiles = sp === "mlb" ? [tile(f1(p.tot.tot), "Points in 2026", rk ? `${ord(rk[0])} overall` : ""), tile(f1(p.tot.avg), "Per game", `${p.tot.gp} games`), rk ? tile(`${esc(rk[2])}${rk[1]}`, "Position rank", "by total points") : "", tile(tms.length, tms.length === 1 ? "Fantasy team" : "Fantasy teams")]
    : [tile(cg.length ? f1(avg(cg)) : "–", `Per game in ${cs}`, rk ? `${esc(rk[2])}${rk[1]} · ${ord(rk[0])} overall` : ""), tile(all.length ? f1(avg(all)) : "–", "Per game since 2025", `${all.length} games`), tile(mine.length ? f1(best(mine)) : "–", "Best game", (b => b ? `${b.s} week ${b.w}` : "")(mine.reduce((a, g) => !a || g.fp > a.fp ? g : a, null))), tile(p.wl[0] + p.wl[1] + p.wl[2] ? rec(p.wl[0], p.wl[1], p.wl[2]) : "–", `Record when ${sp === "nba" ? "locked" : "started"}`, `${p.wl[0] + p.wl[1] + p.wl[2]} ${LK.toLowerCase()}`)];
  return `<section class="hero band">${ART(sp)}<div class="wrap phead ${p.pic ? "photo" : ""}">${p.pic ? `<div class="pshot ps-${sp}">${nowT && team(sp, nowT).logo ? `<img class="plogo" src="${esc(team(sp, nowT).logo)}" alt="">` : ""}<img class="pface" src="img/players/${sp}-${esc(pid)}.webp?v=${esc(p.pic)}" alt="${esc(p.n)}" onerror="packPhoto(this, '${sp}-${esc(pid)}', ${+pid % 48})"></div>` : ""}<div class="puni">${jersey(sp, nowT, p.num)}</div><div class="pinfo">
    <p class="kick">${[p.pos, p.tm, p.age ? "Age " + p.age : "", p.exp != null && sp !== "mlb" ? (p.exp ? `${ord(p.exp + 1)} season` : "Rookie") : ""].filter(Boolean).map(esc).join(" · ")}</p>
    <h1>${esc(p.n)}</h1>
    <div class="pills">${cur ? `<a class="pill pteam" href="#${sp}-team-${esc(cur.t)}">${logo(sp, cur.t)} ${tname(sp, cur.t)}</a>` : `<span class="pill">Free agent</span>`}${p.inj ? `<span class="pill">${esc(p.inj)}</span>` : ""}${first?.pick ? `<span class="pill">${esc(first.pick[0])}: ${ord(first.pick[2])} overall</span>` : ""}<span class="pill">${tms.length} JRMN team${tms.length === 1 ? "" : "s"}</span><a class="pill pteam" href="#${sp}-compare-${esc(pid)}">Compare ⇄</a><button type="button" class="pill shp" data-share="player|${sp}|${esc(pid)}">${SHARE_ICON}Share</button></div>
    ${p.pos === "DEF" && !all.length ? `<p class="lead" style="margin-top:18px">Team defenses have no game log here, so this page shows only who has owned them.</p>` : `<div class="tiles" style="margin-top:18px">${tiles.join("")}</div>`}</div></div></section>
  ${p.ac.length ? `<section class="band alt"><div class="wrap"><div class="sec-h"><h2>Accolades</h2></div><div class="acs">${p.ac.map(a => `<div class="ac ${a[0]}"><span class="aci" aria-hidden="true">${a[0] === "champ" ? realTrophy(sp, 46) : ACI[a[0]]}</span><div><b>${esc(a[2])}</b><small>${a[1] ? esc(a[1]) + " · " : ""}${esc(a[3])}</small></div></div>`).join("")}</div></div></section>` : ""}
  <section class="band"><div class="wrap"><div class="sec-h"><h2>Season history</h2><p>One line per season. Open a season for each team, trade and pickup.${sp === "nba" ? " A lock is a week where one of his games counted for his team, locked in or left in." : ""}</p></div>
   <div class="seas">${seasons}</div></div></section>
  ${all.length ? `<section class="band alt"><div class="wrap"><div class="sec-h"><h2>Every game</h2><p>Fantasy points per game. A solid line marks a new team, a dotted line a new season.</p></div><div id="pgames"></div></div></section>` : ""}`;
}

// ---------- teams ----------
function lgTeams(sp, head) {
  const D = L(sp), s = curSeason(sp);
  return head("Teams", "Pick a team for its full profile: every season, its roster, its best players, rivalries and trades.") + `
  <section class="band"><div class="wrap"><div class="grid3">${D.tables[s].map(r => `<a class="owner" href="#${sp}-team-${esc(r.t)}"><div class="lg2">${logo(sp, r.t, "lg")}<div><b style="font-size:18px">${tname(sp, r.t)}</b><span class="dim small">${esc(team(sp, r.t).owner)}</span></div></div><div class="pills" style="color:var(--ink)"><span class="tag">${ord(r.rank)} · ${rec(r.w, r.l, r.tie)}</span><span class="tag">${f1(r.avg)} a week</span>${Object.values(D.champs).some(c => c.champ === r.t) ? '<span class="tag po">Champion</span>' : ""}</div></a>`).join("")}</div></div></section>`;
}
function teamPage(sp, t) {
  const D = L(sp), T = team(sp, t);
  if (!D.teams[t]) return `<div class="wrap band"><h2>Team not found</h2></div>`;
  const s = curSeason(sp);
  const rows = D.seasons.map(ss => ({s: ss, r: D.tables[ss].find(x => x.t === t), c: D.champs[ss]})).filter(x => x.r);
  const cur = D.tables[s].find(x => x.t === t);
  const at = D.alltime.find(a => a.t === t);
  const titles = D.seasons.filter(ss => D.champs[ss].champ === t);
  const roster = (D.rosters[t] || []).map(pid => ({pid, ...player(sp, pid)}));
  const ming = D.min_games;
  const tr = D.trades.filter(x => x.sides[t]);
  const opp = Object.keys(D.teams).filter(o => o !== t).map(o => ({o, r: D.h2h[`${t}|${o}`] || [0, 0, 0]})).sort((a, b) => (b.r[0] - b.r[1]) - (a.r[0] - a.r[1]));
  const fr = (D.franchise[t] || []).slice(0, 6);
  const own = DB.owners.find(o => o[sp] === t);
  const oi = DB.owners.indexOf(own);
  const others = own ? SPORTS.filter(x => x !== sp && own[x]) : [];
  const ln = D.lineup && D.lineup[t];
  const ss = STATE[sp + "tw"] || s;
  after(() => {
    const el = $("#tw"); if (!el) return;
    const G = D.grid[ss][t] || {}; const weeks = D.race[ss].weeks;
    weekBars(el, sp, weeks.map(w => ({w, ...G[w]})));
    document.querySelectorAll("#twseg button").forEach(b => b.onclick = () => { STATE[sp + "tw"] = b.dataset.v; route.keep = true; route(); });
  });
  const st = D.streaks[t];
  return `<section class="hero band">${ART(sp)}<div class="wrap thead">
    ${logo(sp, t, "xl")}
    <div class="t"><span class="kick">${SPORT[sp].label} · ${esc(D.name)} · managed by <a href="#owner-${oi}" style="color:#fff">${esc(own ? ownerLabel(own) : T.owner)}</a></span><h1>${esc(T.name)}</h1>
    <div class="pills">${titles.map(x => `<span class="pill" style="background:#fff;color:var(--deep)">${x} champion</span>`).join("")}${cur ? `<span class="pill">${esc(s)}: ${ord(cur.rank)}, ${rec(cur.w, cur.l, cur.tie)}</span>` : ""}<span class="pill">All time ${rec(at.w, at.l, at.tie)}</span>${st.cur[1] > 1 ? `<span class="pill">${st.cur[1]} straight ${st.cur[0] === "W" ? "wins" : "losses"}</span>` : ""}${others.map(x => `<a class="pill" href="#${x}-team-${esc(own[x])}" style="text-decoration:none">Also runs ${esc(team(x, own[x]).name)} ›</a>`).join("")}</div></div>
  </div></section>
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>Week by week</h2>${seasonSeg(sp, sp + "tw", "twseg")}<p>Bars are the team's score; the marker is what the opponent scored. Hover a week.</p></div>
   <svg class="chart" id="tw" role="img" aria-label="Weekly scores" style="height:280px"></svg>
   <div class="legend"><span style="width:14px;height:14px;border-radius:3px;background:var(--win)"></span>Win <span style="width:14px;height:14px;border-radius:3px;background:var(--mute)"></span>Loss <span style="width:16px;height:3px;background:var(--acc)"></span>Opponent's score</div>
  </div></section>
  <section class="band alt"><div class="wrap grid2">
   <div><div class="sec-h"><h2>Season by season</h2></div>
    <div class="scroll"><table><thead><tr><th>Season</th><th class="r">Finish</th><th class="r">Record</th><th class="r">All-play</th><th class="r">Points</th><th class="r">Luck</th></tr></thead><tbody>${rows.map(x => `<tr><td><b>${x.s}</b>${x.c.champ === t ? ' <span class="tag po">Champion</span>' : x.c.runner === t ? ' <span class="tag">Runner-up</span>' : ""}</td><td class="r">${ord(x.r.rank)}</td><td class="r"><b>${rec(x.r.w, x.r.l, x.r.tie)}</b></td><td class="r">${rec(x.r.apw, x.r.apl, x.r.apt)}</td><td class="r">${f1(x.r.pf)}</td><td class="r">${x.r.luck >= 0 ? "+" : ""}${x.r.luck.toFixed(1)}</td></tr>`).join("")}</tbody></table></div>
    ${ln ? `<div class="card" style="margin-top:22px"><h3>Lineup IQ</h3><p><span class="num" style="font-size:40px">${ln.pct.toFixed(1)}%</span> of the best possible lineup. ${f0(ln.left)} points left on the bench; ${ln.cost} loss${ln.cost === 1 ? "" : "es"} the bench could have won.</p></div>` : ""}
    ${fr.length ? `<div class="card" style="margin-top:22px"><h3>Franchise players</h3><p class="dim small">Most points scored in this team’s starting lineup.</p>
    ${bars(fr.map(([pid, v]) => ({label: `<b>${esc(player(sp, pid).n)}</b>`, v})), {fmt: f0})}</div>` : `<div class="card" style="margin-top:22px"><h3>Top players</h3><p class="dim small">Most fantasy points on the current roster this season.</p>${bars(roster.slice(0, 6).map(p => ({label: `<b>${esc(p.n)}</b>`, v: p.l?.[s]?.tot || 0})), {fmt: f0})}</div>`}
   </div>
   <div><div class="sec-h"><h2>Rivalries</h2><p>All-time record against every team.</p></div>
    ${bars(opp.map(x => ({label: tlink(sp, x.o), v: x.r[0] - x.r[1], tip: `<b>vs ${esc(team(sp, x.o).name)}</b>${rec(...x.r)}`})), {fmt: v => (v > 0 ? "+" : "") + v, diverging: true, max: Math.max(1, ...opp.map(x => Math.abs(x.r[0] - x.r[1])))})}
    <p class="note">Bars show wins minus losses; hover for the record.</p></div>
  </div></section>
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>Roster</h2><p>${esc(s)} fantasy points per game. ${ming} games to be judged.</p></div>
   <div class="scroll"><table><thead><tr><th>Player</th><th>Pos</th><th class="r">Age</th><th class="r">Games</th><th class="r">Per game</th><th class="r">Best</th></tr></thead><tbody>${roster.map(p => { const c = p.l?.[s] || {gp: 0}; return `<tr><td class="name"><a class="plink" href="#${sp}-player-${esc(p.pid)}"><b>${esc(p.n)}</b></a>${p.inj ? ` <span class="tag inj">${esc(p.inj)}</span>` : ""}</td><td>${esc(p.pos)}</td><td class="r">${p.age || "–"}</td><td class="r">${c.gp}</td><td class="r"><b>${c.gp >= ming ? f1(c.avg) : c.gp ? "Too soon" : "–"}</b></td><td class="r">${c.gp && c.best != null ? f1(c.best) : "–"}</td></tr>`; }).join("")}</tbody></table></div>
  </div></section>
  ${D.trades.length ? `<section class="band alt"><div class="wrap">
   <div class="sec-h"><h2>Trades</h2><p>${tr.length} deal${tr.length === 1 ? "" : "s"}.</p></div>
   <div style="display:grid;gap:14px">${tr.map(x => tradeCard(sp, x)).join("") || '<p class="dim">No trades yet.</p>'}</div>
  </div></section>` : ""}`;
}
function weekBars(el, sp, data) {
  const draw = () => {
    const W = el.clientWidth || 600, H = el.clientHeight || 280, m = {l: 40, r: 10, t: 12, b: 28};
    const mx = Math.max(...data.map(d => Math.max(d.p || 0, d.o || 0)), 1) * 1.08;
    const bw = (W - m.l - m.r) / data.length;
    const Y = v => H - m.b - v / mx * (H - m.t - m.b);
    const ticks = [0, .25, .5, .75, 1].map(f => Math.round(mx * f / 10) * 10);
    let o = `<g class="grid">${ticks.map(t => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${m.l - 6}" y="${Y(t) + 4}" text-anchor="end">${t}</text>`).join("")}</g>`;
    o += data.map((d, i) => {
      if (d.p == null) return "";
      const x = m.l + i * bw + bw * .18, w = Math.max(2, bw * .64);
      const col = d.r === "W" ? "var(--win)" : d.r === "L" ? "var(--mute)" : "var(--s4)";
      return `<g data-tip="<b>Week ${d.w}: ${d.r === "W" ? "Won" : d.r === "L" ? "Lost" : "Tied"}</b>${f1(d.p)} to ${f1(d.o)} vs ${esc(team(sp, d.vs).name)}"><rect x="${x}" y="${Y(d.p)}" width="${w}" height="${Y(0) - Y(d.p)}" rx="3" fill="${col}"/><line x1="${x - 3}" x2="${x + w + 3}" y1="${Y(d.o)}" y2="${Y(d.o)}" stroke="var(--acc)" stroke-width="3"/><rect x="${m.l + i * bw}" y="0" width="${bw}" height="${H}" fill="transparent"/>${bw > 22 ? `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${d.w}</text>` : ""}</g>`;
    }).join("");
    el.setAttribute("viewBox", `0 0 ${W} ${H}`); el.innerHTML = o;
  };
  const ro = new ResizeObserver(draw); ro.observe(el); draw();
}

// ===================== OWNERS =====================
const ownerLabel = o => o.name;
function owners() {
  const f = STATE.ownf || "all";
  const O = DB.owners.map((o, i) => ({...o, i})).filter(o => f === "all" || (f === "multi" ? SPORTS.filter(x => o[x]).length > 1 : o[f]));
  after(() => document.querySelectorAll("#ownseg button").forEach(b => b.onclick = () => { STATE.ownf = b.dataset.v; route.keep = true; route(); }));
  const multi = DB.owners.map((o, i) => ({...o, i, ...combined(o)})).filter(o => o.n > 1).sort((a, b) => b.pct - a.pct);
  return `<section class="hero band">${COURT}<div class="wrap"><p class="kick">${DB.owners.length} managers across three leagues</p><h1>Owners</h1><p style="color:var(--chalk);max-width:60ch">Every manager and every team they run. Filter by league, then pick one for their profile.</p></div></section>
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>Managers</h2><div class="seg chips" id="ownseg" role="group" aria-label="Filter">${[["all", "All"], ["multi", "Two or more leagues"], ["nba", "Basketball"], ["nfl", "Football"], ["mlb", "Baseball"]].map(([k, n]) => `<button data-v="${k}" aria-pressed="${f === k}">${n}</button>`).join("")}</div></div>
   <div class="grid3">${O.map(o => `<a class="owner" href="#owner-${o.i}"><span class="who">${esc(ownerLabel(o))}</span>
     ${SPORTS.filter(sp => o[sp]).map(sp => { const r = L(sp).tables[curSeason(sp)].find(x => x.t === o[sp]); return `<div class="lg2">${logo(sp, o[sp], "md")}<div><b>${tname(sp, o[sp])}</b><span class="dim small">${SPORT[sp].label} · ${r ? ord(r.rank) + ", " + rec(r.w, r.l, r.tie) : ""}</span></div></div>`; }).join("")}
   </a>`).join("")}</div>
   
  </div></section>
  <section class="band alt"><div class="wrap">
   <div class="sec-h"><h2>Multi-sport standings</h2><p>Managers in two or more leagues, ranked by combined regular-season win rate across every season.</p></div>
   ${bars(multi.map(o => ({label: `<a href="#owner-${o.i}" style="font-weight:700;text-decoration:none">${esc(ownerLabel(o))}</a>`, v: o.pct * 100, tip: `<b>${esc(ownerLabel(o))}</b>Combined ${rec(o.w, o.l, o.t)} · ${o.titles} title${o.titles === 1 ? "" : "s"}`})), {fmt: v => v.toFixed(1) + "%", max: 100})}
  </div></section>`;
}
function combined(o) {
  let w = 0, l = 0, t = 0, titles = 0, n = 0;
  for (const sp of SPORTS) if (o[sp]) { const a = L(sp).alltime.find(x => x.t === o[sp]); if (!a) continue; n++; w += a.w; l += a.l; t += a.tie; titles += a.titles; }
  return {w, l, t, titles, n, pct: (w + t / 2) / Math.max(1, w + l + t)};
}
function ownerPage(i) {
  const o = DB.owners[+i];
  if (!o) return `<div class="wrap band"><h2>Owner not found</h2></div>`;
  const c = combined(o);
  const sps = SPORTS.filter(sp => o[sp]);
  return `<section class="hero band">${FELT}<div class="wrap"><p class="kick"><a href="#owners" style="color:#fff">Owners</a> · ${sps.map(sp => SPORT[sp].label).join(", ")}</p><h1>${esc(ownerLabel(o))}</h1>
   <div class="tiles" style="margin-top:18px"><div class="tile"><div class="lab">Combined record</div><div class="num">${rec(c.w, c.l, c.t)}</div></div><div class="tile"><div class="lab">Win rate</div><div class="num">${(c.pct * 100).toFixed(1)}%</div></div><div class="tile"><div class="lab">Titles</div><div class="num">${c.titles}</div></div><div class="tile"><div class="lab">Leagues</div><div class="num">${sps.length}</div></div></div></div></section>
  <section class="band"><div class="wrap grid3">${sps.map(sp => {
    const D = L(sp), t = o[sp], at = D.alltime.find(a => a.t === t), cur = D.tables[curSeason(sp)].find(x => x.t === t);
    const fr = (D.franchise[t] || []).slice(0, 3).map(([pid]) => player(sp, pid).n);
    const top = fr.length ? fr : (D.rosters[t] || []).slice(0, 3).map(pid => player(sp, pid).n);
    return `<a class="owner" href="#${sp}-team-${esc(t)}" style="gap:14px"><span class="dim small">${SPORT[sp].label} · ${esc(D.name)}</span><div class="lg2">${logo(sp, t, "lg")}<div><b style="font-size:22px">${tname(sp, t)}</b><span class="dim small">${esc(curSeason(sp))}: ${cur ? ord(cur.rank) + ", " + rec(cur.w, cur.l, cur.tie) : ""}</span></div></div>
     <div class="pills" style="color:var(--ink)"><span class="tag">All time ${rec(at.w, at.l, at.tie)}</span><span class="tag">${f1(at.avg)} a week</span>${at.titles ? `<span class="tag po">${at.titles} title${at.titles > 1 ? "s" : ""}</span>` : ""}${D.trades.length ? `<span class="tag">${D.trades.filter(x => x.sides[t]).length} trades</span>` : ""}</div>
     <div class="small dim">${fr.length ? "Franchise players" : "Top players"}: ${top.map(esc).join(", ")}</div><span style="font-weight:700;color:var(--hi)">Open team profile ›</span></a>`;
  }).join("")}</div></section>` + ownerExtras(i);
}

// ===================== RIVALRIES + TROPHIES =====================
const surname = n => String(n).trim().split(/\s+/).slice(-1)[0].toLowerCase();
const pokerId = o => (DB.poker.people.find(p => surname(p.full) === surname(o.name)) || {}).id;
const ownerIdx = name => DB.owners.findIndex(o => o.name === name);
const firstName = o => o.name.split(" ")[0];

// all-time record of owner a against owner b, per league, plus poker
function ownerH2H(a, b) {
  const out = {w: 0, l: 0, t: 0, legs: [], poker: null};
  for (const sp of SPORTS) {
    const ta = a[sp], tb = b[sp];
    if (!ta || !tb || ta === tb) continue;
    const r = L(sp).h2h[`${ta}|${tb}`];
    if (!r || r[0] + r[1] + r[2] === 0) continue;
    const po = Object.values(L(sp).playoffs || {}).flat().filter(g => (g.a === ta && g.b === tb) || (g.a === tb && g.b === ta));
    const recent = [];
    for (const s of L(sp).seasons) for (const [wk, g] of Object.entries(L(sp).grid[s][ta] || {})) if (g.vs === tb) recent.push({s, w: +wk, p: g.p, o: g.o, r: g.r});
    recent.sort((x, y) => x.s === y.s ? x.w - y.w : x.s < y.s ? -1 : 1);
    out.legs.push({sp, ta, tb, r, po, recent});
    out.w += r[0]; out.l += r[1]; out.t += r[2];
  }
  const pa = pokerId(a), pb = pokerId(b);
  if (pa && pb) {
    let wa = 0, wb = 0, cash = 0, n = 0;
    for (const tour of DB.poker.tours) {
      const ra = tour.results.find(r => r.p === pa), rb = tour.results.find(r => r.p === pb);
      if (!ra || !rb) continue;
      n++; cash += ra.cash - rb.cash;
      if (ra.place < rb.place) wa++; else if (rb.place < ra.place) wb++;
    }
    if (n) out.poker = {wa, wb, cash, n, pa, pb};
  }
  out.n = out.w + out.l + out.t;
  return out;
}

const TROPHY_PTS = {champ: 10, runner: 5, reg: 4, gold: 6, silver: 3, bronze: 2, minorgold: 3, minorsilver: 2, minorbronze: 1, record: 2, money: 4};
function trophies(o) {
  const out = [];
  for (const sp of SPORTS) {
    const t = o[sp]; if (!t) continue;
    const D = L(sp), lab = SPORT[sp].label;
    for (const [s, c] of Object.entries(D.champs)) {
      if (!c.champ) continue;
      if (c.champ === t) out.push({k: "champ", sp, title: `${lab} champion`, sub: `${s} · ${team(sp, t).name}`});
      if (c.runner === t) out.push({k: "runner", sp, title: `${lab} runner-up`, sub: `${s} · ${team(sp, t).name}`});
      const top = D.tables[s]?.[0];
      if (top && top.t === t) out.push({k: "reg", sp, title: `${lab} regular-season winner`, sub: `${s} · ${rec(top.w, top.l, top.tie)}`});
    }
    const hi = D.records.find(r => r.id === "high")?.rows[0];
    if (hi && hi.t === t) out.push({k: "record", sp, title: `${lab} highest score ever`, sub: `${f1(hi.v)} · ${wkLabel(hi, sp)}`});
    const st = Object.entries(D.streaks).sort((x, y) => y[1].win[0] - x[1].win[0])[0];
    if (st && st[0] === t) out.push({k: "record", sp, title: `${lab} longest win streak`, sub: `${st[1].win[0]} straight`});
  }
  const pid = pokerId(o);
  if (pid) {
    for (const tour of DB.poker.tours) tour.medals.forEach((m, i) => {
      if (m !== pid) return;
      const k = (tour.kind === "minor" ? "minor" : "") + ["gold", "silver", "bronze"][i];
      out.push({k, sp: "poker", title: `Poker ${["gold", "silver", "bronze"][i]}`, sub: tour.name});
    });
    if (pokerTotals()[0].p === pid) out.push({k: "money", sp: "poker", title: "Poker money leader", sub: `All time · ${money(pokerTotals()[0].cash)}`});
  }
  return out;
}
const trophyScore = list => list.reduce((a, x) => a + (TROPHY_PTS[x.k] || 0), 0);
const TCOL = {champ: ["#ffe08a", "#c99a12"], runner: ["#eef1f6", "#9aa3b2"], reg: ["#c9b6ff", "#5b2bd6"], record: ["#ff9f87", "#c2361a"], money: ["#9be8b4", "#1f8a4c"],
  gold: ["#ffe08a", "#c99a12"], silver: ["#eef1f6", "#9aa3b2"], bronze: ["#f3b98a", "#a8612e"], minorgold: ["#ffe08a", "#c99a12"], minorsilver: ["#eef1f6", "#9aa3b2"], minorbronze: ["#f3b98a", "#a8612e"]};
let TROPHY_N = 0;
function trophySvg(x, size = 64) {
  const [hi, lo] = TCOL[x.k] || TCOL.reg, id = "tg" + (TROPHY_N++);
  const g = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset="1" stop-color="${lo}"/></linearGradient></defs>`;
  let body;
  if (x.sp === "poker" && x.k !== "money") {
    const n = x.k.endsWith("gold") ? 1 : x.k.endsWith("silver") ? 2 : 3;
    body = `<path d="M22 4 L32 26 L42 4Z" fill="#5b2bd6"/><path d="M27 4 L32 18 L37 4Z" fill="#ff7650"/><circle cx="32" cy="40" r="19" fill="url(#${id})" stroke="${lo}" stroke-width="2.5"/><circle cx="32" cy="40" r="13" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/><text x="32" y="46.5" text-anchor="middle" font-family="Anton" font-size="18" fill="#3a2a08">${n}</text>`;
  } else if (x.k === "money") {
    body = `<ellipse cx="32" cy="50" rx="22" ry="7" fill="${lo}"/><rect x="10" y="30" width="44" height="20" fill="url(#${id})"/><ellipse cx="32" cy="30" rx="22" ry="7" fill="${hi}" stroke="${lo}" stroke-width="2"/>${[0, 1, 2, 3, 4, 5].map(k => `<rect x="${12 + k * 7.5}" y="32" width="3" height="16" fill="#fff" opacity=".55"/>`).join("")}<text x="32" y="34" text-anchor="middle" font-family="Anton" font-size="10" fill="#0d3a20">$</text>`;
  } else if (x.k === "record") {
    body = `<path d="M32 4 L39 22 L58 23 L43 35 L48 54 L32 43 L16 54 L21 35 L6 23 L25 22Z" fill="url(#${id})" stroke="${lo}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="32" cy="30" r="6" fill="#fff" opacity=".6"/>`;
  } else if (["nba", "nfl", "mlb"].includes(x.sp)) {
    const big = x.k === "champ";
    const base = `<rect x="${big ? 15 : 18}" y="51" width="${big ? 34 : 28}" height="8" rx="2" fill="#2a1068"/><rect x="${big ? 18 : 21}" y="53.5" width="${big ? 28 : 22}" height="2" rx="1" fill="${hi}" opacity=".7"/>`;
    if (x.k === "reg") {
      const st = `stroke="#c99a12" stroke-linejoin="round" stroke-linecap="round" fill="none"`;
      body = {nba: `<path d="M32 30 V51" ${st} stroke-width="5"/><rect x="8" y="5" width="48" height="31" rx="2" fill="url(#${id})" stroke="#e9b93c" stroke-width="3"/><rect x="24" y="13" width="16" height="13" fill="none" stroke="#fff" stroke-width="2"/><path d="M25 30 L28 42 H36 L39 30 M29 30 L34 42 M35 30 L30 42" stroke="#fff" stroke-width="1.3" fill="none"/><path d="M23 29 H41" stroke="#ff7650" stroke-width="3.4" stroke-linecap="round"/>`,
        nfl: `<path d="M32 51 V38 M12 38 H52 M12 38 V6 M52 38 V6" ${st} stroke-width="4"/><path d="M12 5 L21 8 L12 12Z M52 5 L61 8 L52 12Z" fill="#5b2bd6"/><g transform="rotate(-35 32 21)"><ellipse cx="32" cy="21" rx="12.5" ry="7.5" fill="#8a4a24" stroke="#4d260f" stroke-width="1.6"/><path d="M26 21 H38 M29 19 V23 M32 19 V23 M35 19 V23" stroke="#fff" stroke-width="1.5"/></g>`,
        mlb: `<path d="M12 7 L50 47 M52 7 L14 47" stroke="#c58a4a" stroke-width="5.5" stroke-linecap="round"/><path d="M17 11 H47 V29 L32 45 L17 29Z" fill="url(#${id})" stroke="#e9b93c" stroke-width="3" stroke-linejoin="round"/><circle cx="32" cy="24" r="8" fill="#fff" stroke="#b9b2a4"/><path d="M27 18 Q30 24 27 30 M37 18 Q34 24 37 30" stroke="#d22" stroke-width="1.3" fill="none"/>`}[x.sp] + base;
    } else if (x.sp === "nba") {
      // ball dropping into a net, on a tapered stem
      body = `<path d="M24 34 L40 34 L36 51 L28 51Z" fill="url(#${id})" stroke="${lo}" stroke-width="2"/><path d="M22 27 H42 L40 34 H24Z" fill="${lo}"/><path d="M25 28 L28 34 M30 28 L31 34 M34 28 L33 34 M39 28 L36 34" stroke="#fff" stroke-opacity=".7" stroke-width="1.2"/>
      <circle cx="32" cy="15" r="12" fill="url(#${id})" stroke="${lo}" stroke-width="2"/><path d="M20 15 H44 M32 3 V27 M23.5 6.5 Q29 15 23.5 23.5 M40.5 6.5 Q35 15 40.5 23.5" fill="none" stroke="${lo}" stroke-width="1.6"/><path d="M26 9 Q28 7 31 6.5" stroke="#fff" stroke-opacity=".7" stroke-width="2" fill="none" stroke-linecap="round"/>` + base;
    } else if (x.sp === "nfl") {
      // football standing on a tall tapered column
      body = `<path d="M29 27 L35 27 L38 51 L26 51Z" fill="url(#${id})" stroke="${lo}" stroke-width="2"/><path d="M30 31 L31 47" stroke="#fff" stroke-opacity=".6" stroke-width="2" stroke-linecap="round"/>
      <g transform="rotate(-35 32 15)"><ellipse cx="32" cy="15" rx="16" ry="9.5" fill="url(#${id})" stroke="${lo}" stroke-width="2"/><path d="M24 15 H40" stroke="#fff" stroke-width="1.8"/>${[27, 30, 33, 36].map(xx => `<path d="M${xx} 13 V17" stroke="#fff" stroke-width="1.5"/>`).join("")}<path d="M19 11 Q22 8 26 7" stroke="#fff" stroke-opacity=".7" stroke-width="1.8" fill="none" stroke-linecap="round"/></g>` + base;
    } else {
      // a ring of pennant flags around a ball on a round base
      const flags = [-60, -30, 0, 30, 60].map(r => `<g transform="rotate(${r} 32 40)"><path d="M32 40 V8" stroke="${lo}" stroke-width="1.6"/><path d="M32 8 L41 11.5 L32 15Z" fill="url(#${id})" stroke="${lo}" stroke-width="1"/></g>`).join("");
      body = flags + `<circle cx="32" cy="27" r="7" fill="#fff" stroke="${lo}" stroke-width="1.5"/><path d="M27.3 22.5 Q30 27 27.3 31.5 M36.7 22.5 Q34 27 36.7 31.5" stroke="#e24" stroke-width="1.1" fill="none"/>
      <path d="M17 40 Q32 34 47 40 L44 51 H20Z" fill="url(#${id})" stroke="${lo}" stroke-width="2"/><path d="M21 43 Q32 39 43 43" stroke="#fff" stroke-opacity=".6" stroke-width="1.8" fill="none"/>` + base;
    }
    if (big) body += `<path d="M52 6 l1.6 3.4 3.7.4 -2.8 2.5 .8 3.6 -3.3-1.9 -3.3 1.9 .8-3.6 -2.8-2.5 3.7-.4z" fill="#ffd34d"/>`;
  } else {
    const big = x.k === "champ";
    body = `<path d="M18 8 H46 V22 Q46 38 32 40 Q18 38 18 22Z" fill="url(#${id})" stroke="${lo}" stroke-width="2.5"/><path d="M18 12 Q6 12 8 22 Q10 30 20 30 M46 12 Q58 12 56 22 Q54 30 44 30" fill="none" stroke="${lo}" stroke-width="3.5"/><rect x="28" y="40" width="8" height="8" fill="${lo}"/><rect x="${big ? 16 : 19}" y="48" width="${big ? 32 : 26}" height="9" rx="2" fill="#2a1068"/><path d="M24 12 Q24 26 31 32" stroke="#fff" stroke-opacity=".6" stroke-width="3" fill="none" stroke-linecap="round"/>${big ? `<path d="M32 14 l2.4 5 5.4.6 -4 3.6 1.2 5.3 -5-2.8 -5 2.8 1.2-5.3 -4-3.6 5.4-.6z" fill="#fff" opacity=".85"/>` : ""}`;
  }
  return `<svg class="trophy" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">${g}${body}</svg>`;
}
const SPORT_ICON = {nba: "🏀", nfl: "🏈", mlb: "⚾", poker: "♠"};
// ---------- realistic league trophies (Hall of Fame champions) ----------
let RT_N = 0;
function realTrophy(sp, size = 150) {
  const u = "rt" + (RT_N++);
  const metal = (id, stops) => `<linearGradient id="${u}${id}" x1="0" x2="1" y1="0" y2="0">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient>`;
  const GOLD = [[0, "#7a5410"], [.18, "#c9962e"], [.38, "#fff2b8"], [.5, "#f2cd63"], [.7, "#b07d1c"], [.86, "#e9c25a"], [1, "#6b4a0c"]];
  const SILV = [[0, "#5d6470"], [.2, "#aeb6c2"], [.4, "#ffffff"], [.52, "#dfe4ea"], [.72, "#8b939f"], [.88, "#d4d9e0"], [1, "#4b515b"]];
  const base = (w, metalId) => `
    <ellipse cx="60" cy="150" rx="${w}" ry="6" fill="#000" opacity=".25"/>
    <path d="M${60 - w} 128 H${60 + w} V146 Q60 152 ${60 - w} 146Z" fill="url(#${u}wood)"/>
    <ellipse cx="60" cy="128" rx="${w}" ry="4.5" fill="#1d1622"/>
    <path d="M${60 - w} 135 H${60 + w} V139 Q60 143 ${60 - w} 139Z" fill="url(#${u}${metalId})"/>`;
  const defs = `<defs>${metal("g", GOLD)}${metal("s", SILV)}
    <linearGradient id="${u}wood" x1="0" x2="1"><stop offset="0" stop-color="#0d0a10"/><stop offset=".45" stop-color="#3a3140"/><stop offset="1" stop-color="#0d0a10"/></linearGradient>
    <radialGradient id="${u}gb" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff6cf"/><stop offset=".35" stop-color="#f0c75a"/><stop offset=".8" stop-color="#9c6d14"/><stop offset="1" stop-color="#5e400a"/></radialGradient>
    <radialGradient id="${u}sb" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#d8dde4"/><stop offset=".8" stop-color="#7f8793"/><stop offset="1" stop-color="#4a505a"/></radialGradient>
    <radialGradient id="${u}wb" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#ece7dc"/><stop offset="1" stop-color="#9c968b"/></radialGradient></defs>`;
  let body = "";
  if (sp === "poker") {
    // championship bracelet: gold link band on a velvet cushion, diamond-set face plate with a spade
    const cx = 60, cy = 74, rx = 40, ry = 27;
    const pt = (t, r = 1) => [cx + Math.cos(t) * rx * r, cy + Math.sin(t) * ry * r];
    const arc = (a0, a1) => { const [x0, y0] = pt(a0), [x1, y1] = pt(a1); return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${rx} ${ry} 0 0 ${a1 > a0 ? 1 : 0} ${x1.toFixed(1)} ${y1.toFixed(1)}`; };
    const seams = (a0, a1, n, w) => Array.from({length: n - 1}, (_, k) => { const t = a0 + (a1 - a0) * (k + 1) / n; const nx = Math.cos(t) / rx, ny = Math.sin(t) / ry, l = Math.hypot(nx, ny), [x, y] = pt(t), h = w / 2 - .4; return `<path d="M${(x - nx / l * h).toFixed(1)} ${(y - ny / l * h).toFixed(1)} L${(x + nx / l * h).toFixed(1)} ${(y + ny / l * h).toFixed(1)}" stroke="#5e400a" stroke-width=".8" opacity=".8"/>`; }).join("");
    const studs = Array.from({length: 10}, (_, k) => { const t = Math.PI * (.06 + k * .098); if (t > Math.PI * .3 && t < Math.PI * .7) return ""; const [x, y] = pt(t); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.7" fill="url(#${u}dia)" stroke="#7a5410" stroke-width=".3"/>`; }).join("");
    const pave = Array.from({length: 24}, (_, k) => { const t = k / 24 * Math.PI * 2; return `<circle cx="${(60 + Math.cos(t) * 20.5).toFixed(1)}" cy="${(100 + Math.sin(t) * 15.5).toFixed(1)}" r="1.5" fill="url(#${u}dia)" stroke="#8a6214" stroke-width=".3"/>`; }).join("");
    body = base(30, "g") + `
    <defs><linearGradient id="${u}gv" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff2b8"/><stop offset=".35" stop-color="#e9c25a"/><stop offset=".7" stop-color="#a8761a"/><stop offset="1" stop-color="#6b4a0c"/></linearGradient>
      <radialGradient id="${u}vel" cx=".5" cy=".3" r=".75"><stop offset="0" stop-color="#7b4fd6"/><stop offset=".6" stop-color="#3d1d82"/><stop offset="1" stop-color="#1c0b45"/></radialGradient>
      <radialGradient id="${u}dia" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#e4f3ff"/><stop offset="1" stop-color="#8fb3cf"/></radialGradient>
      <radialGradient id="${u}enm" cx=".4" cy=".3" r=".85"><stop offset="0" stop-color="#3b2860"/><stop offset="1" stop-color="#0b0712"/></radialGradient></defs>
    <path d="M22 127 Q20 112 40 109 L80 109 Q100 112 98 127 Q60 135 22 127Z" fill="url(#${u}vel)"/>
    <path d="M28 114 Q60 107 92 114" stroke="#a78bfa" stroke-width=".8" fill="none" opacity=".6"/>
    <path d="${arc(Math.PI * 1.02, Math.PI * 1.98)}" fill="none" stroke="url(#${u}gv)" stroke-width="6" style="filter:brightness(.7)"/>
    ${seams(Math.PI * 1.02, Math.PI * 1.98, 14, 6)}
    <path d="${arc(-Math.PI * .02, Math.PI * 1.02)}" fill="none" stroke="url(#${u}gv)" stroke-width="9"/>
    <path d="${arc(Math.PI * .04, Math.PI * .96)}" fill="none" stroke="#fff6cf" stroke-width="1" opacity=".6" transform="translate(0 -3)"/>
    ${seams(-Math.PI * .02, Math.PI * 1.02, 16, 9)}
    ${studs}
    <path d="M36 89 Q36 82 43 82 L77 82 Q84 82 84 89 L84 111 Q84 118 77 118 L43 118 Q36 118 36 111Z" fill="url(#${u}g)" stroke="#5e400a" stroke-width=".9"/>
    <path d="M39 89 Q39 85 43 85 L77 85 Q81 85 81 89 L81 111 Q81 115 77 115 L43 115 Q39 115 39 111Z" fill="none" stroke="#fff2b8" stroke-width=".6" opacity=".8"/>
    ${pave}
    <ellipse cx="60" cy="100" rx="17" ry="12.6" fill="url(#${u}enm)" stroke="url(#${u}g)" stroke-width="1.4"/>
    <text x="60" y="95" text-anchor="middle" font-family="Anton, Impact, sans-serif" font-size="4.6" letter-spacing="1" fill="#f2cd63">JRMN</text>
    <path d="M60 96.6 C64.8 101 67.2 103 65.2 105.8 C63.7 107.9 61.5 106.9 60.8 105.8 Q61.3 109 62.8 110.2 L57.2 110.2 Q58.7 109 59.2 105.8 C58.5 106.9 56.3 107.9 54.8 105.8 C52.8 103 55.2 101 60 96.6Z" fill="url(#${u}g)"/>
    <ellipse cx="48" cy="86.5" rx="7" ry="1.4" fill="#fff" opacity=".5"/>
    <path d="M97 48 l1.4 3.6 3.6 1.4 -3.6 1.4 -1.4 3.6 -1.4 -3.6 -3.6 -1.4 3.6 -1.4Z M21 66 l1 2.6 2.6 1 -2.6 1 -1 2.6 -1 -2.6 -2.6 -1 2.6 -1Z M80 112 l.8 2 2 .8 -2 .8 -.8 2 -.8 -2 -2 -.8 2 -.8Z" fill="#fff" opacity=".9"/>`;
  } else if (sp === "nba") {
    // ball over a net, on a tall tapered vase
    const net = [0, 1, 2, 3, 4, 5, 6].map(k => { const x0 = 44 + k * 5.33, x1 = 50 + k * 3.33; return `<path d="M${x0} 46 L${x1} 70" stroke="#8a6214" stroke-width=".8"/><path d="M${x0 + 5.33} 46 L${x1} 70" stroke="#8a6214" stroke-width=".8"/>`; }).join("");
    body = base(26, "g") + `
    <path d="M52 70 L68 70 L66 82 Q62 100 64 126 L56 126 Q58 100 54 82Z" fill="url(#${u}g)"/>
    <path d="M58 84 Q57 104 58.5 124" stroke="#fff8d8" stroke-width="1.6" opacity=".7" fill="none"/>
    <ellipse cx="60" cy="126.5" rx="9" ry="2.6" fill="url(#${u}g)"/>
    <path d="M43 46 L77 46 L70 70 L50 70Z" fill="url(#${u}g)" opacity=".92"/>${net}
    <path d="M45 52 H75 M47 58 H73 M48.5 64 H71.5" stroke="#8a6214" stroke-width=".7"/>
    <ellipse cx="60" cy="46" rx="18" ry="4" fill="none" stroke="url(#${u}g)" stroke-width="3"/>
    <circle cx="60" cy="27" r="17" fill="url(#${u}gb)"/>
    <path d="M43 27 Q60 33 77 27 M60 10 Q54 27 60 44 M47 15 Q57 27 47 39 M73 15 Q63 27 73 39" fill="none" stroke="#6d4b0c" stroke-width="1.1" opacity=".85"/>
    <ellipse cx="53" cy="19" rx="5" ry="3" fill="#fff" opacity=".55" transform="rotate(-30 53 19)"/>`;
  } else if (sp === "nfl") {
    // football on a tall tapered three-face stand, in sterling
    body = base(22, "s") + `
    <path d="M55 60 L65 60 L71 126 L49 126Z" fill="url(#${u}s)"/>
    <path d="M60 60 L60 126" stroke="#ffffff" stroke-width="1" opacity=".6"/>
    <path d="M55 60 L49 126 L53 126 L57 60Z" fill="#000" opacity=".15"/>
    <ellipse cx="60" cy="126.5" rx="11" ry="2.4" fill="url(#${u}s)"/>
    <ellipse cx="60" cy="60" rx="5.5" ry="1.6" fill="#c8ced6"/>
    <g transform="translate(9.5 -6) rotate(112 60 36)">
      <path d="M30 36 Q60 10 90 36 Q60 62 30 36Z" fill="url(#${u}sb)"/>
      <path d="M31 36 Q60 14 89 36" fill="none" stroke="#6e7581" stroke-width=".8" opacity=".7"/>
      <path d="M31 36 Q60 58 89 36" fill="none" stroke="#6e7581" stroke-width=".8" opacity=".7"/>
      <path d="M48 31.5 H72" stroke="#5a616c" stroke-width="1.6" stroke-linecap="round"/>
      ${[50, 54, 58, 62, 66, 70].map(x => `<path d="M${x} 29.3 V33.7" stroke="#5a616c" stroke-width="1.2" stroke-linecap="round"/>`).join("")}
      <ellipse cx="50" cy="26" rx="10" ry="3" fill="#fff" opacity=".6"/>
    </g>`;
  } else {
    // ring of gold pennants around a ball, on a round base
    const flags = [];
    const N = 14;
    for (let k = 0; k < N; k++) {
      const a = k / N * Math.PI * 2;
      const x = 60 + Math.cos(a) * 30, z = Math.sin(a); // z>0 = front
      const yb = 96 + z * 7, yt = 22 + z * 4;
      const dir = Math.cos(a) >= 0 ? 1 : -1;
      flags.push({z, svg: `<path d="M${(60 + Math.cos(a) * 9).toFixed(1)} ${(100 + z * 2).toFixed(1)} Q${(x - dir * 2).toFixed(1)} ${((yb + yt) / 2).toFixed(1)} ${x.toFixed(1)} ${yt.toFixed(1)}" fill="none" stroke="url(#${u}g)" stroke-width="${(1.3 + z * .4).toFixed(2)}" style="filter:brightness(${(.78 + (z + 1) * .14).toFixed(2)})"/>
        <path d="M${x.toFixed(1)} ${yt.toFixed(1)} L${(x + dir * 10).toFixed(1)} ${(yt + 2.5).toFixed(1)} Q${(x + dir * 8).toFixed(1)} ${(yt + 4.5).toFixed(1)} ${(x + dir * 10).toFixed(1)} ${(yt + 7).toFixed(1)} L${x.toFixed(1)} ${(yt + 8).toFixed(1)}Z" fill="url(#${u}g)" stroke="#7a5410" stroke-width=".4" style="filter:brightness(${(.78 + (z + 1) * .14).toFixed(2)})"/>`});
    }
    flags.sort((a, b) => a.z - b.z);
    const back = flags.filter(f => f.z < 0).map(f => f.svg).join(""), front = flags.filter(f => f.z >= 0).map(f => f.svg).join("");
    body = base(30, "g") + `
    <path d="M34 106 Q60 96 86 106 L82 126 Q60 131 38 126Z" fill="url(#${u}g)"/>
    <ellipse cx="60" cy="106" rx="26" ry="6" fill="#e9c25a"/>
    <ellipse cx="60" cy="106" rx="20" ry="4" fill="#9c6d14" opacity=".5"/>
    ${back}
    <circle cx="60" cy="86" r="13" fill="url(#${u}wb)"/>
    <path d="M51 76 Q56 86 51 96 M69 76 Q64 86 69 96" fill="none" stroke="#c8102e" stroke-width="1.2" stroke-dasharray="1.6 1.2"/>
    <ellipse cx="55" cy="80" rx="4" ry="2.4" fill="#fff" opacity=".8"/>
    <path d="M57 99 L63 99 L62 104 L58 104Z" fill="url(#${u}g)"/>
    ${front}`;
  }
  return `<svg class="rtrophy" width="${size}" height="${size * 160 / 120}" viewBox="0 0 120 160" role="img" aria-label="${sp === "poker" ? "Poker championship bracelet" : esc(SPORT[sp].label) + " championship trophy"}">${defs}${body}</svg>`;
}
function trophyShelf(list, empty = "No hardware yet. The shelf is waiting.") {
  if (!list.length) return `<div class="shelf empty"><span class="dim">${empty}</span></div>`;
  const order = ["champ", "money", "gold", "reg", "runner", "silver", "bronze", "minorgold", "minorsilver", "minorbronze", "record"];
  const sorted = [...list].sort((a, b) => order.indexOf(a.k) - order.indexOf(b.k));
  return `<div class="shelf">${sorted.map(x => `<div class="tro" tabindex="0" data-tip="<b>${esc(x.title)}</b>${esc(x.sub)} · ${TROPHY_PTS[x.k]} pts"><span class="tro-pts">+${TROPHY_PTS[x.k]}</span>${trophySvg(x, x.k === "champ" ? 76 : 58)}<span class="tro-l">${SPORT_ICON[x.sp]} ${esc((t => t[0].toUpperCase() + t.slice(1))(x.title.replace(/^(Basketball|Football|Baseball|Poker) /, "")))}</span><span class="tro-s">${esc(x.sub)}</span></div>`).join("")}</div>`;
}

function trophyRoom() {
  troWire();
  const rows = DB.owners.map((o, i) => { const t = trophies(o); return {o, i, t, pts: trophyScore(t)}; }).sort((a, b) => b.pts - a.pts || b.t.length - a.t.length);
  const kinds = rows.flatMap(r => r.t);
  const count = k => kinds.filter(x => x.k === k).length;
  return `<section class="hero band">${FELT}<div class="wrap"><p class="kick">Owners · every league and every tour</p><h1>The trophy room</h1>
   <p style="color:var(--chalk);max-width:62ch">Every title, runner-up, regular-season crown, poker medal and all-time record, on one wall. Ranked by hardware points. Each trophy shows what it is worth, and the full points table is further down.</p>
   <div class="tiles" style="margin-top:18px"><div class="tile"><div class="lab">Championships</div><div class="num">${count("champ")}</div></div><div class="tile"><div class="lab">Poker golds</div><div class="num">${count("gold") + count("minorgold")}</div></div><div class="tile"><div class="lab">All-time records held</div><div class="num">${count("record")}</div></div><div class="tile"><div class="lab">Most decorated</div><div style="font-weight:800;font-size:20px;margin-top:6px">${esc(rows[0].o.name)}</div><div class="lab">${rows[0].pts} points</div></div></div></div></section>
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>Every case</h2><p>Tap any trophy to take it out, spin it and see how it was won.</p></div>
   <div class="gcases">${rows.map(r => trophyCase(r.i, r.t)).join("")}</div>
  </div></section>
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>What each piece is worth</h2><p>Every trophy adds its points to a manager's total. The same values count in basketball, football and baseball.</p></div>
   <div class="ptkey">${[
     ["champ", "nba", "League champion", 10], ["runner", "nba", "League runner-up", 5], ["reg", "nba", "Regular-season winner", 4, "A different trophy in each sport"], ["record", "nba", "All-time league record", 2, "Highest score ever or longest win streak"],
     ["gold", "poker", "Poker major gold", 6], ["silver", "poker", "Poker major silver", 3], ["bronze", "poker", "Poker major bronze", 2], ["minorgold", "poker", "Poker minor gold", 3, "Thanksgiving tours"], ["minorsilver", "poker", "Poker minor silver", 2], ["minorbronze", "poker", "Poker minor bronze", 1], ["money", "poker", "Poker money leader", 4, "All-time cash leader"]
   ].map(([k, sp, t, v, note]) => `<div class="ptk">${sp !== "poker" && k !== "record" ? `<span class="ptk3">${["nba", "nfl", "mlb"].map(q => trophySvg({k, sp: q}, 30)).join("")}</span>` : trophySvg({k, sp}, 44)}<div><b>${t}</b>${note ? `<span class="dim small">${note}</span>` : ""}</div><span class="ptv">${v}<small>pts</small></span></div>`).join("")}</div>
  </div></section>
  <section class="band alt"><div class="wrap">
   <div class="sec-h"><h2>Hardware points</h2><p>Hover a bar for every piece and what it added.</p></div>
   ${bars(rows.map(r => ({label: `<a href="#owner-${r.i}" style="font-weight:700;text-decoration:none">${esc(r.o.name)}</a>`, v: r.pts, tip: `<b>${esc(r.o.name)} · ${r.pts} pts</b>${r.t.map(x => `${esc(x.title)} (${esc(x.sub)}) +${TROPHY_PTS[x.k]}`).join("<br>") || "None yet"}`})), {fmt: v => v + " pts"})}
  </div></section>`;
}

function rivals() {
  const O = DB.owners;
  const names = O.map(o => o.name);
  const A = STATE.rivA ?? 0, B = STATE.rivB ?? (O.length > 1 ? 1 : 0);
  after(() => {
    const go = () => { route.keep = true; route(); };
    $("#rivA").onchange = e => { STATE.rivA = +e.target.value; go(); };
    $("#rivB").onchange = e => { STATE.rivB = +e.target.value; go(); };
    $("#rivSwap").onclick = () => { [STATE.rivA, STATE.rivB] = [B, A]; go(); };
    document.querySelectorAll("[data-pair]").forEach(el => el.onclick = () => { const [a, b] = el.dataset.pair.split("|").map(Number); STATE.rivA = a; STATE.rivB = b; route.keep = true; route(); document.getElementById("tale")?.scrollIntoView({behavior: "smooth", block: "start"}); });
  });
  // every pair
  const pairs = [];
  for (let i = 0; i < O.length; i++) for (let j = i + 1; j < O.length; j++) { const h = ownerH2H(O[i], O[j]); if (h.n) pairs.push({i, j, h}); }
  const most = [...pairs].sort((x, y) => y.h.n - x.h.n).slice(0, 6);
  const even = pairs.filter(p => p.h.n >= 4).sort((x, y) => Math.abs(x.h.w - x.h.l) / x.h.n - Math.abs(y.h.w - y.h.l) / y.h.n || y.h.n - x.h.n).slice(0, 6);
  const owned = pairs.filter(p => p.h.n >= 3).map(p => p.h.w >= p.h.l ? {a: p.i, b: p.j, w: p.h.w, l: p.h.l, t: p.h.t, n: p.h.n} : {a: p.j, b: p.i, w: p.h.l, l: p.h.w, t: p.h.t, n: p.h.n}).sort((x, y) => (y.w - y.l) / y.n - (x.w - x.l) / x.n || y.n - x.n).slice(0, 6);
  const a = O[A], b = O[B], h = A === B ? null : ownerH2H(a, b);
  const pct = h && h.n ? (h.w + h.t / 2) / h.n : .5;
  const lead = !h || !h.n ? "" : h.w > h.l ? `${esc(firstName(a))} leads` : h.l > h.w ? `${esc(firstName(b))} leads` : "Dead even";
  const pairRow = (p, txt) => `<li><button class="linkish" data-pair="${p.i ?? p.a}|${p.j ?? p.b}"><b>${esc(O[p.i ?? p.a].name)}</b> <span class="dim">vs</span> <b>${esc(O[p.j ?? p.b].name)}</b><small>${txt}</small></button></li>`;
  return `<section class="hero band">${FELT}<div class="wrap"><p class="kick">Owners · every league combined</p><h1>Rivalries</h1>
   <p style="color:var(--chalk);max-width:62ch">Pick any two managers for their all-time record against each other in basketball, football and baseball (regular season and playoffs), plus who has finished higher at the poker table.</p></div></section>
  <section class="band" id="tale"><div class="wrap">
   <div class="sec-h"><h2>Tale of the tape</h2><div class="controls"><select id="rivA" aria-label="First manager">${names.map((n, i) => `<option value="${i}" ${i === A ? "selected" : ""}>${esc(n)}</option>`).join("")}</select><button class="seg" id="rivSwap" aria-label="Swap managers" style="padding:6px 12px">⇄</button><select id="rivB" aria-label="Second manager">${names.map((n, i) => `<option value="${i}" ${i === B ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div></div>
   ${!h ? `<p class="dim">Pick two different managers.</p>` : `
   <div class="tape">
     <div class="tape-side"><a href="#owner-${A}"><b>${esc(a.name)}</b></a><div class="tape-logos">${SPORTS.filter(sp => a[sp]).map(sp => logo(sp, a[sp], "md")).join("")}</div></div>
     <div class="tape-mid"><div class="tape-score"><span>${h.w}</span><i>–</i><span>${h.l}</span></div>${h.t ? `<div class="dim small">${h.t} tie${h.t > 1 ? "s" : ""}</div>` : ""}<div class="tape-lead">${h.n ? lead : "Never met in fantasy"}</div>
       <div class="tug" role="img" aria-label="${Math.round(pct * 100)}% to ${esc(a.name)}"><div style="width:${pct * 100}%"></div></div></div>
     <div class="tape-side r"><a href="#owner-${B}"><b>${esc(b.name)}</b></a><div class="tape-logos">${SPORTS.filter(sp => b[sp]).map(sp => logo(sp, b[sp], "md")).join("")}</div></div>
   </div>
   <div class="grid3" style="margin-top:22px">${h.legs.map(g => {
     const D = L(g.sp), last = g.recent.slice(-6);
     const pf = g.recent.reduce((s, x) => s + x.p, 0), pa = g.recent.reduce((s, x) => s + x.o, 0);
     return `<div class="owner" style="gap:10px"><span class="dim small">${SPORT_ICON[g.sp]} ${SPORT[g.sp].label} · ${esc(D.name)}</span>
       <div class="vsrow">${tlink(g.sp, g.ta)}<b class="vsn">${rec(...g.r)}</b>${tlink(g.sp, g.tb)}</div>
       <div class="small dim">Points in their games: ${f1(pf)} to ${f1(pa)}${g.po.length ? ` · ${g.po.length} playoff meeting${g.po.length > 1 ? "s" : ""}: ${g.po.map(p => `${esc(p.s)} ${esc(p.label || "playoffs")}, ${esc(p.win === g.ta ? firstName(a) : firstName(b))} won`).join("; ")}` : ""}</div>
       <div class="form">${last.map(x => `<span class="fr ${x.r}" tabindex="0" data-tip="<b>${esc(x.s)} · week ${x.w}</b>${f1(x.p)} to ${f1(x.o)}">${x.r}</span>`).join("")}<span class="dim small">last ${last.length} regular-season meetings, oldest first</span></div></div>`;
   }).join("")}
   ${h.poker ? `<div class="owner" style="gap:10px"><span class="dim small">♠ Poker · ${h.poker.n} tours together</span>
     <div class="vsrow"><b>${esc(firstName(a))}</b><b class="vsn">${h.poker.wa}-${h.poker.wb}</b><b>${esc(firstName(b))}</b></div>
     <div class="small dim">Tours where each finished higher. Cash swing: ${esc(firstName(h.poker.cash >= 0 ? a : b))} is ${money(Math.abs(h.poker.cash)).replace("+", "")} better off across those tours.</div></div>` : ""}
   </div>`}
  </div></section>
  <section class="band alt"><div class="wrap">
   <div class="sec-h"><h2>Every rivalry</h2><p>Row manager's combined fantasy record against the column manager across all three leagues. Click a cell to load it above.</p></div>
   <div class="scroll"><div class="heat" style="grid-template-columns:minmax(150px,1.6fr) repeat(${O.length},minmax(48px,1fr));min-width:${150 + O.length * 52}px">
    <div class="h">Manager ↓ · vs →</div>${O.map(o => `<div class="h" style="justify-content:center" data-tip="${esc(o.name)}">${esc(initials(o.name))}</div>`).join("")}
    ${O.map((x, i) => `<div class="h rh"><span>${esc(x.name)}</span></div>` + O.map((y, j) => {
      if (i === j) return `<div class="c" style="background:var(--bg2)"></div>`;
      const r = ownerH2H(x, y), v = r.n ? (r.w + r.t / 2) / r.n : .5;
      return r.n ? `<div class="c" tabindex="0" data-pair="${i}|${j}" style="cursor:pointer;background:${ramp(v)};color:${cellInk(v)}" data-tip="<b>${esc(x.name)} vs ${esc(y.name)}</b>${rec(r.w, r.l, r.t)} across ${r.legs.length} league${r.legs.length > 1 ? "s" : ""}">${rec(r.w, r.l, r.t)}</div>` : `<div class="c" style="background:var(--bg2)" data-tip="Never met">–</div>`;
    }).join("")).join("")}
   </div></div>${rampLegend("Losing record", "Winning record")}
  </div></section>
  <section class="band"><div class="wrap grid3">
   <div><div class="sec-h"><h2>Most played</h2><p>The pairs who keep running into each other.</p></div><ul class="list rivl">${most.map(p => pairRow(p, `${p.h.n} games · ${rec(p.h.w, p.h.l, p.h.t)}`)).join("")}</ul></div>
   <div><div class="sec-h"><h2>Dead even</h2><p>At least 4 games, closest to .500.</p></div><ul class="list rivl">${even.map(p => pairRow(p, `${rec(p.h.w, p.h.l, p.h.t)} in ${p.h.n} games`)).join("")}</ul></div>
   <div><div class="sec-h"><h2>Who's your daddy</h2><p>The most one-sided rivalries, at least 3 games.</p></div><ul class="list rivl">${owned.map(p => pairRow(p, `${rec(p.w, p.l, p.t)}`)).join("")}</ul></div>
  </div></section>`;
}

function ownerTrades(o) {
  const sps = SPORTS.filter(sp => o[sp]);
  const all = sps.flatMap(sp => L(sp).trades.filter(t => t.sides[o[sp]]).map(t => ({sp, t})));
  if (!all.length) return "";
  const f = STATE.otf || "all";
  after(() => document.querySelectorAll("#otseg button").forEach(b => b.onclick = () => { STATE.otf = b.dataset.v; route.keep = true; route(); }));
  const show = all.filter(x => f === "all" || x.sp === f).sort((a, b) => (b.t.ms || 0) - (a.t.ms || 0) || (b.t.day > a.t.day ? 1 : -1));
  const count = sp => all.filter(x => x.sp === sp).length;
  return `<section class="band"><div class="wrap">
   <div class="sec-h"><h2>Trades</h2><div class="seg" id="otseg" role="group" aria-label="League">${[["all", `All ${all.length}`], ...sps.filter(count).map(sp => [sp, `${SPORT[sp].label} ${count(sp)}`])].map(([k, n]) => `<button data-v="${k}" aria-pressed="${f === k}">${n}</button>`).join("")}</div><p>Every trade they've made, newest first, with what each side has produced since.</p></div>
   <div style="display:grid;gap:14px">${show.map(x => `<div><div class="dim small" style="margin:0 0 4px">${SPORT_ICON[x.sp]} ${SPORT[x.sp].label}</div>${tradeCard(x.sp, x.t)}</div>`).join("")}</div>
  </div></section>`;
}
function ownerGames(o) {
  const mine = GAMES.map((g, i) => ({g, i})).filter(x => x.g.by === o.name);
  if (!mine.length) return "";
  return `<section class="band alt"><div class="wrap"><div class="sec-h"><h2>Games made</h2><p>${mine.length} game${mine.length > 1 ? "s" : ""} on the JRMN shelf.</p></div>
   <div class="games mini">${mine.map(({g, i}) => `<a class="game" href="${esc(g.url)}" target="_blank" rel="noopener">${cover(g, i)}<b>${esc(g.title)}</b><span class="dim small">${esc(g.sub)}</span></a>`).join("")}</div></div></section>`;
}
function ownerExtras(i) {
  troWire();
  const o = DB.owners[+i];
  const t = trophies(o);
  const opp = DB.owners.map((y, j) => ({y, j, h: j === +i ? null : ownerH2H(o, y)})).filter(r => r.h && r.h.n).sort((x, y) => (y.h.w - y.h.l) - (x.h.w - x.h.l));
  after(() => document.querySelectorAll("[data-pair]").forEach(el => el.onclick = () => { const [a, b] = el.dataset.pair.split("|").map(Number); STATE.rivA = a; STATE.rivB = b; location.hash = "#owners-rivals"; }));
  return `<section class="band alt"><div class="wrap">
   <div class="sec-h"><h2>Trophy case</h2><p>${t.length} piece${t.length === 1 ? "" : "s"} · ${trophyScore(t)} hardware points. <a href="#owners-trophies">See the whole trophy room ›</a></p></div>
   ${trophyCase(+i, t, true)}
  </div></section>
  ${opp.length ? `<section class="band"><div class="wrap">
   <div class="sec-h"><h2>Rivalries</h2><p>Combined record against every manager they've played, all leagues. Click one for the tale of the tape.</p></div>
   ${bars(opp.map(r => ({label: `<button class="linkish" data-pair="${i}|${r.j}" style="font-weight:700">${esc(r.y.name)}</button>`, v: r.h.w - r.h.l, tip: `<b>vs ${esc(r.y.name)}</b>${rec(r.h.w, r.h.l, r.h.t)}${r.h.poker ? ` · poker ${r.h.poker.wa}-${r.h.poker.wb}` : ""}`})), {fmt: v => (v > 0 ? "+" : "") + v, diverging: true})}
   <p class="dim small" style="margin-top:8px">Bars show wins minus losses.</p>
  </div></section>` : ""}${ownerGames(o)}${ownerTrades(o)}`;
}

// ===================== POKER =====================
function pokerTotals() {
  const t = {};
  for (const tour of DB.poker.tours) for (const r of tour.results) { const x = t[r.p] = t[r.p] || {p: r.p, cash: 0, n: 0, places: [], wins: 0, cashes: 0, best: -1e9, worst: 1e9}; x.cash += r.cash; x.n++; x.places.push(r.place); if (r.place === 1) x.wins++; if (r.cash > 0) x.cashes++; x.best = Math.max(x.best, r.cash); x.worst = Math.min(x.worst, r.cash); }
  for (const tour of DB.poker.tours) tour.medals.forEach((m, i) => { const x = t[m]; if (x) x["m" + (i + 1)] = (x["m" + (i + 1)] || 0) + 1; });
  return Object.values(t).map(x => ({...x, avgPlace: x.places.reduce((a, b) => a + b, 0) / x.n})).sort((a, b) => b.cash - a.cash);
}
const pokerOwner = id => { const p = person(id); const i = DB.owners.findIndex(o => surname(o.name) === surname(p.full)); return i; };
const pkLink = (id, inner) => { const i = pokerOwner(id); return i >= 0 ? `<a class="pklink" href="#owner-${i}">${inner}</a>` : inner; };
const person = id => DB.poker.people.find(p => p.id === id) || {id, full: id, nick: ""};
function poker(page) {
  const pk = DB.poker, tot = pokerTotals();
  const head = (t, s) => `<section class="hero ${page === "overview" ? "" : "deep"} band">${FELT}<div class="wrap"><p class="kick">JRMN Poker · ${pk.tours.length} tours since 2023</p><h1>${t}</h1>${s ? `<p style="color:var(--chalk);max-width:62ch">${s}</p>` : ""}</div></section>`;
  if (page === "tours") return pokerTours(head);
  if (page === "players") return pokerPlayers(head, tot);
  if (page === "awards") return pokerAwards(head);
  const last = pk.tours[pk.tours.length - 1];
  const hl = STATE.pkhl || tot[0].p, hl2 = STATE.pkhl2 || tot[1].p;
  after(() => {
    const el = $("#bank"); if (!el) return;
    const xs = pk.tours.map(t => t.key);
    const series = tot.map(x => { let c = 0, started = false; return {id: x.p, name: x.p, v: pk.tours.map(t => { const r = t.results.find(r => r.p === x.p); if (r) { c += r.cash; started = true; } return started ? Math.round(c * 100) / 100 : null; })}; });
    const ev = STATE.pkall;
    el.style.height = ev ? "520px" : "";
    lineChart(el, {xs, series: ev ? [...series].sort((a, b) => (b.v[b.v.length - 1] ?? -1e9) - (a.v[a.v.length - 1] ?? -1e9)) : series, everyone: !!ev, hl: ev ? series.map(x => x.id) : [hl, hl2], fmtY: v => (v < 0 ? "−$" : "$") + Math.abs(v), tipFmt: v => money(v), yLabel: "Running total"});
    document.querySelectorAll("#pkmode button").forEach(b => b.onclick = () => { STATE.pkall = b.dataset.v === "all"; route.keep = true; route(); });
    if ($("#pkhl")) $("#pkhl").onchange = e => { STATE.pkhl = e.target.value; route.keep = true; route(); };
    if ($("#pkhl2")) $("#pkhl2").onchange = e => { STATE.pkhl2 = e.target.value; route.keep = true; route(); };
  });
  const mx = Math.max(...tot.map(x => Math.abs(x.cash)));
  return head(`${esc(tot[0].p)} leads the money list by ${money(tot[0].cash - tot[1].cash).replace("+", "")}`, `${esc(last.name)} went to ${esc(last.medals[0])}, with ${esc(last.medals[1])} and ${esc(last.medals[2])} on the podium.`) + `
  <section class="band"><div class="wrap grid2">
   <div><div class="sec-h"><h2>All-time money list</h2><p>Net cash across every tour.</p></div>${bars(tot.map(x => ({label: pkLink(x.p, `<b>${esc(x.p)}</b>`), v: x.cash, tip: `<b>${esc(person(x.p).full)}</b>${x.n} tours · ${x.wins} win${x.wins === 1 ? "" : "s"} · average finish ${x.avgPlace.toFixed(1)}`})), {fmt: money, diverging: true, max: mx})}</div>
   <div><div class="sec-h"><h2>Medal table</h2><p>Top three of every tour, majors and minors.</p></div>
    <div class="scroll"><table><thead><tr><th>Player</th><th class="r">Gold</th><th class="r">Silver</th><th class="r">Bronze</th><th class="r">Avg finish</th></tr></thead><tbody>${tot.filter(x => x.m1 || x.m2 || x.m3).sort((a, b) => (b.m1 || 0) - (a.m1 || 0) || (b.m2 || 0) - (a.m2 || 0) || (b.m3 || 0) - (a.m3 || 0)).map(x => `<tr><td class="name"><b>${esc(x.p)}</b></td><td class="r"><span class="medal m1" style="display:inline-grid">${x.m1 || 0}</span></td><td class="r"><span class="medal m2" style="display:inline-grid">${x.m2 || 0}</span></td><td class="r"><span class="medal m3" style="display:inline-grid">${x.m3 || 0}</span></td><td class="r">${x.avgPlace.toFixed(1)}</td></tr>`).join("")}</tbody></table></div></div>
  </div></section>
  <section class="band alt"><div class="wrap">
   <div class="sec-h"><h2>The bankroll race</h2><div class="controls"><div class="seg" id="pkmode" role="group" aria-label="Chart view"><button data-v="two" aria-pressed="${!STATE.pkall}">Head to head</button><button data-v="all" aria-pressed="${!!STATE.pkall}">Everyone</button></div>${STATE.pkall ? "" : `<select id="pkhl" aria-label="First player">${tot.map(x => `<option ${x.p === hl ? "selected" : ""}>${esc(x.p)}</option>`).join("")}</select><span class="dim">vs</span><select id="pkhl2" aria-label="Second player">${tot.map(x => `<option ${x.p === hl2 ? "selected" : ""}>${esc(x.p)}</option>`).join("")}</select>`}</div><p>${STATE.pkall ? "Everyone's running total after every tour, labeled by name at the end of each line. Hover for the standings at any tour." : "Each player's running total after every tour. Pick two to compare, or switch to Everyone."}</p></div>
   <svg class="chart" id="bank" role="img" aria-label="Running cash total by tour"></svg>
  </div></section>
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>Every tour, every player</h2><p>Cash result per tour. Purple is profit, coral is loss; blank means they sat out.</p></div>
   ${pokerHeat(tot)}
  </div></section>`;
}
function pokerHeat(tot) {
  const pk = DB.poker;
  const mx = Math.max(...pk.tours.flatMap(t => t.results.map(r => Math.abs(r.cash))));
  return `<div class="scroll"><div class="heat" style="grid-template-columns:minmax(90px,1fr) repeat(${pk.tours.length},minmax(96px,1fr));min-width:${110 + pk.tours.length * 100}px">
   <div class="h">Player</div>${pk.tours.map(t => `<div class="h pkh">${esc(t.key)}<span>${t.kind === "minor" ? "minor" : "major"}</span></div>`).join("")}
   ${tot.map(x => `<div class="h rh">${pkLink(x.p, `<b style="color:var(--ink)">${esc(x.p)}</b>`)}<span class="dim small" style="margin-left:auto;padding-right:8px">${money(x.cash).replace(/\.\d\d$/, "")}</span></div>` + pk.tours.map(t => {
     const r = t.results.find(r => r.p === x.p);
     if (!r) return `<div class="c" style="background:var(--bg2)"></div>`;
     const a = Math.min(1, Math.abs(r.cash) / mx);
     const bg = r.cash >= 0 ? `color-mix(in oklab, var(--hi) ${15 + a * 85}%, var(--bg))` : `color-mix(in oklab, var(--loss) ${15 + a * 85}%, var(--bg))`;
     return `<div class="c pkc" tabindex="0" style="background:${bg};color:${a > .45 ? "#fff" : "var(--ink)"}" data-tip="<b>${esc(x.p)} · ${esc(t.name)}</b>${ord(r.place)} of ${t.results.length} · ${money(r.cash)}"><span class="pkp">${r.place <= 3 ? `<span class="medal m${r.place}">${r.place}</span>` : ""}${ord(r.place)}</span><span class="pkv">${money(r.cash).replace(/\.00$/, "")}</span></div>`;
   }).join("")).join("")}
  </div></div>`;
}
function pokerTours(head) {
  const pk = DB.poker;
  const k = STATE.tour || pk.tours[pk.tours.length - 1].key;
  const t = pk.tours.find(x => x.key === k);
  after(() => { $("#toursel").onchange = e => { STATE.tour = e.target.value; route.keep = true; route(); }; });
  const mx = Math.max(...t.results.map(r => Math.abs(r.cash)));
  return head("Tour history", "Every major and minor since Summer 2023. Pick a tour for its full results.") + `
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>${esc(t.name)}</h2><div class="controls"><select id="toursel" aria-label="Tour">${pk.tours.map(x => `<option value="${esc(x.key)}" ${x.key === k ? "selected" : ""}>${esc(x.name)}${x.kind === "minor" ? " (minor)" : ""}</option>`).join("")}</select></div></div>
   <div class="grid2">
    <div class="hero" style="border-radius:10px;padding:22px"><p class="kick">${t.kind === "major" ? "Major" : "Minor"} · podium</p>
     <div class="podium">${[1, 0, 2].map(i => `<div class="${i === 0 ? "p1" : ""}"><span class="medal m${i + 1}" style="margin:0 auto 6px">${i + 1}</span><b>${esc(t.medals[i])}</b><span class="num">${money(t.results.find(r => r.p === t.medals[i])?.cash ?? 0)}</span></div>`).join("")}</div>
     ${t.key === "Summer '25" ? `<p class="small" style="color:var(--chalk);margin-top:12px">${esc(pk.note)}</p>` : ""}
    </div>
    <div>${bars(t.results.map(r => ({label: `<b>${ord(r.place)}</b> ${pkLink(r.p, esc(r.p))}`, v: r.cash})), {fmt: money, diverging: true, max: mx})}</div>
   </div>
  </div></section>
  <section class="band alt"><div class="wrap"><div class="sec-h"><h2>All tours</h2></div>${pokerHeat(pokerTotals())}</div></section>`;
}
function pokerPlayers(head, tot) {
  const pk = DB.poker;
  const acc = id => {
    const out = [];
    pk.tours.forEach(t => t.medals.forEach((m, i) => { if (m === id) out.push(`${t.name}${t.kind === "minor" ? " (minor)" : ""}: ${ord(i + 1)}`); }));
    for (const y in pk.awards) for (const a in pk.awards[y]) if (pk.awards[y][a] === id) out.push(`${y} ${a}`);
    return out;
  };
  return head("Players", "Everyone who has sat down at a JRMN table, with their nickname, record and hardware.") + `
  <section class="band"><div class="wrap"><div class="grid3">${tot.map(x => {
    const p = person(x.p), a = acc(x.p);
    const spark = pk.tours.map(t => t.results.find(r => r.p === x.p));
    const mx = Math.max(...pk.tours.flatMap(t => t.results.map(r => Math.abs(r.cash))));
    return `<div class="pcard"><div>${pkLink(x.p, `<b style="font-size:20px">${esc(p.full)}</b>`)}${p.nick ? `<div class="nick">“${esc(p.nick)}”</div>` : ""}</div>
     <div class="pills"><span class="tag">${money(x.cash)}</span><span class="tag">${x.n} tours</span><span class="tag">Avg finish ${x.avgPlace.toFixed(1)}</span></div>
     <div class="medals">${[1, 2, 3].map(i => Array.from({length: x["m" + i] || 0}, () => `<span class="medal m${i}">${i}</span>`).join("")).join("")}</div>
     <div class="tstrip" style="grid-template-columns:repeat(${spark.length},minmax(0,1fr))" role="list" aria-label="Finish and cash by tour">${spark.map((r, i) => { const t = pk.tours[i]; const lab = t.key.replace(/Thanksgiving/, "Thx").replace(/Summer/, "Sum").replace(/Winter/, "Win").replace(/ '/, " ’"); return r ? `<div role="listitem" class="ts ${r.cash >= 0 ? "up" : "dn"} ${r.place <= 3 ? "pod p" + r.place : ""}" tabindex="0" data-tip="<b>${esc(t.name)}</b>${ord(r.place)} of ${t.results.length} · ${money(r.cash)}"><span class="ts-t">${esc(lab)}</span><b class="ts-p">${ord(r.place)}</b><span class="ts-c">${money(r.cash).replace(/\.\d\d$/, "")}</span></div>` : `<div role="listitem" class="ts off"><span class="ts-t">${esc(lab)}</span><b class="ts-p">–</b><span class="ts-c">Sat out</span></div>`; }).join("")}</div>
     ${a.length ? `<ul class="small" style="margin:0;padding-left:18px">${a.map(z => `<li>${esc(z)}</li>`).join("")}</ul>` : `<p class="small dim">No hardware yet.</p>`}
    </div>`;
  }).join("")}</div></div></section>`;
}
function pokerAwards(head) {
  const pk = DB.poker, tot = pokerTotals();
  const bestTour = pk.tours.flatMap(t => t.results.map(r => ({...r, t}))).sort((a, b) => b.cash - a.cash);
  const streak = tot.map(x => ({p: x.p, v: x.cashes, n: x.n})).sort((a, b) => b.v / b.n - a.v / a.n);
  return head("Awards and records", "The yearly hardware, the record book and Liam's 2025 futures board.") + `
  <section class="band"><div class="wrap grid2">
   ${Object.entries(pk.awards).reverse().map(([y, a]) => `<div class="card"><h3>${y} awards</h3><ul class="list">${Object.entries(a).map(([k, v]) => `<li><span class="k">★</span><div><b>${esc(k)}</b></div><span style="font-weight:800">${esc(v)}</span></li>`).join("")}</ul></div>`).join("")}
  </div></section>
  <section class="band alt"><div class="wrap grid2">
   <div class="card"><h3>Record book</h3><ul class="list">${pk.records.map(([k, who, v]) => `<li><span class="k">·</span><div><b>${esc(k)}</b><small>${esc(who)}</small></div><span class="v">${esc(v)}</span></li>`).join("")}
    <li><span class="k">·</span><div><b>Worst beat</b><small>${esc(pk.worst_beat.text)}</small></div><span class="v"></span></li></ul>
    <p class="note">Single-game records are from the original JRMN Poker site; tour totals from the spreadsheet.</p></div>
   <div class="card"><h3>Best single tours</h3><ul class="list">${bestTour.slice(0, 6).map((r, i) => `<li><span class="k">${i + 1}</span><div>${pkLink(r.p, `<b>${esc(r.p)}</b>`)}<small>${esc(r.t.name)}</small></div><span class="v">${money(r.cash)}</span></li>`).join("")}</ul></div>
  </div></section>
  <section class="band"><div class="wrap grid2">
   <div class="card"><h3>2025 futures, set ${esc(pk.predictions.date)}</h3><p class="dim small">Odds by ${esc(pk.predictions.by)}. Awards not handed out yet.</p><div class="odds">${pk.predictions.lines.map(([a, who, o]) => `<div><b>${esc(a)}</b> · ${esc(who)}</div><div class="num">${esc(o)}</div>`).join("")}</div></div>
   <div class="card"><h3>Cash rate</h3><p class="dim small">Share of tours finished in profit.</p>${bars(streak.map(x => ({label: pkLink(x.p, `<b>${esc(x.p)}</b>`), v: x.v / x.n * 100, tip: `${x.v} of ${x.n} tours`})), {fmt: v => Math.round(v) + "%", max: 100})}</div>
  </div></section>`;
}

// ===================== GAMES =====================
const GAMES = [
  {title: "JRMN Fighting Championship", sub: "3D cage fighting · career mode", url: "https://claude.ai/artifact/QkJgAKHPr7WkkRknE9ZWSJ", art: "fight", img: "img/fight-cover.webp", rating: "T", by: "Chris McQuaide"},
  {title: "JRMN Kart", sub: "Kart racing", url: "https://claude.ai/artifact/MSdF7C5Fs96F2yMvKXXPs6", art: "kart", img: "img/kart-cover.webp", rating: "E", by: "Aaron Hubler"},
  {title: "JRMN Monkeys", sub: "Opens on itch.io", url: "https://superior-iron-man.itch.io/jrmn-monkeys?secret=3nkJlmxFb2KKcCwHHQwrPt0bZSY", art: "monkey", img: "img/monkey-cover.webp", full: true, rating: "T", by: "Nathan Carriuolo"},
  {title: "GTJ", sub: "Open-world city action", url: "https://claude.ai/artifact/4GLez2dN5G2ybV9V18uJL9", art: "city", by: "Davis Holland"},
  {title: "Roid Bros", sub: "Gym brawler", url: "https://claude.ai/artifact/G4SkEGR2GXpMVq9xZr33ha", art: "gym", by: "Davis Holland"},
  {title: "TBD", sub: "Next game in the works", art: "tbd", tbd: true},
];
// a box-art age rating in the bottom corner, like a real game case (our own mark, not a real ratings board's)
function ratingBox(r, x, y) {
  const word = {E: "EVERYONE", T: "TEEN", M: "MATURE 17+"}[r] || r;
  return `<g transform="translate(${x} ${y})"><rect width="50" height="74" rx="3" fill="#000"/><rect x="3" y="3" width="44" height="54" rx="1.5" fill="#fff"/>
    <text x="25" y="49" text-anchor="middle" font-family="Archivo Black,Arial Black,sans-serif" font-size="50" fill="#000">${esc(r)}</text>
    <text x="25" y="67.5" text-anchor="middle" font-family="Archivo Black,Arial Black,sans-serif" font-size="${word.length > 8 ? 6.4 : 7.6}" letter-spacing=".3" fill="#fff">${esc(word)}</text></g>`;
}
function cover(g, i) {
  const id = "g" + i;
  // shared pieces: a box-art frame with a spine band, publisher mark, title logo with outline and drop shadow, tagline
  const title = (lines, y, size, fill, stroke) => lines.map((l, k) => `<text x="200" y="${y + k * size * .92}" text-anchor="middle" font-family="Archivo Black,Arial Black,sans-serif" font-size="${size}" fill="${stroke}" stroke="${stroke}" stroke-width="14" stroke-linejoin="round" transform="translate(0 6)">${esc(l)}</text><text x="200" y="${y + k * size * .92}" text-anchor="middle" font-family="Archivo Black,Arial Black,sans-serif" font-size="${size}" fill="url(#${id}t)" stroke="${stroke}" stroke-width="6" stroke-linejoin="round" paint-order="stroke">${esc(l)}</text>`).join("");
  const C = {
    fight: {sky: ["#2a0508", "#7d0f16"], t1: "#fff6d8", t2: "#f0b43c", ink: "#1a0406", lines: ["JRMN", "FIGHTING", "CHAMPIONSHIP"], ty: 384, ts: 44, tag: "Every fighter. One belt.", art: `
      <radialGradient id="${id}s" cx=".5" cy=".35" r=".6"><stop offset="0" stop-color="#ffe9b0" stop-opacity=".55"/><stop offset="1" stop-color="#ffe9b0" stop-opacity="0"/></radialGradient>
      <rect width="400" height="533" fill="url(#${id}s)"/>
      <path d="M150 0 L250 0 L330 360 L70 360Z" fill="#fff4cf" opacity=".10"/>
      ${Array.from({length: 13}, (_, k) => `<path d="M${k * 34 - 20} 60 l34 34 m0 -34 l-34 34 M${k * 34 - 20} 94 l34 34 m0 -34 l-34 34 M${k * 34 - 20} 128 l34 34 m0 -34 l-34 34" stroke="#d8cfc0" stroke-opacity=".22" stroke-width="2.5"/>`).join("")}
      <rect x="0" y="54" width="400" height="6" fill="#111"/><rect x="0" y="160" width="400" height="5" fill="#111" opacity=".6"/>
      <ellipse cx="200" cy="350" rx="220" ry="40" fill="#120203" opacity=".7"/>
      <g transform="translate(112 150)">
        <path d="M-40 120 Q-48 160 -36 205 L-14 205 L-6 140 L6 140 L14 205 L36 205 Q46 160 40 120Z" fill="#c4202a"/>
        <path d="M-40 120 L40 120 L36 132 L-36 132Z" fill="#7a0b12"/>
        <path d="M-46 38 Q-60 80 -40 124 L40 124 Q58 80 44 38 Q0 18 -46 38Z" fill="#b5795a"/>
        <path d="M-14 52 Q0 60 14 52 M-26 84 Q0 92 26 84" stroke="#8a5338" stroke-width="3" fill="none"/>
        <path d="M40 46 Q78 34 98 6" stroke="#b5795a" stroke-width="24" stroke-linecap="round" fill="none"/>
        <circle cx="104" cy="-2" r="22" fill="#c4202a"/><path d="M90 -14 Q104 -24 118 -12" stroke="#ff8a8a" stroke-width="4" fill="none"/>
        <path d="M-42 50 Q-72 74 -58 104" stroke="#b5795a" stroke-width="22" stroke-linecap="round" fill="none"/><circle cx="-56" cy="110" r="19" fill="#c4202a"/>
        <path d="M-6 24 h12 v16 h-12z" fill="#a56a4d"/>
        <ellipse cx="0" cy="0" rx="28" ry="32" fill="#b5795a"/><path d="M-28 -6 Q-26 -40 0 -36 Q26 -40 28 -6 Q16 -22 0 -20 Q-16 -22 -28 -6Z" fill="#2a1512"/>
        <path d="M-14 -2 l10 3 M14 -2 l-10 3" stroke="#2a1512" stroke-width="4" stroke-linecap="round"/><circle cx="-9" cy="6" r="3" fill="#1a0a08"/><circle cx="9" cy="6" r="3" fill="#1a0a08"/>
        <path d="M-10 20 Q0 14 10 20" stroke="#5a2a20" stroke-width="3" fill="none"/>
      </g>
      <g transform="translate(290 156) scale(-1 1)">
        <path d="M-40 120 Q-48 160 -36 205 L-14 205 L-6 140 L6 140 L14 205 L36 205 Q46 160 40 120Z" fill="#2a5fc0"/>
        <path d="M-40 120 L40 120 L36 132 L-36 132Z" fill="#163a80"/>
        <path d="M-46 38 Q-60 80 -40 124 L40 124 Q58 80 44 38 Q0 18 -46 38Z" fill="#e2b48c"/>
        <path d="M-14 52 Q0 60 14 52 M-26 84 Q0 92 26 84" stroke="#b5835c" stroke-width="3" fill="none"/>
        <path d="M40 46 Q70 62 78 92" stroke="#e2b48c" stroke-width="24" stroke-linecap="round" fill="none"/><circle cx="80" cy="100" r="22" fill="#2a5fc0"/>
        <path d="M-42 50 Q-70 40 -66 8" stroke="#e2b48c" stroke-width="22" stroke-linecap="round" fill="none"/><circle cx="-64" cy="0" r="19" fill="#2a5fc0"/>
        <path d="M-6 24 h12 v16 h-12z" fill="#c99a72"/>
        <ellipse cx="0" cy="0" rx="28" ry="32" fill="#e2b48c"/><path d="M-28 -4 Q-30 -44 0 -38 Q30 -44 28 -4 L22 -16 L10 -10 L0 -18 L-10 -10 L-22 -16Z" fill="#c98b2a"/>
        <path d="M-14 -1 l10 3 M14 -1 l-10 3" stroke="#6b4a1a" stroke-width="4" stroke-linecap="round"/><circle cx="-9" cy="7" r="3" fill="#1a0a08"/><circle cx="9" cy="7" r="3" fill="#1a0a08"/>
        <path d="M-9 21 h18" stroke="#8a5a3a" stroke-width="3"/>
      </g>
      <g transform="translate(206 150)"><path d="M0 -22 l6 14 15 1 -12 10 4 15 -13 -8 -13 8 4 -15 -12 -10 15 -1z" fill="#ffe49a"/><path d="M-30 -10 l-14 -8 M30 -6 l16 -6 M-24 18 l-16 8 M26 20 l14 10" stroke="#fff6d8" stroke-width="4" stroke-linecap="round"/></g>
      <g transform="translate(200 318)"><rect x="-74" y="-16" width="148" height="32" rx="10" fill="#7a5410"/><rect x="-70" y="-13" width="140" height="26" rx="8" fill="#d9a43a"/><ellipse cx="0" cy="0" rx="30" ry="22" fill="#f6d77a" stroke="#7a5410" stroke-width="3"/><text x="0" y="6" text-anchor="middle" font-family="Anton" font-size="16" fill="#5a3a08">JFC</text></g>`},
    city: {sky: ["#ff8a5c", "#3a0f6e"], t1: "#ffffff", t2: "#ffd23f", ink: "#160530", lines: ["GTJ"], ty: 430, ts: 118, tag: "The city is yours.", art: `
      <circle cx="292" cy="150" r="62" fill="#ffe0a8"/><circle cx="292" cy="150" r="90" fill="#ffe0a8" opacity=".18"/>
      ${[[-6, 196, 62, "#3c1470"], [52, 148, 54, "#2a0d55"], [100, 216, 50, "#3c1470"], [146, 110, 66, "#1f0844"], [208, 184, 52, "#2a0d55"], [256, 140, 60, "#1f0844"], [312, 206, 54, "#3c1470"], [362, 170, 50, "#2a0d55"]].map(([x, y, w, c]) => `<rect x="${x}" y="${y}" width="${w}" height="${533 - y}" fill="${c}"/>` + Array.from({length: 12}, (_, k) => `<rect x="${x + 8 + (k % 3) * (w / 3.4)}" y="${y + 14 + Math.floor(k / 3) * 24}" width="7" height="11" fill="#ffcf6e" opacity="${(k * 7 + x) % 4 ? .9 : .15}"/>`).join("")).join("")}
      <path d="M156 110 v-34 M190 110 v-20" stroke="#1f0844" stroke-width="4"/><circle cx="156" cy="74" r="4" fill="#ff5a36"/>
      <path d="M0 330 L400 330 L400 533 L0 533Z" fill="#12052a"/><path d="M0 336 L400 336" stroke="#ff5a36" stroke-width="3" opacity=".6"/>
      <path d="M-20 420 L420 420" stroke="#ffcf6e" stroke-width="5" stroke-dasharray="30 24"/>
      <g transform="translate(56 268)"><ellipse cx="146" cy="96" rx="170" ry="14" fill="#000" opacity=".4"/>
        <path d="M8 62 L40 24 Q52 10 76 10 L196 10 Q218 10 232 26 L262 60 Q290 64 292 84 L292 96 L-2 96 L-2 78 Q0 64 8 62Z" fill="#ff3d6e"/>
        <path d="M8 62 L292 70 L292 80 L-2 74Z" fill="#c21e4c"/>
        <path d="M52 26 L76 16 L136 16 L136 56 L42 56Z M146 16 L194 16 Q210 16 218 30 L234 56 L146 56Z" fill="#8fd3ff"/><path d="M60 24 L84 20 L70 50 L52 50Z" fill="#fff" opacity=".55"/>
        <circle cx="62" cy="98" r="26" fill="#140d24"/><circle cx="62" cy="98" r="11" fill="#d9ccff"/><circle cx="234" cy="98" r="26" fill="#140d24"/><circle cx="234" cy="98" r="11" fill="#d9ccff"/>
        <rect x="270" y="70" width="22" height="10" rx="3" fill="#fff6d8"/><path d="M292 72 L400 50 L400 104 L292 82Z" fill="#fff6d8" opacity=".25"/>
        <path d="M-60 40 h46 M-80 60 h60 M-50 80 h34" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5"/></g>`},
    kart: {sky: ["#5cc4ff", "#c9f1ff"], t1: "#ffffff", t2: "#ffd23f", ink: "#2a1068", lines: ["JRMN", "KART"], ty: 108, ts: 70, tag: "Bananas not included.", art: `
      <circle cx="70" cy="190" r="34" fill="#fff" opacity=".9"/><circle cx="104" cy="182" r="40" fill="#fff" opacity=".9"/><circle cx="140" cy="196" r="28" fill="#fff" opacity=".9"/>
      <path d="M0 300 Q100 230 200 260 Q300 290 400 230 L400 533 L0 533Z" fill="#5fbf5a"/><path d="M0 330 Q120 270 220 300 Q320 330 400 280 L400 533 L0 533Z" fill="#3e9a42"/>
      <path d="M-40 533 Q120 360 260 360 Q360 360 440 300 L440 533Z" fill="#5d5d6b"/>
      <path d="M-40 533 Q120 360 260 360 Q360 360 440 300" stroke="#fff" stroke-width="12" stroke-dasharray="22 22" fill="none"/><path d="M-40 533 Q120 360 260 360 Q360 360 440 300" stroke="#e2471f" stroke-width="12" stroke-dasharray="22 22" stroke-dashoffset="22" fill="none"/>
      <g transform="translate(320 196)"><path d="M0 0 V110" stroke="#2a1068" stroke-width="5"/>${Array.from({length: 12}, (_, k) => `<rect x="${3 + (k % 4) * 14}" y="${Math.floor(k / 4) * 14}" width="14" height="14" fill="${(k + Math.floor(k / 4)) % 2 ? "#140d24" : "#fff"}"/>`).join("")}</g>
      <g transform="translate(70 330)"><ellipse cx="130" cy="138" rx="150" ry="16" fill="#000" opacity=".25"/>
        <path d="M14 96 L54 64 L214 64 L262 98 L262 122 L4 122Z" fill="#5b2bd6"/><path d="M54 64 L76 40 L156 40 L176 64Z" fill="#3a1596"/><path d="M14 104 L262 108 L262 116 L6 112Z" fill="#9d7dff"/>
        <text x="138" y="100" text-anchor="middle" font-family="Anton" font-size="26" fill="#fff">7</text>
        <circle cx="116" cy="18" r="30" fill="#ff7650"/><path d="M90 16 Q116 6 142 16 L142 26 L90 26Z" fill="#9fd6ff"/><path d="M98 -8 Q116 -16 134 -8" stroke="#fff" stroke-width="5" fill="none"/>
        <rect x="226" y="72" width="50" height="12" rx="5" fill="#d9ccff"/>
        <circle cx="54" cy="126" r="26" fill="#140d24"/><circle cx="54" cy="126" r="10" fill="#d9ccff"/><circle cx="224" cy="126" r="26" fill="#140d24"/><circle cx="224" cy="126" r="10" fill="#d9ccff"/>
        <path d="M-30 84 h34 M-50 104 h48 M-24 66 h24" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".8"/>
        <path d="M290 30 q14 -24 30 -4 q-10 22 -30 4z" fill="#ffd23f" stroke="#c99a12" stroke-width="3"/></g>`},
    gym: {sky: ["#1b1b22", "#3a2a08"], t1: "#ffffff", t2: "#ffd23f", ink: "#140d24", lines: ["ROID", "BROS"], ty: 108, ts: 76, tag: "Never skip leg day.", art: `
      <path d="M200 140 L400 533 L0 533Z" fill="#ffd23f" opacity=".10"/>
      ${[0, 1, 2, 3, 4].map(k => `<rect x="${k * 86 - 10}" y="0" width="34" height="533" fill="#fff" opacity=".03"/>`).join("")}
      <g transform="translate(200 330)">
        <ellipse cx="0" cy="150" rx="170" ry="18" fill="#000" opacity=".5"/>
        <g transform="translate(-82 0)"><path d="M-46 -60 Q-70 0 -40 70 L40 70 Q70 0 46 -60 Q0 -84 -46 -60Z" fill="#e6a274"/><path d="M-30 -30 Q0 -14 30 -30 M-24 10 Q0 22 24 10 M-20 40 Q0 50 20 40" stroke="#a5653d" stroke-width="4" fill="none"/>
          <path d="M-46 -54 Q-106 -60 -104 -120 Q-80 -150 -64 -114 Q-64 -80 -40 -70" fill="#e6a274" stroke="#a5653d" stroke-width="3"/><ellipse cx="-86" cy="-112" rx="22" ry="18" fill="#f0b48a"/>
          <ellipse cx="0" cy="-104" rx="30" ry="34" fill="#e6a274"/><path d="M-30 -112 Q0 -150 30 -112 Q14 -126 0 -122 Q-14 -126 -30 -112Z" fill="#3a2a1a"/><path d="M-16 -104 h10 M6 -104 h10" stroke="#140d24" stroke-width="5" stroke-linecap="round"/><path d="M-12 -84 Q0 -76 12 -84" stroke="#7a3d1e" stroke-width="4" fill="none"/>
          <path d="M-40 70 L-44 150 L-10 150 L-4 90 L4 90 L10 150 L44 150 L40 70Z" fill="#5b2bd6"/></g>
        <g transform="translate(82 0) scale(-1 1)"><path d="M-46 -60 Q-70 0 -40 70 L40 70 Q70 0 46 -60 Q0 -84 -46 -60Z" fill="#8a5636"/><path d="M-30 -30 Q0 -14 30 -30 M-24 10 Q0 22 24 10 M-20 40 Q0 50 20 40" stroke="#5a3218" stroke-width="4" fill="none"/>
          <path d="M-46 -54 Q-106 -60 -104 -120 Q-80 -150 -64 -114 Q-64 -80 -40 -70" fill="#8a5636" stroke="#5a3218" stroke-width="3"/><ellipse cx="-86" cy="-112" rx="22" ry="18" fill="#9a6644"/>
          <ellipse cx="0" cy="-104" rx="30" ry="34" fill="#8a5636"/><path d="M-30 -110 Q-30 -144 0 -140 Q30 -144 30 -110Z" fill="#140d24"/><rect x="-24" y="-112" width="48" height="12" rx="6" fill="#140d24"/><path d="M-12 -84 Q0 -78 12 -84" stroke="#3a1a0a" stroke-width="4" fill="none"/>
          <path d="M-40 70 L-44 150 L-10 150 L-4 90 L4 90 L10 150 L44 150 L40 70Z" fill="#e2471f"/></g>
        <g transform="translate(0 -168)"><rect x="-150" y="-7" width="300" height="14" rx="5" fill="#cfd3dc"/>${[-138, -116, 116, 138].map(x => `<rect x="${x - 10}" y="-46" width="20" height="92" rx="5" fill="#140d24" stroke="#ffd23f" stroke-width="3"/>`).join("")}</g>
      </g>`},
    monkey: {sky: ["#0f5132", "#7cc95a"], t1: "#ffffff", t2: "#ffd23f", ink: "#0b2a17", lines: ["JRMN", "MONKEYS"], ty: 100, ts: 64, tag: "Go bananas.", art: `
      <path d="M200 160 L400 533 L0 533Z" fill="#fff9c4" opacity=".14"/>
      ${[[20, 200, 1.4, 20], [380, 170, 1.3, 160], [10, 460, 1.2, -20], [392, 470, 1.4, 200], [200, 520, 1.6, 90]].map(([x, y, k, r]) => `<path transform="translate(${x} ${y}) rotate(${r}) scale(${k})" d="M0 0 Q50 -60 110 -24 Q60 -36 0 0Z M0 0 Q40 46 96 60 Q36 54 0 0Z M0 0 Q-10 -70 30 -110 Q10 -60 0 0Z" fill="#0b3d24"/>`).join("")}
      <path d="M60 140 Q90 260 70 400" stroke="#5a3a1a" stroke-width="8" fill="none"/><path d="M340 120 Q300 240 330 380" stroke="#5a3a1a" stroke-width="8" fill="none"/>
      <g transform="translate(200 320)">
        <path d="M70 70 Q140 90 150 20" stroke="#8b5a2b" stroke-width="14" fill="none" stroke-linecap="round"/>
        <ellipse cx="0" cy="96" rx="70" ry="60" fill="#8b5a2b"/><ellipse cx="0" cy="104" rx="44" ry="40" fill="#e8b98a"/>
        <circle cx="-96" cy="-10" r="40" fill="#8b5a2b"/><circle cx="-96" cy="-10" r="22" fill="#e8b98a"/><circle cx="96" cy="-10" r="40" fill="#8b5a2b"/><circle cx="96" cy="-10" r="22" fill="#e8b98a"/>
        <circle cx="0" cy="0" r="98" fill="#8b5a2b"/><path d="M-62 -8 Q-60 -64 0 -50 Q60 -64 62 -8 Q70 72 0 80 Q-70 72 -62 -8Z" fill="#e8b98a"/>
        <ellipse cx="-30" cy="-12" rx="14" ry="16" fill="#fff"/><ellipse cx="30" cy="-12" rx="14" ry="16" fill="#fff"/><circle cx="-26" cy="-8" r="8" fill="#140d24"/><circle cx="34" cy="-8" r="8" fill="#140d24"/><circle cx="-23" cy="-12" r="3" fill="#fff"/><circle cx="37" cy="-12" r="3" fill="#fff"/>
        <path d="M-48 -38 Q-30 -48 -14 -38 M14 -38 Q30 -48 48 -38" stroke="#5a3a1a" stroke-width="5" fill="none" stroke-linecap="round"/>
        <ellipse cx="0" cy="22" rx="14" ry="9" fill="#5a3a1a"/><path d="M-36 40 Q0 76 36 40 Q0 56 -36 40Z" fill="#5a1a1a"/><path d="M-24 44 h48 v6 h-48z" fill="#fff"/>
        <path d="M-150 -40 Q-100 -70 -70 -30" stroke="#8b5a2b" stroke-width="16" fill="none" stroke-linecap="round"/>
        <path d="M-176 -64 Q-150 -110 -112 -96 Q-140 -86 -150 -50 Q-160 -40 -176 -64Z" fill="#ffd23f" stroke="#c99a12" stroke-width="3"/>
      </g>`},
    tbd: {sky: ["#1a0f33", "#3b1f7a"], t1: "#ffffff", t2: "#c7b3ff", ink: "#120a24", lines: ["COMING", "SOON"], ty: 400, ts: 54, tag: "Next game in the works.", art: `
      <rect x="40" y="70" width="320" height="250" rx="18" fill="none" stroke="#c7b3ff" stroke-opacity=".35" stroke-width="4" stroke-dasharray="14 12"/>
      <text x="200" y="270" text-anchor="middle" font-family="Archivo Black,Arial Black,sans-serif" font-size="220" fill="#c7b3ff" opacity=".85">?</text>
      <text x="200" y="455" text-anchor="middle" font-family="Anton" font-size="26" letter-spacing="6" fill="#d9ccff" opacity=".8">TBD</text>`},
  }[g.art];
  // full-bleed cover art carries its own title and tagline, so it skips the bottom bar, credit and badge
  const foot = `<rect x="0" y="499" width="400" height="34" fill="#000" opacity=".55"/><text x="14" y="522" font-family="DM Sans" font-weight="700" font-size="15" fill="#fff">${esc(C.tag)}</text>${g.by ? `<text x="200" y="490" text-anchor="middle" font-family="DM Sans" font-weight="800" font-size="12" letter-spacing="2" fill="#fff" opacity=".9" stroke="#000" stroke-opacity=".35" stroke-width="3" paint-order="stroke">${/^[AEIOU]/i.test(g.by) ? "AN" : "A"} ${esc(g.by.toUpperCase())} GAME</text>` : ""}<g transform="translate(352 516)"><rect x="-30" y="-14" width="60" height="22" rx="4" fill="#fff"/><text x="0" y="3" text-anchor="middle" font-family="Archivo Black" font-size="12" fill="#2a1068">JRMN</text></g>`;
  return `<svg viewBox="0 0 400 533" role="img" aria-label="${esc(g.title)} cover"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.sky[0]}"/><stop offset="1" stop-color="${C.sky[1]}"/></linearGradient><linearGradient id="${id}t" x1="0" y1="0" x2="0" y2="1"><stop offset=".35" stop-color="${C.t1}"/><stop offset="1" stop-color="${C.t2}"/></linearGradient></defs>
   ${g.img ? `<image href="${esc(g.img)}" x="0" y="30" width="400" height="${g.full ? 503 : 533}" preserveAspectRatio="xMidYMin slice"/>` : `<rect width="400" height="533" fill="url(#${id})"/>${C.art}
   ${title(C.lines, C.ty, C.ts, C.t1, C.ink)}`}
   ${g.rating ? ratingBox(g.rating, 12, 404) : ""}
   <rect x="0" y="0" width="400" height="30" fill="#5b2bd6"/><text x="14" y="21" font-family="DM Sans" font-weight="800" font-size="14" fill="#fff">JRMN GAMES</text><text x="386" y="21" text-anchor="end" font-family="Anton" font-size="15" fill="#d9ccff">No. ${String(i + 1).padStart(2, "0")}</text>
   ${g.full ? "" : foot}
</svg>`;
}

function games() {
  return `<section class="hero band"><div class="wrap"><p class="kick">Made by the group</p><h1>Games</h1><p style="color:var(--chalk);max-width:60ch">The JRMN shelf. Pick a cover to play; games open in a new tab.</p></div></section>
  <section class="band"><div class="wrap"><div class="games">${GAMES.map((g, i) => `<div class="game${g.tbd ? " tbd" : ""}">${g.tbd ? `<div style="display:grid;gap:6px;align-content:start">${cover(g, i)}<b>${esc(g.title)}</b><span class="dim small">${esc(g.sub)}</span></div>` : `<a href="${esc(g.url)}" target="_blank" rel="noopener" style="display:grid;gap:6px;color:inherit;text-decoration:none">${cover(g, i)}<b>${esc(g.title)}</b><span class="dim small">${esc(g.sub)}</span></a>`}${g.by ? `<a class="small maker" href="#owner-${ownerIdx(g.by)}">Made by <b>${esc(g.by)}</b></a>` : ""}</div>`).join("")}</div>
  <p class="note">Some games live in other people's Claude accounts and may ask you to sign in.</p></div></section>`;
}

// ===================== PLAYOFF ODDS =====================
// hub/odds.py plays out the rest of the season every night; the page only shows it while it matches the standings
const oddsFor = sp => { const D = L(sp), o = D.odds; return o && o.season === curSeason(sp) && !D.champs[o.season]?.champ && D.tables[o.season][0].games === o.week ? o : null; };
const nWord = n => ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"][n] || String(n);
const pctTxt = (v, r = {}) => v == null ? "–" : r.lock ? "In" : r.out ? "Out" : v >= 99.5 ? ">99%" : v < .5 ? "<1%" : Math.round(v) + "%";
const pctLow = v => v == null ? "–" : v >= 99.5 ? ">99%" : v <= 0 ? "0%" : v < .5 ? "<1%" : Math.round(v) + "%";
function oddsBlock(sp, full) {
  const o = oddsFor(sp); if (!o) return "";
  const T = Object.fromEntries(L(sp).tables[o.season].map(r => [r.t, r])), hl = STATE[sp + "ohl"] || o.rows.find(r => r.in < 90)?.t || o.rows[0].t, rem = o.last - o.week;
  if (full) after(() => {
    const el = $("#oddsch"); if (!el) return;
    lineChart(el, {xs: o.weeks, series: o.rows.map(r => ({id: r.t, name: team(sp, r.t).name, short: team(sp, r.t).name.slice(0, 16), v: o.hist[r.t]})), hl: [hl], yMin: 0, yMax: 100, fmtY: v => Math.round(v) + "%", tipFmt: pctLow, xLabel: w => "Wk " + w, yLabel: "Chance to make the playoffs"});
    $("#oddshl").onchange = e => { STATE[sp + "ohl"] = e.target.value; route.keep = true; route(); };
  });
  const chg = r => { const h = o.hist[r.t], d = h.length > 1 ? Math.round(h[h.length - 1]) - Math.round(h[h.length - 2]) : 0; return d ? `<small class="${d > 0 ? "up" : "dn"}">${d > 0 ? "▲" : "▼"} ${Math.abs(d)}</small>` : ""; };
  const table = `<div class="scroll"><table class="podds"><thead><tr><th>Team</th><th>Make the playoffs</th>${full ? `<th class="r">With a win</th><th class="r">With a loss</th><th class="r">Likely wins</th>${o.byes ? `<th class="r">First-round bye</th>` : ""}` : ""}<th class="r">Win it all</th></tr></thead><tbody>${o.rows.map(r => `<tr><td class="name">${tlink(sp, r.t)}<small class="dim">${rec(T[r.t].w, T[r.t].l, T[r.t].tie)}${full ? ` · next: ${tname(sp, r.vs)}` : ""}</small></td>
    <td class="od"><div class="odw"><span class="odb"><i style="width:${r.in}%"></i></span><b class="num">${pctTxt(r.in, r)}</b>${chg(r)}</div></td>
    ${full ? `<td class="r">${pctLow(r.ifw)}</td><td class="r">${pctLow(r.ifl)}</td><td class="r">${f1(r.w)}</td>${o.byes ? `<td class="r">${pctLow(r.bye)}</td>` : ""}` : ""}<td class="r"><b>${pctLow(r.title)}</b></td></tr>`).join("")}</tbody></table></div>`;
  const how = `<details class="how"><summary>How are these worked out?</summary><p>The site plays out the last ${rem} week${rem === 1 ? "" : "s"} ${o.sims.toLocaleString()} times on the real schedule. Each team scores around its own average, with the same ups and downs teams have shown from week to week, and averages are pulled a little toward the league's because ${o.week} week${o.week === 1 ? " is" : "s is"} a short sample.${o.week < 3 ? " This early, how much scores swing is taken from last season." : ""} ${nWord(o.spots)} teams get in, by wins and then points${o.div ? ", with each division leader seeded ahead of the rest" : ""}${o.byes ? `, and the top ${o.byes === 1 ? "seed skips" : nWord(o.byes).toLowerCase() + " skip"} the first round` : ""}. It doesn't know about injuries, trades still to come or games already locked in this week. "In" and "Out" appear only when it's certain. Arrows show the change since the week before.</p></details>`;
  return `<section class="band"><div class="wrap"><div class="sec-h"><h2>Playoff odds</h2>${full ? "" : `<a href="#${sp}-standings">Full odds ›</a>`}<p>${nWord(o.spots)} of ${o.rows.length} get in, with ${rem} week${rem === 1 ? "" : "s"} to play. Through week ${o.week}${full ? `, plus what a win or loss in week ${o.week + 1} would do` : ""}.</p></div>${table}
   ${full && o.weeks.length > 1 ? `<div class="sec-h" style="margin-top:28px"><h3>How the odds have moved</h3><div class="controls"><label class="small dim" for="oddshl">Follow</label><select id="oddshl">${o.rows.map(r => `<option value="${esc(r.t)}" ${r.t === hl ? "selected" : ""}>${tname(sp, r.t)}</option>`).join("")}</select></div></div><svg class="chart" id="oddsch" role="img" aria-label="Playoff odds by week"></svg>` : ""}${how}</div></section>`;
}

// ===================== SEARCH (whole site) and player pickers =====================
const plain = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
const PROF = {};
const loadProf = sp => PROF[sp] = PROF[sp] || fetch(`data/profiles-${sp}.json`, {cache: "no-cache"}).then(r => { if (!r.ok) throw Error("The player list didn't load."); return r.json(); }).then(j => DB["prof_" + sp] = DB["prof_" + sp] || j).catch(e => { delete PROF[sp]; throw e; });
const curTeam = p => { const x = p.st[p.st.length - 1]; return x && !x.to ? x.t : null; };
function playerItems(sp) {
  return Object.entries(DB["prof_" + sp] || {}).map(([pid, p]) => { const t = curTeam(p), r = p.rk?.[curSeason(sp)]; return {h: `${sp}-player-${pid}`, pid, n: p.n, k: plain(p.n), t, sp, sub: [SPORT[sp].label, p.pos, t ? team(sp, t).name : "Free agent"].filter(Boolean).join(" · "), w: r ? r[0] : 900, kind: 2}; });
}
function pageItems() {
  const out = [["home", "Home"], ["owners", "Owners"], ["owners-rivals", "Rivalries"], ["owners-trophies", "Trophy room"], ["games", "Games"]].map(([h, n]) => ({h, n, sub: "Page"}));
  for (const s of ["poker", ...SPORTS]) for (const [h, n] of SUBS[s]) out.push({h, n: `${s === "poker" ? "Poker" : SPORT[s].label}: ${n}`, sub: "Page"});
  for (const sp of ["nba", "nfl"]) for (const [k, n] of [["calc", "Trade calculator"], ["find", "Trade finder"], ["rank", "Dynasty rankings"]]) out.push({h: `${sp}-${k}`, n: `${SPORT[sp].label}: ${n}`, sub: "Page"});
  for (const sp of SPORTS) for (const t of Object.keys(L(sp).teams)) out.push({h: `${sp}-team-${t}`, n: team(sp, t).name, sub: `${SPORT[sp].label} team · ${team(sp, t).owner}`, x: team(sp, t).owner, sp, t, kind: 0});
  DB.owners.forEach((o, i) => out.push({h: `owner-${i}`, n: ownerLabel(o), sub: "Owner", x: o.name, kind: 0}));
  DB.poker.people.filter(p => pokerOwner(p.id) < 0).forEach(p => out.push({h: "poker-players", n: p.full, sub: "Poker player", x: p.id, kind: 1}));
  return out.map(x => ({kind: 3, w: 0, ...x, k: plain(x.n) + " " + plain(x.x)}));
}
function findIn(items, q, max = 12) {
  const ws = plain(q).split(" ").filter(Boolean); if (!ws.length) return [];
  const all = ws.join(" "), score = x => {
    const parts = x.k.split(" "); let s = 0;
    for (const w of ws) { if (parts.some(p => p.startsWith(w))) s += 2; else if (x.k.includes(w)) s += 1; else return 0; }
    return s + (x.k.startsWith(all) ? 1.5 : 0) + (x.k.trim() === all ? 3 : 0);
  };
  return items.map(x => ({x, s: score(x)})).filter(r => r.s).sort((a, b) => b.s - a.s || a.x.kind - b.x.kind || a.x.w - b.x.w).slice(0, max).map(r => r.x);
}
const hitRow = (x, i, on) => `<li role="option" id="hit${i}" data-i="${i}" aria-selected="${i === on}">${x.t ? logo(x.sp, x.t) : `<span class="logo" aria-hidden="true">${esc(initials(x.n))}</span>`}<span><b>${esc(x.n)}</b><small>${esc(x.sub)}</small></span></li>`;
// a text box with a pick list under it; used by the site search and by Compare
function typeahead(input, list, items, pick) {
  let on = 0, hits = [];
  const show = () => {
    hits = findIn(items(), input.value); on = 0;
    list.innerHTML = hits.map((x, i) => hitRow(x, i, on)).join("") || (input.value.trim() ? `<li class="none">No matches for “${esc(input.value.trim())}”</li>` : "");
    list.hidden = !input.value.trim(); input.setAttribute("aria-expanded", String(!list.hidden));
  };
  input.oninput = show;
  input.onkeydown = e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!hits.length) return; on = (on + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length; list.querySelectorAll("li").forEach((l, i) => { l.setAttribute("aria-selected", i === on); if (i === on) l.scrollIntoView({block: "nearest"}); }); }
    else if (e.key === "Enter" && hits[on]) { e.preventDefault(); pick(hits[on]); }
  };
  list.onclick = e => { const l = e.target.closest("li[data-i]"); if (l) pick(hits[+l.dataset.i]); };
  return show;
}
function openSearch() {
  let d = $("#search");
  if (!d) {
    d = document.createElement("dialog"); d.id = "search"; d.setAttribute("aria-label", "Search the site");
    d.innerHTML = `<div class="srow"><input type="search" id="sq" placeholder="Player, team or owner" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="shits" aria-label="Search the site"><button type="button" id="sx">Close</button></div><p class="small dim" id="sn"></p><ul class="hits" id="shits" role="listbox" hidden></ul>`;
    document.body.appendChild(d);
    const pages = pageItems(); let pl = {};
    const show = typeahead($("#sq"), $("#shits"), () => [...pages, ...SPORTS.flatMap(sp => pl[sp] || [])], x => { d.close(); location.hash = x.h; });
    d.load = () => { $("#sn").textContent = ""; SPORTS.forEach(sp => loadProf(sp).then(() => { pl[sp] = pl[sp] || playerItems(sp); show(); }).catch(() => { $("#sn").textContent = "Some players couldn't load. Close this and try again."; })); };
    $("#sx").onclick = () => d.close();
    d.onclick = e => { if (e.target === d) d.close(); };
    d.show_ = show;
  }
  $("#sq").value = ""; d.show_(); d.showModal(); $("#sq").focus(); d.load();
}
addEventListener("keydown", e => { if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.target.closest?.("input,select,textarea,dialog") && DB.poker) { e.preventDefault(); openSearch(); } });

// ===================== COMPARE TWO PLAYERS =====================
function lgCompare(sp, head, a, b) {
  const D = L(sp), key = "prof_" + sp, title = head("Compare players", "Pick any two and see who has the edge.");
  if (!DB[key]) {
    loadProf(sp).then(() => { route.keep = true; route(); }).catch(e => { $("#app").innerHTML = title + `<div class="wrap band"><p>${esc(e.message)} Refresh to try again.</p></div>`; });
    return title + `<div class="wrap band"><p class="dim">Loading players…</p></div>`;
  }
  const P = DB[key], cs = curSeason(sp), items = playerItems(sp), top = [...items].sort((x, y) => x.w - y.w);
  if (!P[a]) a = (top.find(x => x.pid !== b) || {}).pid;
  if (!P[b] || b === a) b = (top.find(x => x.pid !== a) || {}).pid;
  const ids = [a, b], m = sp === "mlb", LK = sp === "nba" ? "Locks" : "Starts";
  const go = v => { const h = `${sp}-compare-${v[0]}-${v[1]}`, n = NAVSTACK[NAVSTACK.length - 1]; if (n) n.h = h; history.replaceState({jrmn: 1}, "", "#" + h); route.keep = true; route(); };
  const S = ids.map(id => {
    const p = P[id], g = D.seasons.flatMap(s => (p.g?.[s] || []).map(x => ({s, w: x[0], fp: x[1], k: x[2]}))), c = g.filter(x => x.s === cs), mean = z => z.length ? z.reduce((q, x) => q + x.fp, 0) / z.length : null, r = p.rk?.[cs];
    const sd = c.length > 4 ? Math.sqrt(c.reduce((q, x) => q + (x.fp - mean(c)) ** 2, 0) / c.length) : null;
    return {id, p, g, c, t: curTeam(p), r, wl: p.wl || [0, 0, 0], v: m ? {avg: p.tot.avg, gp: p.tot.gp, tot: p.tot.tot} : {avg: mean(c), all: D.seasons.length > 1 ? mean(g) : null, gp: c.length, best: c.length ? Math.max(...c.map(x => x.fp)) : null, last: c.length ? mean(c.slice(sp === "nba" ? -10 : -4)) : null, tot: c.reduce((q, x) => q + x.fp, 0), cv: sd != null && mean(c) > 0 ? sd / mean(c) * 100 : null, lk: (p.sw || []).filter(x => x[0] === cs).length}};
  });
  const nm = x => x == null ? "–" : f1(x), int = x => x == null ? "–" : String(x), noLog = x => !m && !x.g.length;
  // [label, value, how to print it, which way is better: 1 high, -1 low, 0 neither, small note]
  const R = [["Per game", x => x.v.avg, nm, 1, cs], ...(m ? [] : [["Per game, all seasons", x => x.v.all, nm, 1, `since ${D.seasons[0]}`], [sp === "nba" ? "Last 10 games" : "Last 4 games", x => x.v.last, nm, 1, "per game"], ["Best game", x => x.v.best, nm, 1, cs]]),
    ["Games played", x => noLog(x) ? null : x.v.gp, int, 1, cs], ["Total points", x => noLog(x) ? null : x.v.tot, nm, 1, cs], ["Overall rank", x => x.r ? x.r[0] : null, x => x == null ? "–" : ord(x), -1, m ? "by total points" : "by points per game"],
    ...(m ? [] : [["Ups and downs", x => x.v.cv, x => x == null ? "–" : "±" + Math.round(x) + "%", -1, "game to game, lower is steadier"], [LK, x => x.v.lk, int, 1, `${cs}, all JRMN teams`]]),
    ...(m ? [] : [[`Record when ${sp === "nba" ? "locked" : "started"}`, x => { const n = x.wl[0] + x.wl[1] + x.wl[2]; return n ? (x.wl[0] + x.wl[2] / 2) / n : null; }, null, 1, "all seasons"]]),
    ["Age", x => x.p.age == null ? null : +x.p.age, int, 0, ""], ["JRMN teams", x => new Set(x.p.st.map(s => s.t)).size, int, 0, "all time"], ["Times traded", x => x.p.st.filter(s => s.how === "trade" && !s.rev).length, int, 0, "all time"]].filter(r => S.some(x => r[1](x) != null));
  let win = [0, 0];
  const rows = R.map(([l, f, p, dir, note]) => {
    const v = S.map(f), sh = i => p ? p(v[i]) : v[i] == null ? "–" : rec(...S[i].wl), d = dir && v[0] != null && v[1] != null && sh(0) !== sh(1) && v[0] !== v[1] ? (v[0] > v[1] === dir > 0 ? 0 : 1) : -1; if (d >= 0) win[d]++;
    return `<div class="cmp-r"><b class="num ${d === 0 ? "w" : ""}">${sh(0)}</b><span>${l}${note ? `<small>${esc(note)}</small>` : ""}</span><b class="num ${d === 1 ? "w" : ""}">${sh(1)}</b></div>`;
  }).join("");
  const card = (x, i) => `<div class="cmp-p"><label class="small" for="cq${i}">${i ? "Second" : "First"} player</label><div class="cmp-q"><input type="search" id="cq${i}" placeholder="Change player" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="cl${i}"><ul class="hits" id="cl${i}" role="listbox" hidden></ul></div>
    <div class="cmp-f">${x.t && team(sp, x.t).logo ? `<img class="plogo" src="${esc(team(sp, x.t).logo)}" alt="">` : ""}${x.p.pic ? `<img class="pface" src="img/players/${sp}-${esc(x.id)}.webp?v=${esc(x.p.pic)}" alt="" onerror="cmpPhoto(this, '${sp}-${esc(x.id)}', ${+x.id % 48})">` : ""}</div>
    <a class="cmp-n" href="#${sp}-player-${esc(x.id)}">${esc(x.p.n)}</a><p>${[x.p.pos, x.t ? tname(sp, x.t) : "Free agent", x.p.inj].filter(Boolean).map((s, k) => k === 1 ? s : esc(s)).join(" · ")}</p></div>`;
  const both = D.trades.filter(t => { const n = Object.values(t.sides).flat().map(i => i.pid); return !t.reversed && ids.every(id => n.includes(id)); });
  const wk = [...new Set(S.flatMap(x => x.c.map(g => g.w)))].sort((x, y) => x - y);
  after(() => {
    ids.forEach((_, i) => { const q = $("#cq" + i), l = $("#cl" + i); if (!q) return; typeahead(q, l, () => items.filter(x => x.pid !== ids[1 - i]), x => { const v = [...ids]; v[i] = x.pid; go(v); }); q.onblur = () => setTimeout(() => { l.hidden = true; q.setAttribute("aria-expanded", "false"); }, 180); });
    const el = $("#cmpch"); if (el) lineChart(el, {xs: wk, hl: ids, yMin: 0, yLabel: "Fantasy points", xLabel: w => "Wk " + w, fmtY: v => f1(v).replace(/\.0$/, ""), tipFmt: f1, series: S.map(x => ({id: x.id, name: x.p.n, short: lastName(x.p.n), v: wk.map(w => { const z = x.c.filter(g => g.w === w); return z.length ? z.reduce((q, g) => q + g.fp, 0) / z.length : null; })}))});
  });
  const hist = x => `<div><div class="sec-h"><h3>${esc(x.p.n)}</h3></div><ul class="cmp-h">${[...x.p.st].reverse().map(s => `<li>${logo(sp, s.t)}<span><b>${tname(sp, s.t)}</b><small>${s.how === "draft" ? `Drafted ${ord(s.pick[2])} overall (${esc(s.pick[0])})` : s.how === "trade" ? `Traded${s.prev ? ` from ${tname(sp, s.prev)}` : ""}${s.for?.length ? ` for ${linkNames(sp, esc(s.for.join(", ")))}` : ""}` : s.how === "waiver" ? "Claimed on waivers" : s.how === "commissioner" ? "Moved by the commissioner" : "Signed as a free agent"} · ${dstr(s.from)}</small></span></li>`).join("") || '<li class="dim">Never on a JRMN team</li>'}</ul></div>`;
  return `<section class="hero band">${ART(sp)}<div class="wrap"><p class="kick">${esc(D.name)} · Compare players</p><h1 class="cmp-t">${esc(S[0].p.n)} vs ${esc(S[1].p.n)}</h1><div class="cmp-top">${card(S[0], 0)}${card(S[1], 1)}</div></div></section>
  <section class="band"><div class="wrap cmp"><p class="cmp-s">${win[0] === win[1] ? "Dead even across the categories below." : `<b>${esc(S[win[0] > win[1] ? 0 : 1].p.n)}</b> leads ${Math.max(...win)} of the ${win[0] + win[1]} categories that split them.`}</p>${rows}</div></section>
  ${wk.length > 1 ? `<section class="band alt"><div class="wrap"><div class="sec-h"><h2>Week by week, ${cs}</h2><p>${sp === "nba" ? "Average points per game each week." : "Points each week."}</p></div><svg class="chart" id="cmpch" role="img" aria-label="Points by week for both players"></svg></div></section>` : ""}
  ${both.length ? `<section class="band"><div class="wrap"><div class="sec-h"><h2>In the same trade</h2></div><div style="display:grid;gap:14px">${both.map(t => tradeCard(sp, t)).join("")}</div></div></section>` : ""}
  <section class="band"><div class="wrap"><div class="sec-h"><h2>How they got here</h2></div><div class="grid2">${hist(S[0])}${hist(S[1])}</div></div></section>`;
}
window.cmpPhoto = (img, key, n) => { img.onerror = () => img.remove(); const f = `data/photos-${String(n).padStart(2, "0")}.json`; (PACKS[f] = PACKS[f] || fetch(f).then(r => { if (!r.ok) throw 0; return r.json(); })).then(j => { if (!j[key]) throw 0; img.src = "data:image/webp;base64," + j[key]; }).catch(() => img.remove()); };

// ===================== TRADE CALCULATOR =====================
// A made-up trade is run through the same tradeVerdict as the real ones (t.calc only turns off the "too early" rules, since nothing in it has been played).
// The address holds the whole deal: #nba-calc-<team>_<piece>_<piece>-<team>_<piece>; a pick is k2028r1o2 (season, round, original team). Pieces are what that team SENDS.
const calcPicks = (sp, tm) => {
  const D = L(sp), y0 = +curSeason(sp) + 1, out = [];
  for (const y of [y0, y0 + 1, y0 + 2]) { if (D.drafts[y]) continue; for (let r = 1; r <= (D.draft_rounds || 3); r++) for (const o of Object.keys(D.teams)) if ((D.future_picks?.[y]?.[r]?.[o] || o) === tm) out.push(`k${y}r${r}o${o}`); }
  return out;
};
function calcPiece(sp, tok) {
  const m = /^k(\d{4})r(\d)o(\w+)$/.exec(tok);
  if (m) return {k: "pick", season: m[1], round: +m[2], orig: m[3]};
  const p = player(sp, tok), lvl = formLevel(sp, p);
  return {k: "p", pid: tok, n: p.n, pos: p.pos, gp: 0, tot: 0, avg: 0, ...(lvl ? {lvl} : {})};
}
const calcTrade = (sp, [a, b], [ta, tb]) => {
  const w = Math.max(0, ...Object.values(L(sp).grid[curSeason(sp)] || {}).flatMap(x => Object.keys(x).map(Number))) + 1, side = (toks, to) => toks.map(k => { const i = calcPiece(sp, k); return i.k === "p" ? {...i, now: to} : i; });
  return {id: ["calc", a, ...ta, "to", b, ...tb].join("_"), calc: true, s: curSeason(sp), w, day: new Date().toISOString().slice(0, 10), ms: Date.now(), sides: {[a]: side(tb, a), [b]: side(ta, b)}};
};
// one piece on its own, as a share of the most valuable player in the league (100)
const WORTH = {};
function worthRaw(sp, tok) { const k = sp + tok; if (!(k in WORTH)) { const i = calcPiece(sp, tok); WORTH[k] = todayValue(sp, {id: "one_" + tok, ms: Date.now(), sides: {x: [i.k === "p" ? {...i, now: "x"} : i]}}, "x").v; } return WORTH[k]; }
const worthMax = sp => WORTH[sp + "*"] = WORTH[sp + "*"] || Math.max(...Object.values(L(sp).rosters).flat().map(p => worthRaw(sp, p)));
const worth = (sp, tok) => Math.round(worthRaw(sp, tok) / worthMax(sp) * 100);
const calcPickTxt = (sp, i, tm) => [`${i.season} ${ord(i.round)}-round pick`, i.orig === tm ? "Own pick" : `From ${team(sp, i.orig).name}`];
function calcRead(sp, T, P) {
  const t = calcTrade(sp, T, P), v = tradeVerdict(sp, t), base = leagueBase(sp), S = T.map(tm => v.sides.find(s => s.tm === tm));
  const [x, y] = S.map(s => s.value), hi = Math.max(x, y), m = hi ? (hi - Math.min(x, y)) / hi : 0, win = v.win === "=" ? -1 : T.indexOf(v.win);
  // this season only, with time he is expected to miss taken off
  const now = S.map(s => s.pieces.map(p => p.value * (1 - (injOutlook(sp, p.i.pid)?.miss || 0))).sort((a, b) => b - a).reduce((a, q, k) => a + q * (DEPTH[k] ?? .05), 0));
  const nm = win < 0 ? "" : team(sp, T[win]).name, tiny = hi < base * .05;
  const title = tiny ? "Nothing much here" : win < 0 ? "Fair trade" : m > .5 && (hi - Math.min(x, y)) / base / FUT > .3 ? `Lopsided: ${nm} win big` : m < .3 || /^Small/.test(v.verdict) ? `Slight edge: ${nm}` : `${nm} win this one`;
  return {t, v, S, val: [x, y], now, win, m, title, tiny, pts: [x, y].map(q => Math.round(q / worthMax(sp) * 100))};
}
function calcFix(sp, T, P, r) {                                // one more piece from the side that's ahead that would even it out
  if (r.win < 0 || r.tiny) return [];
  const w = r.win, l = 1 - w, from = T[w];                       // the winner sends one more piece to the other side
  const out = [...(L(sp).rosters[from] || []), ...calcPicks(sp, from)].filter(k => !P[w].includes(k)).map(k => { const Q = [...P]; Q[w] = [...P[w], k]; const q = calcRead(sp, T, Q); return {k, q, d: Math.abs(q.val[0] - q.val[1]) / Math.max(...q.val, .01)}; })
    .filter(z => z.q.win < 0).sort((a, b) => a.d - b.d);
  const pick = out.find(z => z.k[0] === "k"), top = out.slice(0, 3);
  if (pick && !top.includes(pick)) top[Math.min(2, top.length)] = pick;
  return top;
}
function calcSheet(sp, tm, chosen, done) {                     // choose pieces: players by trade value, then picks
  let d = $("#cpick"); if (!d) { d = document.createElement("dialog"); d.id = "cpick"; d.className = "sheet"; d.setAttribute("aria-labelledby", "cph"); document.body.appendChild(d); }
  const on = new Set(chosen), ros = [...(L(sp).rosters[tm] || [])].sort((a, b) => worthRaw(sp, b) - worthRaw(sp, a)), pk = calcPicks(sp, tm);
  const row = k => { const i = calcPiece(sp, k), p = i.pid && player(sp, i.pid), c = p && p.l[curSeason(sp)], [a, b] = p ? [i.n, [i.pos, p.age ? "age " + p.age : "", c?.gp ? f1(c.avg) + " per game" : "no games this season", p.inj].filter(Boolean).join(" · ")] : calcPickTxt(sp, i, tm);
    return `<li><button type="button" data-k="${esc(k)}" aria-pressed="${on.has(k)}"><span class="ck" aria-hidden="true"></span><span><b>${esc(a)}</b><small>${esc(b)}</small></span><span class="num">${worth(sp, k)}</span></button></li>`; };
  d.innerHTML = `<div class="pk-top"><div><h2 id="cph">${tname(sp, tm)} send</h2><p class="small dim">Tap to add or remove. The number is trade value.</p></div><button type="button" class="shx">Done</button></div>
   <div class="cp-b"><input type="search" placeholder="Find a player or pick" aria-label="Find a player or pick" autocomplete="off"><h3>Players</h3><ul>${ros.map(row).join("")}</ul><h3>Draft picks</h3><ul>${pk.map(row).join("") || '<li class="dim">No picks left</li>'}</ul></div>`;
  const q = d.querySelector("input"); q.oninput = () => { const w = plain(q.value); d.querySelectorAll("li").forEach(l => { l.hidden = !!w && !plain(l.textContent).includes(w); }); };
  d.onclick = e => { const b = e.target.closest("[data-k]"); if (b) { const k = b.dataset.k; on.has(k) ? on.delete(k) : on.add(k); b.setAttribute("aria-pressed", on.has(k)); } else if (e.target === d || e.target.closest(".shx")) d.close(); };
  d.onclose = () => { unlockScroll(); done([...on]); };
  document.documentElement.classList.add("noscroll"); d.showModal(); d.scrollTop = 0; d.querySelector(".shx").focus({preventScroll: true});
}
const unlockScroll = () => { if (!document.querySelector("dialog[open]")) document.documentElement.classList.remove("noscroll"); };
const tradeTabs = (sp, on) => DYN(sp) ? `<nav class="seg tseg" aria-label="Trades">${[["trades", "All trades"], ["calc", "Calculator"], ["find", "Trade finder"], ["rank", "Rankings"]].map(([k, n]) => `<a href="#${sp}-${k}" ${k === (on || "trades") ? 'aria-current="page"' : ""}>${n}</a>`).join("")}</nav>` : "";
// one plain line per piece: what its value is made of
function pieceWhy(sp, tok, k) {
  const i = calcPiece(sp, tok);
  if (i.k === "pick") { const q = pickSpot(sp, i); return [pickName(sp, i), i.round > 1 ? "later rounds rarely turn into starters" : q > 1 ? "likely a top-three pick, since that team is near the bottom" : q < 1 ? "likely a late first, since that team is near the top" : "valued like an average first", k === "build" ? "worth a bit more to a rebuilding team" : k === "win" ? "worth a bit less to a contender" : ""]; }
  const p = player(sp, tok), lv = formLevel(sp, p), d = lv - playerRepl(sp, p), c = p.l[curSeason(sp)] || {gp: 0}, f5 = p.age != null ? ageFactor(sp, p.pos, +p.age + 4) / Math.max(.03, ageFactor(sp, p.pos, +p.age)) : 1, hot = p.rf != null && c.gp ? p.rf - c.avg : 0, io = injOutlook(sp, tok);
  return [p.n, `plays like ${f1(lv)} a game, ${Math.abs(d) < .5 ? "about typical" : f1(Math.abs(d)) + (d > 0 ? " above" : " below") + " a typical player"} at ${posOf(p).join("/")}`,
    p.age != null ? `${Math.floor(p.age)} years old, ${f5 >= 1.03 ? "still rising" : f5 <= .6 ? "near the end" : f5 < .9 ? "heading past his peak" : "in his prime"}` : "",
    Math.abs(hot) >= lv * .1 ? `${hot > 0 ? "hot" : "cold"} lately (${f1(p.rf)} over his last ${sp === "nba" ? 15 : 4})` : "", io && io.sev ? io.sev : "",
    k === "build" && f5 >= 1.03 ? "youth suits a rebuilding team" : k === "win" && f5 < 1.03 && d > 1 ? "win-now help suits a contender" : ""];
}
function lgCalc(sp, head, a = "", b = "") {
  if (!a && myTeam(sp)) a = myTeam(sp);
  const D = L(sp), T = [], P = [];
  [a, b].forEach((arg, i) => { const [t, ...k] = String(arg || "").split("_"); T[i] = D.teams[t] && !T.includes(t) ? t : ""; const own = T[i] ? new Set([...(D.rosters[t] || []), ...calcPicks(sp, t)]) : new Set(); P[i] = [...new Set(k)].filter(x => own.has(x)); });
  const lost = [a, b].reduce((n, arg, i) => n + new Set(String(arg || "").split("_").slice(1)).size - P[i].length, 0);
  const go = (t, p) => { const h = `${sp}-calc-${t.map((x, i) => [x || "0", ...p[i]].join("_")).join("-")}`, n = NAVSTACK[NAVSTACK.length - 1]; if (n) n.h = h; history.replaceState({jrmn: 1}, "", "#" + h); route.keep = true; route(); };
  const ready = T[0] && T[1] && P[0].length + P[1].length > 0, full = ready && P[0].length && P[1].length, r = full ? calcRead(sp, T, P) : null, fix = r ? calcFix(sp, T, P, r) : [];
  after(() => {
    document.querySelectorAll("[data-ct]").forEach(s => s.onchange = () => { const i = +s.dataset.ct, t = [...T], p = [...P]; t[i] = s.value; p[i] = []; go(t, p); });
    document.querySelectorAll("[data-ca]").forEach(x => x.onclick = () => { const i = +x.dataset.ca; calcSheet(sp, T[i], P[i], k => { const p = [...P]; p[i] = [...P[i].filter(z => k.includes(z)), ...k.filter(z => !P[i].includes(z))]; go(T, p); }); });
    document.querySelectorAll("[data-cx]").forEach(x => x.onclick = () => { const [i, k] = x.dataset.cx.split("|"), p = [...P]; p[i] = p[i].filter(z => z !== k); go(T, p); });
    document.querySelectorAll("[data-cf]").forEach(x => x.onclick = () => { const p = [...P]; p[r.win] = [...p[r.win], x.dataset.cf]; go(T, p); });
    const c = $("#cclear"); if (c) c.onclick = () => go(["", ""], [[], []]);
  });
  const piece = (k, i) => { const z = calcPiece(sp, k), p = z.pid && player(sp, z.pid), c = p && p.l[curSeason(sp)], [n, sub] = p ? [plink(sp, z.pid, z.n), esc([z.pos, p.age ? "age " + p.age : "", c?.gp ? f1(c.avg) + " per game" : "no games this season"].filter(Boolean).join(" · "))] : calcPickTxt(sp, z, T[i]).map(esc);
    return `<li><span><b>${n}</b>${p?.inj ? ` <span class="tag inj">${esc(p.inj)}</span>` : ""}<small>${sub}</small></span><span class="num">${worth(sp, k)}</span><button type="button" data-cx="${i}|${esc(k)}" aria-label="Remove ${esc(z.n || pickName(sp, z))}">✕</button></li>`; };
  const col = i => `<div class="cc"><div class="cc-h">${T[i] ? logo(sp, T[i], "lg") : '<span class="logo lg" aria-hidden="true">?</span>'}<div><label class="small dim" for="ct${i}">${i ? "Second" : "First"} team</label><select id="ct${i}" data-ct="${i}"><option value="">Choose a team</option>${D.tables[curSeason(sp)].map(x => x.t).filter(t => t !== T[1 - i]).map(t => `<option value="${esc(t)}" ${t === T[i] ? "selected" : ""}>${tname(sp, t)}</option>`).join("")}</select></div></div>
   ${T[i] ? `<p class="gets">${tname(sp, T[i])} send</p><ul class="cc-l">${P[i].map(k => piece(k, i)).join("")}</ul><button type="button" class="cc-add" data-ca="${i}">${P[i].length ? "Add or change pieces" : "Choose players and picks"}</button>` : `<p class="dim small">Pick a team to see its roster and draft picks.</p>`}</div>`;
  let res = "";
  if (r) {
    const bar = (lab, v) => { const s = v[0] + v[1] || 1, q = v[0] / s * 100; return `<div class="cbar"><p>${lab}</p><div class="cb-t" role="img" aria-label="${esc(team(sp, T[0]).name)} ${Math.round(q)} percent, ${esc(team(sp, T[1]).name)} ${100 - Math.round(q)} percent"><i style="width:${q}%"></i></div><div class="cb-l"><span>${tname(sp, T[0])} get ${Math.round(q)}%</span><span>${100 - Math.round(q)}% ${tname(sp, T[1])}</span></div></div>`; };
    const line = (s, i) => { const st = s.st || {}, o = r.S[1 - i], best = s.tv.rows.slice().sort((p, q) => q.fut - p.fut)[0], n = P[1 - i].filter(k => k[0] !== "k").length - P[i].filter(k => k[0] !== "k").length;
      const bits = [best ? `Best piece: ${esc(best.i.n || pickName(sp, best.i))}.` : "", s.avgAge != null && o.avgAge != null && Math.abs(s.avgAge - o.avgAge) >= 1 ? `Gets ${s.avgAge > o.avgAge ? "older" : "younger"}: average age ${f0(o.avgAge)} out, ${f0(s.avgAge)} in.` : "", n > 0 ? `Needs ${n} open roster spot${n > 1 ? "s" : ""}.` : ""];
      const fit = (st.k === "win" && s.dir === "buy") || (st.k === "build" && s.dir === "sell") ? "The deal fits where they are." : (st.k === "win" && s.dir === "sell") || (st.k === "build" && s.dir === "buy") ? "An unusual direction for where they are." : "";
      return `<div class="cres-t"><div class="cres-h">${logo(sp, s.tm, "lg")}<div><b>${esc(s.name)}</b>${st.label ? `<small>${esc(st.label)}${st.rank ? `, ${ord(st.rank)} of ${st.n}` : ""}</small>` : ""}</div><span class="num cg">${r.tiny ? "–" : r.v.grades[s.tm]}</span></div><p>${linkNames(sp, bits.concat(fit).filter(Boolean).join(" "))}</p></div>`; };
    const live = phase(sp) === "regular", tot = r.now[0] + r.now[1], share = live && tot > leagueBase(sp) * .1;
    const more = T.findIndex((_, i) => P[1 - i].length > P[i].length);
    res = `<section class="band alt" id="cres"><div class="wrap"><div class="cres"><div class="cres-top"><div><p class="small dim">Trade idea, judged like the trade overviews</p><h2>${esc(r.title)}</h2></div><button type="button" class="shb" data-share="calc|${sp}">${SHARE_ICON}Share this idea</button></div>
     <div class="cres-g">${r.S.map(line).join("")}</div>
     ${bar("Overall value, now and long term", r.val)}${share ? bar("Help this season only, injuries included", r.now) : ""}
     <div class="cwhy"><h3>Why these grades</h3>${r.S.map((x, i) => `<p><b>${esc(x.name)} get</b></p><ul>${P[1 - i].map(k => { const [n, ...w] = pieceWhy(sp, k, x.st && x.st.k); return `<li><b>${esc(n)}</b>: ${esc(w.filter(Boolean).join("; "))}.</li>`; }).join("")}</ul>`).join("")}</div>
     ${more >= 0 && r.win === 1 - more ? `<p class="small dim">${tname(sp, T[more])} get more pieces, but each extra piece counts for less because only so many can start.</p>` : ""}
     ${r.win >= 0 && !r.tiny ? `<div class="cfix"><h3>What would even it out</h3>${fix.length ? `<p class="small dim">Tap one and ${tname(sp, T[r.win])} add it to the deal.</p><div class="cfix-l">${fix.map(z => { const i = calcPiece(sp, z.k); return `<button type="button" data-cf="${esc(z.k)}"><span>+ ${esc(i.n || pickName(sp, i))}</span><small>value ${worth(sp, z.k)}</small></button>`; }).join("")}</div>` : `<p class="small dim">No single extra piece from ${tname(sp, T[r.win])} balances it. Try taking something out instead.</p>`}</div>` : ""}
     </div></div></section>`;
  } else if (T[0] && T[1]) res = `<section class="band alt"><div class="wrap"><p class="dim" style="margin:0">Add at least one piece from each team to see the grades.</p></div></section>`;
  return head("Trade calculator", "Build a trade between any two teams and see how it grades out. Just for fun: nothing here is a real offer.") + `
  <section class="band"><div class="wrap"><div class="ctop">${tradeTabs(sp, "calc")}${T[0] || T[1] ? '<button type="button" id="cclear" class="linkish">Start over</button>' : ""}</div>${lost > 0 && (T[0] || T[1]) && a ? `<p class="small dim">Some pieces in this link have changed teams since, so they were left out.</p>` : ""}<div class="cgrid">${col(0)}${col(1)}</div></div></section>${res}
  <section class="band"><div class="wrap"><details class="how"><summary>How does it grade?</summary><p>It uses the same formula as the trade overviews. Each player's level mixes this season, his recent games and last season, in the amounts that best predicted real results. That level is compared with a typical player at any position he can fill, then judged on two things, help right now and the next five years on an age curve, with serious injuries counted and extra credit for young players with room to grow. Team status counts too: contenders get more from help right now, rebuilding teams get more from youth and picks. Picks are valued by round and year, and next year's firsts also by where the original team stands. The trade value number compares one piece with the most valuable player in the league, who is 100. The best piece in a deal counts in full and each extra one counts for less, so a pile of bench players doesn't add up to a star.</p></details></div></section>`;
}

// ===================== SHARE IMAGES =====================
const SITE_URL = "https://shnis.github.io/jrmn/";
const SHARE_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>`;
const shareBtn = (what, label) => `<button type="button" class="shi" data-share="${esc(what)}" aria-label="${esc(label)}" title="Share">${SHARE_ICON}</button>`;
const loadImg = src => new Promise(ok => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
async function faceImg(sp, pid, pic) {
  const key = `${sp}-${pid}`, i = pic && await loadImg(`img/players/${key}.webp?v=${pic}`); if (i || !pic) return i;
  const f = `data/photos-${String(+pid % 48).padStart(2, "0")}.json`;
  try { const j = await (PACKS[f] = PACKS[f] || fetch(f).then(r => { if (!r.ok) throw 0; return r.json(); })); return j[key] ? loadImg("data:image/webp;base64," + j[key]) : null; } catch (e) { return null; }
}
const SW = 1080, SP = 60;
// small drawing kit: every text call shrinks or cuts to fit its width
function kit(x) {
  const K = {x, font: (z, ff = "DM Sans", wt = 700) => { x.font = `${wt} ${z}px "${ff}", system-ui, sans-serif`; },
    text(s, X, Y, z, o = {}) { s = String(s ?? ""); const ff = o.ff || "DM Sans", wt = o.wt || (ff === "DM Sans" ? 700 : 400), min = o.min || z * .6; x.textAlign = o.al || "left"; x.fillStyle = o.c || "#fff"; K.font(z, ff, wt);
      while (o.max && x.measureText(s).width > o.max && z > min) K.font(--z, ff, wt);
      if (o.max && x.measureText(s).width > o.max) { while (s.length > 1 && x.measureText(s + "…").width > o.max) s = s.slice(0, -1); s = s.trimEnd() + "…"; }
      x.fillText(s, X, Y); return x.measureText(s).width; },
    wrap(s, max, z, ff = "DM Sans", wt = 500) { K.font(z, ff, wt); const out = []; let l = ""; for (const w of String(s).split(/\s+/)) { const t = l ? l + " " + w : w; if (x.measureText(t).width > max && l) { out.push(l); l = w; } else l = t; } if (l) out.push(l); return out; },
    box(X, Y, w, h, r, c) { x.fillStyle = c; x.beginPath(); x.roundRect(X, Y, w, h, r); x.fill(); },
    logo(im, n, X, Y, d, ring) { x.save(); x.beginPath(); x.arc(X + d / 2, Y + d / 2, d / 2, 0, 7); x.fillStyle = "#3b1d91"; x.fill(); x.clip(); if (im) { const k = Math.max(d / im.width, d / im.height); x.drawImage(im, X + (d - im.width * k) / 2, Y + (d - im.height * k) / 2, im.width * k, im.height * k); } x.restore(); if (!im) K.text(initials(n), X + d / 2, Y + d * .64, d * .4, {al: "center"}); if (ring) { x.strokeStyle = ring; x.lineWidth = 6; x.beginPath(); x.arc(X + d / 2, Y + d / 2, d / 2, 0, 7); x.stroke(); } }};
  return K;
}
// draw(K, y0) paints the body and returns where it ended; it runs once to measure and once for real
async function shareImage(kick, draw) {
  await Promise.all(['400 40px "Archivo Black"', '400 40px Anton', '400 40px Yellowtail', '500 30px "DM Sans"', '700 30px "DM Sans"', '800 30px "DM Sans"'].map(f => document.fonts.load(f, "Jörmungandr 123 čćşğūņžšđ"))).catch(() => {});
  const top = 176, foot = 96, c = document.createElement("canvas"); c.width = SW; c.height = 60;
  const end = draw(kit(c.getContext("2d")), top), H = Math.max(1080, Math.ceil(end + foot + 24)); c.height = H;
  const x = c.getContext("2d"), K = kit(x), g = x.createLinearGradient(0, 0, 300, H); g.addColorStop(0, "#4a20b8"); g.addColorStop(.45, "#2a1068"); g.addColorStop(1, "#14082f"); x.fillStyle = g; x.fillRect(0, 0, SW, H);
  x.strokeStyle = "rgba(255,255,255,.05)"; x.lineWidth = 6; for (const r of [170, 420]) { x.beginPath(); x.arc(SW - 60, H - 40, r, 0, 7); x.stroke(); }
  x.textAlign = "left"; x.lineJoin = "round"; K.font(78, "Yellowtail", 400);
  for (const [w, s] of [[18, "#15101d"], [10, "#fff"]]) { x.strokeStyle = s; x.lineWidth = w; x.strokeText("Jörmungandr", SP, 108); }
  const wg = x.createLinearGradient(0, 50, 0, 125); wg.addColorStop(0, "#c9b3ff"); wg.addColorStop(.55, "#8b5cff"); wg.addColorStop(1, "#5b2bd6"); x.fillStyle = wg; x.fillText("Jörmungandr", SP, 108);
  K.text(kick[0], SW - SP, 78, 32, {al: "right", max: 500, wt: 800}); K.text(kick[1], SW - SP, 118, 28, {al: "right", c: "#d9ccff", max: 500, wt: 500});
  draw(K, top + Math.max(0, (H - foot - 24 - end) / 2));
  K.text("shnis.github.io/jrmn", SW / 2, H - 42, 28, {al: "center", c: "#d9ccff", wt: 500});
  return c;
}
const plainTxt = h => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent; };
const dayLong = day => new Date(day + "T12:00:00").toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"});
function sharePiece(sp, i, calc) {
  if (i.k === "faab") return [`$${i.amt} FAAB`, "", ""];
  if (i.k === "pick") { const from = i.orig ? "from " + team(sp, i.orig).name : ""; return i.pid ? [i.n, `${i.season} ${ord(i.round)}-round pick, #${i.no}`, i.gp ? f1(i.avg) : ""] : [`${i.season} ${ord(i.round)}-round pick`, from, ""]; }
  const c = calc && player(sp, i.pid).l[curSeason(sp)], a = calc ? (c?.gp ? c.avg : null) : i.gp ? i.avg : null;
  return [i.n, i.pos, a == null ? "" : f1(a)];
}
async function shareTrade(sp, t, calc) {
  const S = Object.entries(t.sides), im = Object.fromEntries(await Promise.all(S.map(async ([tm]) => [tm, await loadImg(team(sp, tm).logo)]))), V = calc ? null : shownVerdict(sp, t);
  const title = calc ? calc.title : t.partial ? "How the trade broke down" : V.verdict, grades = calc ? (calc.tiny ? {} : calc.v.grades) : V.grades, graded = Object.values(grades).some(g => g && g !== "–");
  let note = ""; if (!calc && V.tk) note = V.tk.t; else if (!calc && !t.partial) note = plainTxt(V.v.call);
  const c = await shareImage(calc ? [`${SPORT[sp].label} trade idea`, "Hypothetical"] : [`${SPORT[sp].label} trade`, dayLong(t.day)], (K, y) => {
    const W = SW - SP * 2; K.wrap(title, W, 58, "Archivo Black", 400).slice(0, 2).forEach(l => { K.text(l, SP, y + 52, 58, {ff: "Archivo Black", max: W}); y += 66; }); y += 22;
    for (const [tm, its] of S) {
      const rows = its.length ? its.map(i => sharePiece(sp, i, calc)) : [["Nothing", "", ""]], h = 148 + rows.length * 72 + 14;
      K.box(SP, y, W, h, 24, "rgba(12,5,35,.62)"); K.logo(im[tm], team(sp, tm).name, SP + 26, y + 24, 92);
      K.text(team(sp, tm).name, SP + 140, y + 66, 42, {max: W - 320, wt: 800}); K.text(calc ? "would get" : "received", SP + 140, y + 104, 28, {c: "#c9b3ff", wt: 500});
      if (graded) K.text(grades[tm], SP + W - 30, y + 104, 86, {ff: "Anton", al: "right", c: "#ffc94d"});
      rows.forEach(([n, s, a], k) => { const Y = y + 148 + k * 72; K.x.fillStyle = "rgba(255,255,255,.12)"; K.x.fillRect(SP + 28, Y, W - 56, 2);
        const vw = a ? K.text(a, SP + W - 30, Y + 50, 38, {ff: "Anton", al: "right"}) : 0, room = W - 56 - (a ? vw + 30 : 0); K.font(34, "DM Sans", 700); const nw = Math.min(K.x.measureText(n).width, s ? room * .66 : room); K.text(n, SP + 30, Y + 48, 34, {max: nw + 1}); if (s) K.text(s, SP + 30 + nw + 16, Y + 48, 26, {c: "#b9aee0", wt: 500, max: room - nw - 20, min: 20}); });
      y += h + 22;
    }
    if (S.some(([, its]) => its.some(i => sharePiece(sp, i, calc)[2]))) { K.text(calc ? `Numbers are points per game in ${curSeason(sp)}.` : t.partial ? "Numbers are points per game for the season." : "Numbers are points per game since the trade.", SP, y + 24, 25, {c: "#b9aee0", wt: 500}); y += 48; }
    if (note) { let ls = K.wrap(note, W, 31); if (ls.length > 6) { const ss = note.match(/[^.!?]+[.!?]+(?=\s|$)/g) || [note]; let z = ""; for (const q of ss) { if (K.wrap((z + q).trim(), W, 31).length > 6) break; z += q; } ls = K.wrap((z || ss[0]).trim(), W, 31).slice(0, 7); } y += 18; ls.forEach(l => { K.text(l, SP, y + 30, 31, {wt: 500, c: "#efe9ff"}); y += 44; }); }
    return y;
  });
  return {c, name: calc ? "jrmn-trade-idea" : "jrmn-trade", hash: calc ? location.hash.slice(1) : `${sp}-trades-${t.id}`, title: calc ? "JRMN trade idea" : "JRMN trade"};
}
async function sharePlayer(sp, pid) {
  await loadProf(sp); const p = DB["prof_" + sp][pid], t = curTeam(p), cs = curSeason(sp), g = L(sp).seasons.flatMap(s => (p.g?.[s] || []).map(z => ({s, fp: z[1], k: z[2]}))), cg = g.filter(z => z.s === cs), rk = p.rk?.[cs], mean = z => z.reduce((a, q) => a + q.fp, 0) / z.length, mine = g.filter(z => z.k != null), n = p.wl ? p.wl[0] + p.wl[1] + p.wl[2] : 0;
  const [lg, face] = await Promise.all([t ? loadImg(team(sp, t).logo) : null, faceImg(sp, pid, p.pic)]);
  const tiles = (sp === "mlb" ? [[p.tot.gp ? f1(p.tot.avg) : "–", "Per game"], [f1(p.tot.tot), "Points in 2026"]] : [[cg.length ? f1(mean(cg)) : "–", `Per game in ${cs}`], [mine.length ? f1(Math.max(...mine.map(z => z.fp))) : "–", "Best game"]]).concat([[rk ? `${rk[2]}${rk[1]}` : "–", "Position rank"], sp === "mlb" ? [p.tot.gp || "–", "Games"] : [n ? rec(...p.wl) : "–", `Record when ${sp === "nba" ? "locked" : "started"}`]]);
  const c = await shareImage([`${SPORT[sp].label} profile`, L(sp).name], (K, y) => {
    const W = SW - SP * 2, x = K.x, ph = 480;
    K.box(SP, y, W, ph, 28, "rgba(12,5,35,.5)"); x.save(); x.beginPath(); x.roundRect(SP, y, W, ph, 28); x.clip();
    if (lg) { const d = 440; x.globalAlpha = face ? .38 : 1; x.save(); x.beginPath(); x.arc(SW / 2, y + ph / 2, d / 2, 0, 7); x.clip(); x.drawImage(lg, SW / 2 - d / 2, y + 20, d, d); x.restore(); x.globalAlpha = 1; }
    if (face) { const k = Math.min((ph - 24) / face.height, (W - 40) / face.width); x.drawImage(face, SW / 2 - face.width * k / 2, y + ph - face.height * k, face.width * k, face.height * k); } else if (!lg) K.text(initials(p.n), SW / 2, y + 310, 180, {ff: "Anton", al: "center", c: "#8d68f5"});
    x.restore(); y += ph + 20;
    K.text(p.n, SW / 2, y + 66, 76, {ff: "Archivo Black", al: "center", max: W}); y += 96;
    K.text([p.pos, p.tm, p.age ? "Age " + p.age : ""].filter(Boolean).join(" · "), SW / 2, y + 26, 32, {al: "center", c: "#d9ccff", wt: 500, max: W}); K.text(t ? team(sp, t).name : "Free agent", SW / 2, y + 72, 38, {al: "center", wt: 800, max: W}); y += 104;
    const w = (W - 60) / 4; tiles.forEach(([v, l], i) => { const X = SP + i * (w + 20); K.box(X, y, w, 150, 18, "rgba(12,5,35,.62)"); K.text(v, X + w / 2, y + 80, 60, {ff: "Anton", al: "center", max: w - 20}); K.text(l, X + w / 2, y + 124, 24, {al: "center", c: "#c9b3ff", wt: 500, max: w - 12, min: 18}); }); y += 172;
    (p.ac || []).slice(0, 2).forEach(a => { K.box(SP, y, W, 66, 16, "rgba(255,201,77,.14)"); K.text(a[2] + (a[1] ? ` · ${a[1]}` : ""), SW / 2, y + 44, 30, {al: "center", c: "#ffdf94", max: W - 40}); y += 78; });
    return y;
  });
  return {c, name: "jrmn-" + plain(p.n).replace(/ /g, "-"), hash: `${sp}-player-${pid}`, title: p.n};
}
async function shareGame(sp, s, w, a) {
  const G = L(sp).grid[s], g = G[a][w], b = g.vs, recTo = t => { const r = {W: 0, L: 0, T: 0}; Object.entries(G[t]).forEach(([k, z]) => { if (+k <= +w) r[z.r]++; }); return rec(r.W, r.L, r.T); };
  const row = (g.p >= g.o ? [[a, g.p], [b, g.o]] : [[b, g.o], [a, g.p]]), ims = await Promise.all(row.map(([t]) => loadImg(team(sp, t).logo))), d = Math.abs(g.p - g.o), h = L(sp).h2h?.[`${row[0][0]}|${row[1][0]}`];
  const c = await shareImage([`${SPORT[sp].label} final`, `${s} · Week ${w}`], (K, y) => {
    const W = SW - SP * 2, mid = [SP + W / 4, SP + W * 3 / 4];
    row.forEach(([t, v], i) => { const win = d && !i; K.logo(ims[i], team(sp, t).name, mid[i] - 145, y + 10, 290, win ? "#ffc94d" : "#8d7cc4"); K.text(team(sp, t).name, mid[i], y + 374, 44, {al: "center", wt: 800, max: W / 2 - 24, min: 24}); K.text(team(sp, t).owner, mid[i], y + 418, 28, {al: "center", c: "#c9b3ff", wt: 500, max: W / 2 - 24}); K.text(f1(v), mid[i], y + 590, 150, {ff: "Anton", al: "center", c: win ? "#ffc94d" : "#fff", max: W / 2 - 24}); K.text(`${recTo(t)} after week ${w}`, mid[i], y + 646, 28, {al: "center", c: "#d9ccff", wt: 500}); });
    y += 690; K.box(SP, y, W, 92, 22, "rgba(12,5,35,.62)"); K.text(d ? `${team(sp, row[0][0]).name} by ${f1(d)}` : "It's a tie", SW / 2, y + 60, 40, {al: "center", max: W - 50}); y += 110;
    if (h) { K.text(h[0] === h[1] ? `All-time series tied ${rec(...h)}` : `${team(sp, h[0] > h[1] ? row[0][0] : row[1][0]).name} lead the all-time series ${rec(Math.max(h[0], h[1]), Math.min(h[0], h[1]), h[2])}`, SW / 2, y + 30, 28, {al: "center", c: "#d9ccff", wt: 500, max: W}); y += 50; }
    return y;
  });
  return {c, name: `jrmn-${sp}-week-${w}`, hash: `${sp}-results-${s}-${w}`, title: `Week ${w} final`};
}
async function openShare(make) {
  let d = $("#shared"); if (!d) { d = document.createElement("dialog"); d.id = "shared"; d.className = "sheet"; d.setAttribute("aria-labelledby", "shh"); document.body.appendChild(d); d.addEventListener("close", () => { unlockScroll(); if (d.open) return; if (d.url) URL.revokeObjectURL(d.url); d.url = null; d.run = 0; d.innerHTML = ""; }); d.addEventListener("click", e => { if (e.target === d || e.target.closest(".shx")) d.close(); }); }
  const run = d.run = Date.now() + Math.random(), top = '<div class="pk-top"><h2 id="shh">Share</h2><button type="button" class="shx">Close</button></div>';
  hideTip(); d.innerHTML = top + '<div class="sh-b"><p class="dim" role="status">Making the image…</p></div>'; document.documentElement.classList.add("noscroll"); d.showModal();
  try {
    const o = await make(), blob = await new Promise((ok, no) => o.c.toBlob(b => b ? ok(b) : no(Error("no image")), "image/png")); if (d.run !== run) return;
    const file = new File([blob], o.name + ".png", {type: "image/png"}), link = SITE_URL + "#" + o.hash, can = !!(navigator.canShare && navigator.canShare({files: [file]})); d.url = URL.createObjectURL(blob);
    d.innerHTML = top + `<div class="sh-b"><img src="${d.url}" width="${o.c.width}" height="${o.c.height}" alt="${esc(o.title)}, ready to share"><div class="sh-a">${can ? '<button type="button" class="go" id="shgo">Share image</button>' : ""}<a class="${can ? "" : "go"}" href="${d.url}" download="${esc(file.name)}">Save image</a><button type="button" id="shcp">Copy link</button></div><p class="small dim" id="shn" role="status">On a phone you can also press and hold the picture.</p></div>`;
    if (can) $("#shgo").onclick = () => navigator.share({files: [file]}).catch(e => { if (e.name !== "AbortError") $("#shn").textContent = "Sharing didn't open here. Press and hold the picture, or save it."; });
    $("#shcp").onclick = () => Promise.resolve().then(() => navigator.clipboard.writeText(link)).then(() => { $("#shn").textContent = "Link copied."; }, () => { $("#shn").textContent = link; });
  } catch (e) { console.error(e); if (d.run === run) d.innerHTML = top + '<div class="sh-b"><p>The image couldn\'t be made. Close this and try again.</p></div>'; }
}
document.addEventListener("click", e => {
  const el = e.target.closest("[data-share]"); if (!el) return; e.preventDefault(); e.stopPropagation();
  const [k, sp, a, b, c] = el.dataset.share.split("|");
  if (k === "trade") openShare(() => shareTrade(sp, L(sp).trades.find(t => t.id === a)));
  else if (k === "player") openShare(() => sharePlayer(sp, a));
  else if (k === "game") openShare(() => shareGame(sp, a, b, c));
  else if (k === "calc") { const [, , x, y] = location.hash.slice(1).split("-"), T = [x, y].map(z => z.split("_")[0]), P = [x, y].map(z => z.split("_").slice(1)); const r = calcRead(sp, T, P); openShare(() => shareTrade(sp, r.t, r)); }
});

// ===================== HOME PAGE NEWS POP-UP: the football title game =====================
// Shows once per visitor when the final is set, then once more with the winner until the `until` date (two weeks after the final). A season needs its own entry here to get one.
const SB_ART = {2026: {img: "img/superbowl-2026.webp", until: "2027-01-19"}};
function superBowlNews(force) {
  const sp = "nfl", D = L(sp), s = curSeason(sp), po = D.playoffs?.[s] || [], g = po.find(x => x.label === "Championship");
  if (!SB_ART[s] || !g || $("#sbnews")?.open || Date.now() > new Date(SB_ART[s].until + "T23:59:59")) return;
  const key = "jrmn-sb-" + s + (g.win ? "-won" : "");
  try { if (!force && localStorage.getItem(key)) return; } catch (e) {}
  const no = D.seasons.indexOf(s) + 1, row = t => D.tables[s].find(r => r.t === t), h = D.h2h?.[`${g.a}|${g.b}`];
  const path = t => po.filter(x => x.win === t && /quarter|semi/i.test(x.label)).map(x => { const o = x.a === t ? x.b : x.a, [p, q] = x.a === t ? [x.pa, x.pb] : [x.pb, x.pa]; return `<li><span>${esc(x.label)}</span><b>${f1(p)}–${f1(q)}</b><small>over ${tname(sp, o)}</small></li>`; }).join("");
  const side = t => { const r = row(t); return `<a class="sbn-t" href="#nfl-team-${esc(t)}">${logo(sp, t, "sbn-l")}<b>${tname(sp, t)}</b><small>${esc(team(sp, t).owner)}</small><span class="num">${rec(r.w, r.l, r.tie)}</span><small>Finished ${ord(r.rank)}</small></a>`; };
  const road = t => { const bye = !po.some(x => /quarter/i.test(x.label) && (x.a === t || x.b === t)); return `<ul>${bye ? "<li><span>Quarterfinal</span><b>Bye</b></li>" : ""}${path(t)}</ul>`; };
  const titles = [g.a, g.b].filter(t => D.alltime.find(a => a.t === t)?.titles).length;
  let body = "";
  if (g.win) {
    const c = g.win, l = c === g.a ? g.b : g.a, [p, q] = c === g.a ? [g.pa, g.pb] : [g.pb, g.pa], m = D.champs?.[s]?.mvp, r = row(c), n = D.alltime.find(a => a.t === c)?.titles || 1;
    body = `<div class="sbn-b"><p class="sbn-k">JRMN news · final</p><h2 id="sbnh">Super Bowl ${no} champion</h2>
     <a class="sbn-t sbn-w" href="#nfl-team-${esc(c)}">${logo(sp, c, "sbn-l")}<b>${tname(sp, c)}</b><small>${esc(team(sp, c).owner)}</small></a>
     <div class="sbn-fin"><span class="num">${f1(p)}–${f1(q)}</span><span class="sbn-lo">over ${logo(sp, l)} ${tname(sp, l)}</span></div>
     <dl class="sbn-f"><div><dt>Regular season</dt><dd>${rec(r.w, r.l, r.tie)}</dd></div><div><dt>Football titles</dt><dd>${n === 1 ? "First" : n}</dd></div>${m ? `<div><dt>Finals MVP</dt><dd>${esc(m.n)}<small>${f1(m.fp)} points</small></dd></div>` : ""}</dl>
     <a class="sbn-go" href="#nfl-banners">See the banner</a></div>`;
  }
  const seen = () => { try { localStorage.setItem(key, "1"); } catch (e) {} };   // saved on the tap itself: the close event can lose a race with a reload
  const d = document.createElement("dialog"); d.id = "sbnews"; d.setAttribute("aria-labelledby", "sbnh");
  d.innerHTML = `<div class="sbn-xw"><button type="button" class="sbn-x" aria-label="Close">✕</button></div><img class="sbn-art" src="${SB_ART[s].img}" width="1360" height="765" alt="JRMN Super Bowl ${no}">
   ${body || `<div class="sbn-b"><p class="sbn-k">JRMN news · week ${g.w}</p><h2 id="sbnh">Super Bowl ${no} is set</h2>
   <div class="sbn-vs">${side(g.a)}<i>VS</i>${side(g.b)}</div>
   <div class="sbn-road"><h3>How they got here</h3><div>${road(g.a)}${road(g.b)}</div></div>
   <p class="sbn-n">${titles ? "" : "Neither team has won a title, so there will be a first-time champion."}${h && h[0] + h[1] + (h[2] || 0) ? ` All time, ${h[0] === h[1] ? `they're tied ${h[0]}–${h[1]}` : `${tname(sp, h[0] > h[1] ? g.a : g.b)} lead ${Math.max(h[0], h[1])}–${Math.min(h[0], h[1])}`}.` : titles ? "" : " They have never played each other."}</p>
   <a class="sbn-go" href="#nfl">See the bracket</a></div>`}`;
  document.body.appendChild(d);
  d.addEventListener("click", e => { if (e.target === d || e.target.closest("a,.sbn-x")) { seen(); d.close(); } });
  d.addEventListener("close", () => { seen(); document.documentElement.classList.remove("noscroll"); d.remove(); });
  addEventListener("hashchange", () => d.open && d.close(), {once: true});
  document.documentElement.classList.add("noscroll"); d.showModal(); d.tabIndex = -1; d.focus({preventScroll: true});
}

// ===================== SEASON RECAP =====================
const finished = sp => L(sp).seasons.filter(s => L(sp).champs[s]?.champ);
// roughly when each league's season ends, in years after its label; the home page features the newest one until about when that league starts again
const SEASON_END = {mlb: .75, nfl: 1.03, nba: 1.25};
function recapSpot() {
  const d = new Date(), now = d.getFullYear() + d.getMonth() / 12;
  const c = SPORTS.filter(sp => finished(sp).includes(curSeason(sp))).map(sp => ({sp, s: curSeason(sp), end: +curSeason(sp) + SEASON_END[sp]})).filter(x => now < x.end + .55).sort((a, b) => b.end - a.end)[0];
  if (!c) return "";
  const t = L(c.sp).champs[c.s].champ;
  return `<section class="band rspot-w"><div class="wrap"><a class="rspot" href="#${c.sp}-recap-${c.s}"><span class="hc-tro" aria-hidden="true">${realTrophy(c.sp, 74)}</span>${logo(c.sp, t, "lg")}<span><small>${SPORT[c.sp].label} ${esc(c.s)} is in the books</small><b>${tname(c.sp, t)} won it all</b><em>See the season recap ›</em></span></a></div></section>`;
}
function seasonGames(sp, s) {                                   // every regular-season game once, winner first
  const out = [];
  for (const [t, g] of Object.entries(L(sp).grid[s])) for (const [w, x] of Object.entries(g)) if (x.p > x.o || (x.p === x.o && t < x.vs)) out.push({s, w: +w, t, o: x.vs, p: x.p, q: x.o});
  return out;
}
function lgRecap(sp, head, yr) {
  const D = L(sp), F = finished(sp), cs = curSeason(sp);
  if (!F.length) return head("Season Recap", `The first recap lands here when the ${esc(cs)} season ends.`);
  const s = F.includes(yr) ? yr : F[F.length - 1], T = D.tables[s], c = D.champs[s], po = D.playoffs[s] || [], G = seasonGames(sp, s);
  const row = t => T.find(r => r.t === t), fin = po.find(g => g.label === "Championship"), fs = fin && fin.pa != null ? (fin.a === c.champ ? [fin.pa, fin.pb] : [fin.pb, fin.pa]) : null;
  after(() => document.querySelectorAll("#rcy button").forEach(b => b.onclick = () => { const h = `${sp}-recap-${b.dataset.v}`, n = NAVSTACK[NAVSTACK.length - 1]; if (n) n.h = h; history.replaceState({jrmn: 1}, "", "#" + h); route.keep = true; route(); }));
  const by = (a, f) => [...a].sort((x, y) => f(y) - f(x))[0], wk = g => (streamEra(sp, s, g.w) ? `Week ${g.w}*` : `Week ${g.w}`);
  const teamWk = Object.entries(D.grid[s]).flatMap(([t, g]) => Object.entries(g).map(([w, x]) => ({t, w: +w, ...x})));
  const hi = by(teamWk, x => x.p), half = teamWk.reduce((a, x) => a + x.p, 0) / teamWk.length / 2,   // under half the average is an unset lineup, not a story
    lo = by(teamWk.filter(x => x.p >= half), x => -x.p), blow = by(G.filter(g => g.q >= half), g => g.p - g.q), nail = by(G.filter(g => g.p > g.q), g => q_(g)), rob = by(teamWk.filter(x => x.r === "L"), x => x.p), luck = by(T, r => r.luck), un = by(T, r => -r.luck), pts = by(T, r => r.pf), last = T[T.length - 1];
  function q_(g) { return -(g.p - g.q); }
  const tl = (lab, big, t, sub) => recTile(sp, {lab, big, t, sub});
  const tiles = [tl("Best record", rec(T[0].w, T[0].l, T[0].tie), T[0].t, `${f1(T[0].pf)} points`), tl("Most points", f0(pts.pf), pts.t, `${f1(pts.avg)} a week`), tl("Highest week", f1(hi.p), hi.t, `${wk(hi)}, against ${tname(sp, hi.vs)}`), tl("Lowest week", f1(lo.p), lo.t, `${wk(lo)}, against ${tname(sp, lo.vs)}`),
    tl("Biggest blowout", `+${f1(blow.p - blow.q)}`, blow.t, `${f1(blow.p)} to ${f1(blow.q)} over ${tname(sp, blow.o)}, ${wk(blow).replace("W", "w")}`), tl("Closest finish", `+${(Math.round((nail.p - nail.q) * 100) / 100).toLocaleString()}`, nail.t, `${nail.p} to ${nail.q} over ${tname(sp, nail.o)}, ${wk(nail).replace("W", "w")}`),
    tl("Worst beat", f1(rob.p), rob.t, `Scored that and still lost to ${tname(sp, rob.vs)}, ${wk(rob).replace("W", "w")}`), luck.luck > .5 ? tl("Luckiest team", `+${f1(luck.luck)}`, luck.t, "wins above what their scores earned") : "", un.luck < -.5 ? tl("Unluckiest team", `−${f1(-un.luck)}`, un.t, "wins below what their scores earned") : "", tl("Last place", rec(last.w, last.l, last.tie), last.t, `${f1(last.pf)} points`)];
  // trade of the year: the lopsided one, by the same overview shown in the trade vault
  const deals = D.trades.filter(t => t.s === s && !t.reversed && !t.partial && Object.keys(t.sides).length === 2).map(t => ({t, v: tradeVerdict(sp, t)})).filter(x => x.v.tone === "win" && x.v.sides.length === 2).sort((a, b) => (b.v.sides[0].value - b.v.sides[1].value) - (a.v.sides[0].value - a.v.sides[1].value));
  const ming = s === cs ? D.min_games : sp === "nba" ? 20 : 5, inS = p => p.l?.[s];
  const stars = Object.entries(D.players).filter(([, p]) => inS(p)?.gp >= ming).sort((a, b) => sp === "mlb" ? inS(b[1]).tot - inS(a[1]).tot : inS(b[1]).avg - inS(a[1]).avg).slice(0, 5);
  const big = by(Object.entries(D.players).filter(([, p]) => inS(p)?.best != null), ([, p]) => inS(p).best);
  // steal of the draft: the pick whose production most outran where he went
  const dp = (D.drafts[s]?.picks || []).filter(p => p.l?.[s]?.gp >= ming), key = p => sp === "mlb" ? p.l[s].tot : p.l[s].avg, so = [...dp].sort((a, b) => key(b) - key(a)), n = (D.drafts[s]?.picks || []).length;
  const steal = so.length > 9 ? by(so.slice(0, Math.max(3, Math.ceil(so.length / 6))), p => p.no / n - so.indexOf(p) / so.length) : null;
  const third = c.third;
  const title = `${esc(s)}: the year of ${tname(sp, c.champ)}`;
  const sub = `${fs ? `They beat ${tname(sp, c.runner)} ${f1(fs[0])} to ${f1(fs[1])} in the final` : "They won the title"} after going ${rec(row(c.champ).w, row(c.champ).l, row(c.champ).tie)} and finishing ${ord(row(c.champ).rank)} in the regular season.${c.mvp ? ` ${esc(c.mvp.n)} was Finals MVP with ${f1(c.mvp.fp)}.` : ""}`;
  return head(title, sub) + `
  <section class="band"><div class="wrap"><div class="sec-h"><h2>Season Recap</h2><div class="seg" id="rcy" role="group" aria-label="Season">${F.map(y => `<button data-v="${esc(y)}" aria-pressed="${y === s}">${esc(y)}</button>`).join("")}</div>${F.includes(cs) ? "" : `<p>The ${esc(cs)} recap opens when a champion is crowned.</p>`}</div>
   <div class="rpod">${[[c.champ, "Champion"], [c.runner, "Runner-up"], [third, "Third"]].filter(x => x[0]).map(([t, l], i) => `<a class="pod p${i}" href="#${sp}-team-${esc(t)}">${i ? "" : `<span class="hc-tro" aria-hidden="true">${realTrophy(sp, 84)}</span>`}${logo(sp, t, "lg")}<span><small>${l}</small><b>${tname(sp, t)}</b><small>${esc(team(sp, t).owner)} · ${rec(row(t).w, row(t).l, row(t).tie)}</small></span></a>`).join("")}</div></div></section>
  <section class="band alt"><div class="wrap"><div class="sec-h"><h2>The season in numbers</h2><p>Regular season only.</p></div><div class="rc-tiles">${tiles.join("")}</div></div></section>
  ${deals.length || steal || big ? `<section class="band"><div class="wrap"><div class="grid2">
   ${deals.length ? `<div><div class="sec-h"><h2>Trade of the year</h2><p>The most lopsided deal of ${esc(s)}, judged with everything that has happened since.</p></div>${tradeCard(sp, deals[0].t)}</div>` : ""}
   <div><div class="sec-h"><h2>${sp === "mlb" ? "Most points" : "Best players"}</h2><p>${sp === "mlb" ? "Season totals." : `Points per game, ${ming} games or more.`}</p></div><ul class="list">${stars.map(([pid, p], i) => `<li><span class="k">${i + 1}</span><span><b>${plink(sp, pid, p.n)}</b><small>${esc(p.pos)} · ${inS(p).gp} games</small></span><span class="v">${sp === "mlb" ? f0(inS(p).tot) : f1(inS(p).avg)}</span></li>`).join("")}</ul>
    ${steal ? `<div class="rc-call"><small>Steal of the draft</small><b>${plink(sp, steal.pid, steal.n)}</b><span>Pick ${steal.no}, by ${tname(sp, steal.t)}. ${sp === "mlb" ? `${f0(key(steal))} points` : `${f1(key(steal))} a game`}, ${ord(so.indexOf(steal) + 1)} best of everyone drafted.</span></div>` : ""}
    ${big ? `<div class="rc-call"><small>Game of the year</small><b>${plink(sp, big[0], big[1].n)}</b><span>${f1(inS(big[1]).best)} points, the best single game of ${esc(s)}.</span></div>` : ""}</div>
  </div></div></section>` : ""}
  ${po.length ? `<section class="band alt"><div class="wrap"><div class="sec-h"><h2>How the playoffs went</h2></div>${bracket(sp, po)}</div></section>` : ""}
  <section class="band"><div class="wrap"><div class="sec-h"><h2>Regular season standings</h2></div>${miniTable(sp, T)}</div></section>`;
}

// ===================== stay current =====================
// browsers can hold on to an old copy (GitHub allows 10 minutes; an open tab or home-screen app keeps it for days):
// on opening and on coming back to the page, reload once if a newer version is out
{
  const stamp = t => (t.match(/app\.js\?v=([\w-]+)/) || [])[1], mine = stamp([...document.scripts].map(x => x.src).join(" "));
  let last = 0;
  const check = async () => {
    if (!mine || document.hidden || Date.now() - last < 60000 || !/github\.io$|^localhost$/.test(location.hostname)) return;
    last = Date.now();
    try {
      const now = stamp(await (await fetch(location.pathname, {cache: "reload"})).text());   // also replaces the browser's saved copy
      if (now && now !== mine && sessionStorage.getItem("jrmn-v") !== now) { sessionStorage.setItem("jrmn-v", now); location.reload(); }
    } catch (e) { /* offline: keep what's here */ }
  };
  check();
  document.addEventListener("visibilitychange", check);
  addEventListener("pageshow", e => { if (e.persisted) { last = 0; check(); } });
}

// ===================== DYNASTY RANKINGS =====================
// Same player values as the trade calculator (`worth`). `past` (compute.py) is each player's line 30 days ago, so movement comes only from games played since.
function worthThen(sp, pid) {
  const k = sp + "then" + pid; if (k in WORTH) return WORTH[k];
  const p = player(sp, pid), o = p.past, s = curSeason(sp), now = worthRaw(sp, pid); worthMax(sp);
  if (!o) return WORTH[k] = now;
  const keep = {l: p.l, rf: p.rf, hl: p.hl};
  p.l = {...p.l, [s]: {...p.l[s], gp: o[0], avg: o[1]}}; p.rf = o[2] ?? undefined; p.hl = o[3] ?? undefined;
  const i = calcPiece(sp, pid);
  WORTH[k] = todayValue(sp, {id: "was_" + pid, ms: Date.now(), sides: {x: [{...i, now: "x"}]}}, "x").v;
  Object.assign(p, keep);
  return WORTH[k];
}
const RANKS = {};
function rankList(sp) {                                        // every rostered player, best value first, with how far he moved
  if (RANKS[sp]) return RANKS[sp];
  const all = Object.values(L(sp).rosters).flat().filter(k => L(sp).players[k]), mx = worthMax(sp);
  const was = Object.fromEntries([...all].sort((a, b) => worthThen(sp, b) - worthThen(sp, a)).map((k, i) => [k, i + 1]));
  return RANKS[sp] = all.sort((a, b) => worthRaw(sp, b) - worthRaw(sp, a)).map((k, i) => ({k, r: i + 1, was: was[k], v: worthRaw(sp, k) / mx * 100, d: (worthRaw(sp, k) - worthThen(sp, k)) / mx * 100}));
}
const SLOTS = {nba: ["C", "PG", "SG", "SF", "PF", "*"], nfl: ["QB", "TE", "RB", "RB", "WR", "WR", "RB/WR/TE", "RB/WR/TE"]};
function teamValues(sp) {                                      // win now: the best healthy lineup; long term: the five-year value of the top 12 players, plus every pick
  const key = sp + "teams"; if (RANKS[key]) return RANKS[key];
  const rows = Object.keys(L(sp).rosters).map(t => {
    const ros = L(sp).rosters[t].filter(k => L(sp).players[k]).map(k => { const p = player(sp, k), i = calcPiece(sp, k), x = assetValue(sp, i), lv = formLevel(sp, p); return {k, p, lv: lv * (1 - (injOutlook(sp, k)?.miss || 0)), dv: dynastyValue(sp, {i, ...x, avg: lv, value: Math.max(0, lv - x.repl) + lv * .08, inj: true}).dv}; });
    const left = [...ros].sort((a, b) => b.lv - a.lv), used = [];
    for (const s of SLOTS[sp]) { const j = left.findIndex(x => s === "*" || posOf(x.p).some(q => s.split("/").includes(q))); if (j >= 0) used.push(left.splice(j, 1)[0]); }
    const pk = calcPicks(sp, t).map(k => calcPiece(sp, k));
    const pv = pk.reduce((a, i) => a + pickVal(sp, i) * 1.8 / FUT, 0);
    return {t, now: used.reduce((a, x) => a + x.lv, 0), fut: ros.map(x => x.dv).sort((a, b) => b - a).slice(0, 12).reduce((a, b) => a + b, 0) + pv, firsts: pk.filter(i => i.round === 1).length, age: (a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length))(used.filter(x => x.p.age != null).map(x => +x.p.age)), best: ros.sort((a, b) => worthRaw(sp, b.k) - worthRaw(sp, a.k))[0]?.k};
  });
  for (const f of ["now", "fut"]) { const m = Math.max(...rows.map(r => r[f])); rows.forEach(r => r[f + "I"] = r[f] / m * 100); [...rows].sort((a, b) => b[f] - a[f]).forEach((r, i) => r[f + "R"] = i + 1); }
  rows.forEach(r => r.all = (r.nowI + r.futI) / 2);
  rows.sort((a, b) => b.all - a.all).forEach((r, i) => r.r = i + 1);
  const md = f => { const a = rows.map(r => r[f]).sort((x, y) => x - y), n = a.length; return (a[(n - 1) >> 1] + a[n >> 1]) / 2; };
  rows.md = [md("nowI"), md("futI")];
  rows.forEach(r => r.kind = r.nowI >= rows.md[0] ? (r.futI >= rows.md[1] ? "Set up now and later" : "All in on now") : r.futI >= rows.md[1] ? "Building for later" : "Work to do");
  return RANKS[key] = rows;
}
const face = (sp, pid, cls = "rface") => { const p = (DB["prof_" + sp] || {})[pid]; return p && p.pic ? `<img class="${cls}" src="img/players/${sp}-${esc(pid)}.webp?v=${esc(p.pic)}" alt="" loading="lazy" onerror="cmpPhoto(this, '${sp}-${esc(pid)}', ${+pid % 48})">` : ""; };
function wantFaces(sp) { if (!DB["prof_" + sp]) after(() => { const h = location.hash; loadProf(sp).then(j => { DB["prof_" + sp] = j; if (location.hash === h) { route.keep = true; route(); } }).catch(() => {}); }); }
function teamMap(sp, rows) {                                   // win now across, long term up; the dashed lines are the league's middle
  const W = 640, H = 440, l = 46, r = 18, tp = 20, b = 44, lo = f => Math.floor((Math.min(...rows.map(x => x[f])) - 3) / 5) * 5, x0 = lo("nowI"), y0 = lo("futI");
  const X = v => l + (v - x0) / (102 - x0) * (W - l - r), Y = v => H - b - (v - y0) / (111 - y0) * (H - tp - b), [mx, my] = rows.md;
  const P = rows.map(q => ({q, x: X(q.nowI), y: Y(q.futI)}));
  for (let n = 0; n < 60; n++) for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const dx = P[j].x - P[i].x, dy = P[j].y - P[i].y, d = Math.hypot(dx, dy) || .1, m = 43 - d; if (m > 0) { const ux = dx / d * m / 2, uy = dy / d * m / 2; P[i].x -= ux; P[i].y -= uy; P[j].x += ux; P[j].y += uy; } }
  P.forEach(p => { p.x = Math.max(l + 20, Math.min(W - r - 18, p.x)); p.y = Math.max(tp + 18, Math.min(H - b - 20, p.y)); });
  const c = (x, y, t, a) => `<text x="${x}" y="${y}" text-anchor="${a}" class="tm-q">${t}</text>`, mine = myTeam(sp);
  return `<svg class="tmap" viewBox="0 0 ${W} ${H}" role="group" aria-label="Every team by win-now strength and long-term value">
   <rect x="${X(mx)}" y="${tp}" width="${W - r - X(mx)}" height="${Y(my) - tp}" class="tm-best"/>
   <path d="M${l} ${tp}V${H - b}H${W - r}" class="tm-ax"/><path d="M${X(mx)} ${tp}V${H - b}M${l} ${Y(my)}H${W - r}" class="tm-md"/>
   ${c(W - r - 8, tp + 16, "Set up now and later", "end")}${c(l + 8, tp + 16, "Building for later", "start")}${c(W - r - 8, H - b - 9, "All in on now", "end")}${c(l + 8, H - b - 9, "Work to do", "start")}
   <text x="${(l + W - r) / 2}" y="${H - 12}" text-anchor="middle" class="tm-l">Stronger right now →</text><text transform="translate(18 ${(tp + H - b) / 2}) rotate(-90)" text-anchor="middle" class="tm-l">More long-term value →</text>
   ${P.map(({q, x, y}) => `<a href="#${sp}-team-${esc(q.t)}" aria-label="${esc(team(sp, q.t).name)}: ${ord(q.nowR)} now, ${ord(q.futR)} long term" data-tip="<b>${tname(sp, q.t)}</b>${ord(q.nowR)} right now · ${ord(q.futR)} long term<br>${esc(q.kind)}"><circle cx="${x}" cy="${y}" r="${q.t === mine ? 22 : 19}" class="tm-c ${q.t === mine ? "me" : ""}"/><foreignObject x="${x - 17}" y="${y - 17}" width="34" height="34">${logo(sp, q.t, "tml")}</foreignObject></a>`).join("")}</svg>`;
}
function lgRank(sp, head) {
  const D = L(sp), list = rankList(sp), T = teamValues(sp), s = curSeason(sp), mode = STATE[sp + "rm"] || "players", fp = STATE[sp + "rp"] || "all", ft = STATE[sp + "rt"] || "all", fa = STATE[sp + "ra"] || "all", n = STATE[sp + "rn"] || 50;
  wantFaces(sp);
  const poss = [...new Set(list.flatMap(x => posOf(player(sp, x.k))))].sort();
  const show = list.filter(x => { const p = player(sp, x.k); return (fp === "all" || posOf(p).includes(fp)) && (ft === "all" || p.team === ft) && (fa === "all" || (p.age != null && +p.age <= 23)); });
  const picks = Object.keys(D.teams).flatMap(t => calcPicks(sp, t).map(k => ({k, t, i: calcPiece(sp, k), v: worthRaw(sp, k) / worthMax(sp) * 100}))).filter(x => ft === "all" || x.t === ft).sort((a, b) => b.v - a.v || a.i.season - b.i.season);
  after(() => {
    document.querySelectorAll("#rkmode button").forEach(b => b.onclick = () => { STATE[sp + "rm"] = b.dataset.v; STATE[sp + "rn"] = 50; route.keep = true; route(); });
    for (const [id, k] of [["rkp", "rp"], ["rkt", "rt"], ["rka", "ra"]]) { const e = $("#" + id); if (e) e.onchange = () => { STATE[sp + k] = e.value; STATE[sp + "rn"] = 50; route.keep = true; route(); }; }
    const m = $("#rkmore"); if (m) m.onclick = () => { STATE[sp + "rn"] = n + 50; route.keep = true; route(); };
  });
  const mv = x => { const d = x.was - x.r; return d ? `<span class="mv ${d > 0 ? "up" : "dn"}" aria-label="${d > 0 ? "up" : "down"} ${Math.abs(d)}">${d > 0 ? "▲" : "▼"}${Math.abs(d)}</span>` : `<span class="mv" aria-label="no change">–</span>`; };
  const line = k => { const p = player(sp, k), c = p.l[s]; return [posOf(p).join("/"), p.age != null ? "age " + Math.floor(p.age) : "", c?.gp ? f1(c.avg) + " a game" : "no games yet"].filter(Boolean).join(" · "); };
  const pool = list.filter(x => x.r <= 150 || x.was <= 150), up = [...pool].sort((a, b) => b.d - a.d).slice(0, 5), dn = [...pool].sort((a, b) => a.d - b.d).slice(0, 5);
  const mover = x => `<li>${face(sp, x.k) || logo(sp, player(sp, x.k).team, "md")}<a href="#${sp}-player-${esc(x.k)}"><b>${esc(player(sp, x.k).n)}</b><small>${ord(x.was)} to ${ord(x.r)} · ${tname(sp, player(sp, x.k).team)}</small></a><span class="num ${x.d > 0 ? "up" : "dn"}">${x.d > 0 ? "+" : "−"}${Math.abs(Math.round(x.d))}</span></li>`;
  const bar = (lab, v, cls, rk) => `<div class="tvb" data-tip="<b>${lab}</b>${ord(rk)} of ${T.length}"><small>${lab}</small><span><i class="${cls}" style="width:${v}%"></i></span><b>${ord(rk)}</b></div>`;
  return head("Dynasty rankings", "Every player and pick by trade value, using the same numbers as the trade calculator. 100 is the most valuable player in the league.") + `
  <section class="band"><div class="wrap"><div class="ctop">${tradeTabs(sp, "rank")}</div>
   <div class="rpods">${list.slice(0, 3).map((x, i) => { const p = player(sp, x.k); return `<a class="rpodc p${i}" href="#${sp}-player-${esc(x.k)}"><span class="rp-n num">${i + 1}</span>${team(sp, p.team).logo ? `<img class="rp-l" src="${esc(team(sp, p.team).logo)}" alt="">` : ""}${face(sp, x.k, "rp-f")}<span class="rp-t"><b>${esc(p.n)}</b><small>${esc(line(x.k))}</small><small>${tname(sp, p.team)}</small></span><span class="num rp-v">${Math.round(x.v)}</span></a>`; }).join("")}</div>
  </div></section>
  <section class="band alt"><div class="wrap grid2">
   <div><div class="sec-h"><h2>Rising</h2><p>Biggest gains in value from games in the last 30 days.</p></div><ul class="movers">${up.filter(x => x.d > .4).map(mover).join("")}</ul></div>
   <div><div class="sec-h"><h2>Falling</h2><p>Biggest drops over the same stretch.</p></div><ul class="movers">${dn.filter(x => x.d < -.4).map(mover).join("")}</ul></div>
  </div></section>
  <section class="band"><div class="wrap">
   <div class="sec-h"><h2>Where every team stands</h2><p>How strong each team's best healthy lineup is today, against the value it holds for the next five years, picks included.</p></div>
   <div class="tvs"><div>${teamMap(sp, T)}</div>
   <ol class="tvl">${T.map(q => `<li ${q.t === myTeam(sp) ? 'class="mine"' : ""}><span class="num tv-r">${q.r}</span>${logo(sp, q.t, "md")}<div><a class="tv-n" href="#${sp}-team-${esc(q.t)}"><b>${tname(sp, q.t)}</b></a><small>${esc(q.kind)} · ${q.firsts} first${q.firsts === 1 ? "" : "s"}</small>${bar("Now", q.nowI, "n", q.nowR)}${bar("Long term", q.futI, "f", q.futR)}</div></li>`).join("")}</ol></div>
  </div></section>
  <section class="band alt"><div class="wrap">
   <div class="sec-h"><h2>${mode === "picks" ? "Draft picks" : "Player rankings"}</h2><div class="controls"><div class="seg" id="rkmode" role="group" aria-label="Show"><button data-v="players" aria-pressed="${mode !== "picks"}">Players</button><button data-v="picks" aria-pressed="${mode === "picks"}">Picks</button></div>
    ${mode === "picks" ? "" : `<select id="rkp" aria-label="Position"><option value="all">All positions</option>${poss.map(p => `<option ${p === fp ? "selected" : ""}>${esc(p)}</option>`).join("")}</select><select id="rka" aria-label="Age"><option value="all">All ages</option><option value="23" ${fa === "23" ? "selected" : ""}>23 and under</option></select>`}
    <select id="rkt" aria-label="Team"><option value="all">All teams</option>${Object.keys(D.teams).map(t => `<option value="${esc(t)}" ${t === ft ? "selected" : ""}>${tname(sp, t)}</option>`).join("")}</select></div>
    <p>${mode === "picks" ? "Next year's firsts depend on where the original team stands today." : "The arrow is how many spots he moved in the last 30 days."}</p></div>
   <ol class="rkl">${mode === "picks" ? picks.slice(0, n).map((x, i) => `<li><span class="num rk-n">${i + 1}</span><span></span>${logo(sp, x.t, "md")}<span class="rk-p"><b>${esc(`${x.i.season} ${ord(x.i.round)}-round pick`)}</b><small>${x.i.orig === x.t ? "Own pick" : "From " + tname(sp, x.i.orig)} · held by ${tname(sp, x.t)}</small></span><span class="rk-b"><i style="width:${x.v}%"></i></span><span class="num rk-v">${Math.round(x.v)}</span></li>`).join("")
     : show.slice(0, n).map(x => { const p = player(sp, x.k); return `<li ${p.team === myTeam(sp) ? 'class="mine"' : ""}><span class="num rk-n">${x.r}</span>${mv(x)}${face(sp, x.k) || logo(sp, p.team, "md")}<span class="rk-p"><a href="#${sp}-player-${esc(x.k)}"><b>${esc(p.n)}</b></a>${p.inj ? ` <span class="tag inj">${esc(p.inj)}</span>` : ""}<small>${esc(line(x.k))} · ${tname(sp, p.team)}</small></span><span class="rk-b"><i style="width:${x.v}%"></i></span><span class="num rk-v">${Math.round(x.v)}</span></li>`; }).join("") || '<li class="dim">Nobody matches.</li>'}</ol>
   ${(mode === "picks" ? picks : show).length > n ? `<button type="button" class="cc-add" id="rkmore">Show more</button>` : ""}
   <details class="how"><summary>How are these worked out?</summary><p>Each value mixes this season, recent games and last season, then looks at help right now and the next five years on an age curve, with serious injuries counted. It's the same formula as the trade overviews and the calculator. Movement compares today with each player's numbers 30 days ago, so it comes from his games, not from a new injury. A team's "now" is its best lineup with players who are expected to miss time counted for less. "Long term" is the five-year value of its top 12 players plus its picks.</p></details>
  </div></section>`;
}

// ===================== TRADE FINDER =====================
// Offers for one player that grade out fair for both teams. Address: #nba-find-<my team>-<get|move>_<player>_x<left out>...
function findOffers(sp, buyer, seller, pid, skip = [], want = 5) {   // what `buyer` could send `seller` for pid
  const base = worthRaw(sp, pid), W = k => worthRaw(sp, k), D = L(sp), dep = ks => ks.map(W).sort((a, b) => b - a).reduce((a, v, i) => a + v * (DEPTH[i] ?? .05), 0);
  const ros = (D.rosters[buyer] || []).filter(k => D.players[k] && !/^(K|DEF)$/.test(player(sp, k).pos) && !skip.includes(k) && W(k) > base * .1).sort((a, b) => W(b) - W(a)).slice(0, 18);
  const seen = {}, pk = calcPicks(sp, buyer).filter(k => !skip.includes(k) && W(k) > base * .03).filter(k => { const i = calcPiece(sp, k), q = [i.season, i.round, Math.round(W(k) * 20)].join(); seen[q] = (seen[q] || 0) + 1; return seen[q] < 3; }).sort((a, b) => W(b) - W(a)).slice(0, 9);
  const pool = [...ros, ...pk], isP = k => k[0] === "k", C = [], add = (send, back) => { const a = dep(send), b = dep([pid, ...back]), g = (a - b) / Math.max(a, b); if (Math.abs(g) < .28) C.push({send, back, g: Math.abs(g)}); };
  const ok = s => Math.max(...s.map(W)) >= base * .34 || s.every(isP);
  for (let i = 0; i < pool.length; i++) {
    if (ok([pool[i]])) add([pool[i]], []);
    for (let j = i + 1; j < pool.length; j++) { if (ok([pool[i], pool[j]])) add([pool[i], pool[j]], []); for (let m = j + 1; m < pool.length; m++) if (ok([pool[i], pool[j], pool[m]])) add([pool[i], pool[j], pool[m]], []); }
  }
  // a better player going out can bring a little something back
  const extra = [...calcPicks(sp, seller).filter(k => W(k) > base * .04), ...(D.rosters[seller] || []).filter(k => k !== pid && D.players[k] && !/^(K|DEF)$/.test(player(sp, k).pos) && W(k) > base * .12 && W(k) < base * .7)].sort((a, b) => W(b) - W(a)).slice(0, 14);
  for (const k of ros.filter(k => W(k) > base * 1.05 && W(k) < base * 2)) for (const e of extra) add([k], [e]);
  const shape = c => [c.send.filter(k => !isP(k)).length, c.send.filter(isP).length, c.back.length].join("-");
  const by = {}; C.sort((a, b) => a.g - b.g).forEach(c => (by[shape(c)] = by[shape(c)] || []).push(c));
  const st = teamStatus(sp, seller, calcTrade(sp, [buyer, seller], [[], []])).k, out = [];
  for (const sh in by) {
    const g = [], lead = {}; for (const c of by[sh]) { const l = [...c.send].sort((a, b) => W(b) - W(a))[0]; if ((lead[l] = (lead[l] || 0) + 1) <= 2) g.push(c); if (g.length >= 9) break; }
    for (const c of g) {
      const r = calcRead(sp, [buyer, seller], [c.send, [pid, ...c.back]]); if (r.win >= 0 || r.tiny) continue;
      const young = c.send.filter(k => !isP(k) && +player(sp, k).age <= 23).length, p = c.send.filter(isP).length, now = r.now[1] - r.now[0];
      let fit = -r.m * 2 - (c.send.length - 1) * .12 - c.back.length * .15 - (c.send.length - 1 - c.back.length > 1 ? .15 : 0);
      if (st === "build") fit += young * .22 + Math.min(2, p) * .14; if (st === "win") fit += (now > 0 ? .25 : 0) - p * .1;
      fit += r.val[1] >= r.val[0] ? .06 : 0;                     // the other side needs a reason to say yes
      out.push({...c, r, fit, st, sh, lead: [...c.send].sort((a, b) => W(b) - W(a))[0]});
    }
  }
  const res = [], L1 = {}, S1 = {}, same = {}, sig = o => [...o.send, "|", ...o.back].map(k => isP(k) ? "r" + calcPiece(sp, k).round : k).join();   // the same offer with another year's pick isn't a new idea
  for (const o of out.sort((a, b) => b.fit - a.fit)) { if (same[sig(o)]) continue; if ((L1[o.lead] || 0) >= (want > 1 ? 2 : 1) || (S1[o.sh] || 0) >= 2) continue; if (res.some(q => q.lead === o.lead && q.send.filter(k => o.send.includes(k)).length >= 2)) continue; same[sig(o)] = 1; L1[o.lead] = (L1[o.lead] || 0) + 1; S1[o.sh] = (S1[o.sh] || 0) + 1; res.push(o); if (res.length >= want) break; }
  return res;
}
function offerWhy(sp, o, buyer, seller, pid) {                 // one honest line each: what the two sides get out of it
  const nm = k => { const i = calcPiece(sp, k); return i.n ? esc(i.n) : `a ${i.season} ${["", "first", "second", "third"][i.round] || "pick"}`; }, isP = k => k[0] === "k", ps = o.send.filter(k => !isP(k)), pk = o.send.filter(isP), yg = ps.filter(k => +player(sp, k).age <= 23).sort((a, b) => worthRaw(sp, b) - worthRaw(sp, a)), tgt = player(sp, pid), L1 = [], L2 = [], dn = o.r.now[1] - o.r.now[0], big = Math.max(...o.r.now);
  const firsts = pk.filter(k => calcPiece(sp, k).round === 1).length;
  if (o.st === "build" && yg.length) L1.push(`they're rebuilding, and ${nm(yg[0])} is ${Math.floor(player(sp, yg[0]).age)}`);
  else if (dn > big * .12 && ps.length) L1.push(`${nm(o.lead)}${ps.length > 1 ? " and the rest" : ""} ${ps.length > 1 ? "give" : "gives"} them more help this season`);
  if (firsts) L1.push(`${o.st === "build" && !yg.length ? "they're rebuilding, and " : ""}they add ${firsts > 1 ? firsts + " firsts" : "a first"}`);
  if (!L1.length) L1.push(ps.length > 1 ? `they turn one player into ${nWord(ps.length).toLowerCase()} useful ones` : ps.length ? `${nm(ps[0])} is valued right alongside ${esc(tgt.n)}` : "they turn a player into future picks");
  if (dn < -big * .12) L2.push("you get more help this season"); if (o.send.length > 1 && worthRaw(sp, pid) > worthRaw(sp, o.lead) && ps.length) L2.push("you get the best piece in the deal"); if (o.back.length) L2.push(`you get ${nm(o.back[0])} on top`);
  const aged = ps.filter(k => player(sp, k).age != null), avg = aged.length ? aged.reduce((a, k) => a + +player(sp, k).age, 0) / aged.length : null;
  if (avg != null && tgt.age != null && avg - tgt.age >= 2) L2.push("you get younger"); if (!ps.length) L2.push("you turn picks into a proven player");
  if (!L2.length) L2.push("it's an even swap of value");
  return [L1.slice(0, 2).join(", and "), L2.slice(0, 2).join(" and ")];
}
const OFFERS = {};
function lgFind(sp, head, a = "", b = "") {
  const D = L(sp), me = D.teams[a] ? a : myTeam(sp) || "", [mode0, pid0 = "", ...x] = String(b || "").split("_"), mode = mode0 === "move" ? "move" : "get", skip = x.filter(k => k[0] === "x").map(k => k.slice(1));
  const own = pid0 && D.players[pid0] ? D.players[pid0].team : null, pid = pid0 && own && (mode === "get" ? own !== me : own === me) ? pid0 : "";
  const go = (t, m, p, s = []) => { const h = `${sp}-find-${t || "0"}-${[m, p, ...s.map(k => "x" + k)].filter(Boolean).join("_")}`, n = NAVSTACK[NAVSTACK.length - 1]; if (n) n.h = h; history.replaceState({jrmn: 1}, "", "#" + h); route.keep = true; route(); };
  const okey = [sp, me, mode, pid, ...skip].join("|"), ready = me && pid;
  if (ready && !OFFERS[okey]) after(() => setTimeout(() => {
    OFFERS[okey] = mode === "get" ? [{t: own, o: findOffers(sp, me, own, pid, skip)}] : Object.keys(D.teams).filter(t => t !== me).map(t => ({t, o: findOffers(sp, t, me, pid, skip, 1)})).filter(z => z.o.length).sort((p, q) => q.o[0].fit - p.o[0].fit).slice(0, 6);
    if (location.hash.startsWith(`#${sp}-find`)) { route.keep = true; route(); }
  }, 30));
  wantFaces(sp);
  after(() => {
    const t = $("#ftm"); if (t) t.onchange = () => go(t.value, mode, mode === "get" ? pid : "");
    document.querySelectorAll("#fmode button").forEach(z => z.onclick = () => go(me, z.dataset.v, ""));
    document.querySelectorAll("[data-fp]").forEach(z => z.onclick = () => { go(me, mode, z.dataset.fp); $("#fres")?.scrollIntoView({block: "start", behavior: "smooth"}); });
    document.querySelectorAll("[data-fx]").forEach(z => z.onclick = () => go(me, mode, pid, [...skip, z.dataset.fx]));
    document.querySelectorAll("[data-fu]").forEach(z => z.onclick = () => go(me, mode, pid, skip.filter(k => k !== z.dataset.fu)));
    const q = $("#fq"); if (q) typeahead(q, $("#fl"), () => Object.entries(D.players).filter(([k, p]) => p.team && p.team !== me).map(([k, p]) => ({pid: k, n: p.n, k: plain(p.n), t: p.team, sp, sub: `${p.pos} · ${team(sp, p.team).name}`, w: -worthRaw(sp, k), kind: 2})), z => go(me, "get", z.pid));
  });
  const nm = k => { const i = calcPiece(sp, k); return i.n ? plink(sp, k, i.n) : esc(pickName(sp, i)); };
  const chip = k => { const p = player(sp, k); return `<button type="button" class="fchip" data-fp="${esc(k)}" aria-pressed="${k === pid}">${face(sp, k) || logo(sp, p.team)}<span><b>${esc(p.n)}</b><small>${mode === "get" ? tname(sp, p.team) : `${esc(p.pos)} · age ${p.age != null ? Math.floor(p.age) : "?"}`}</small></span><span class="num">${worth(sp, k)}</span></button>`; };
  let pickr = "";
  if (me) {
    if (mode === "get") { const V = (D.rosters[me] || []).map(k => worthRaw(sp, k)).sort((p, q) => q - p), top = V[0] * 1.15, sug = rankList(sp).filter(z => player(sp, z.k).team !== me && worthRaw(sp, z.k) <= top), one = {}; const S1 = sug.filter(z => { const t = player(sp, z.k).team; one[t] = (one[t] || 0) + 1; return one[t] <= 1; }).slice(0, 8);
      pickr = `<div class="fsr"><label for="fq">Who do you want?</label><div class="cmp-q"><input type="search" id="fq" placeholder="Search any player on another team" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="fl"><ul class="hits" id="fl" role="listbox" hidden></ul></div></div><p class="small dim" style="margin:14px 0 8px">Or start with the best player you could realistically land from each team</p><div class="fchips">${S1.map(z => chip(z.k)).join("")}</div>`; }
    else pickr = `<p style="font-weight:700;margin:0 0 8px">Who are you moving?</p><div class="fchips">${[...(D.rosters[me] || [])].filter(k => D.players[k]).sort((p, q) => worthRaw(sp, q) - worthRaw(sp, p)).slice(0, 16).map(chip).join("")}</div>`;
  }
  const piece = (k, x) => { const i = calcPiece(sp, k), p = i.pid && player(sp, k); return `<li>${p ? face(sp, k) || logo(sp, p.team) : '<span class="fpk" aria-hidden="true">PICK</span>'}<span><b>${nm(k)}</b><small>${p ? `${esc(posOf(p).join("/"))} · age ${p.age != null ? Math.floor(p.age) : "?"} · ${f1(formLevel(sp, p))} a game` : "Draft pick"}</small></span><span class="num">${worth(sp, k)}</span>${x ? `<button type="button" class="fnx" data-fx="${esc(k)}" aria-label="Leave ${esc(i.n || pickName(sp, i))} out of these offers" data-tip="Leave out">✕</button>` : ""}</li>`; };
  const card = (o, buyer, seller, i) => {
    const mineB = buyer === me, them = mineB ? seller : buyer, W2 = offerWhy(sp, o, buyer, seller, pid), flip = t => t.replace(/\bthey're\b/g, "you're").replace(/\bthey\b/g, "you").replace(/\bthem\b/g, "you"), back = t => t.replace(/\byou\b/g, "they"), why = mineB ? [W2[1], W2[0]] : [flip(W2[0]), back(W2[1])], snd = mineB ? o.send : [pid, ...o.back], rcv = mineB ? [pid, ...o.back] : o.send;
    const q = o.r.val[mineB ? 0 : 1] / (o.r.val[0] + o.r.val[1]) * 100;
    return `<article class="offer" style="--i:${i}"><header>${mineB ? `<b>Offer ${i + 1}</b>` : `<span class="tm">${logo(sp, them, "md")}<b>${tname(sp, them)}</b></span>`}<span class="of-g"><small>You</small><b class="num">${o.r.v.grades[me]}</b><small>Them</small><b class="num">${o.r.v.grades[them]}</b></span></header>
     <div class="of-s"><div><p class="gets">You send</p><ul>${snd.map(k => piece(k, mineB)).join("")}</ul></div><div><p class="gets">You get</p><ul>${rcv.map(k => piece(k, 0)).join("")}</ul></div></div>
     <div class="of-b" role="img" aria-label="You get ${Math.round(q)} percent of the value"><i style="width:${q}%"></i></div>
     <p><b>For you:</b> ${why[0]}.</p><p><b>For them:</b> ${why[1]}.</p>
     <a class="of-c" href="#${sp}-calc-${[me, ...snd].join("_")}-${[them, ...rcv].join("_")}">Open in the calculator ›</a></article>`; };
  let res = "";
  if (ready) {
    const R = OFFERS[okey], t = player(sp, pid), none = R && !R.some(z => z.o.length);
    res = `<section class="band alt" id="fres"><div class="wrap"><div class="ftarget">${face(sp, pid, "ft-f") || logo(sp, own, "lg")}<div><p class="small dim">${mode === "get" ? "How you could get" : "What you could get for"}</p><h2>${esc(t.n)}</h2><p class="small dim">${esc(posOf(t).join("/"))} · ${tname(sp, own)} · trade value ${worth(sp, pid)}${t.inj ? " · " + esc(injTag(sp, pid) || t.inj) : ""}</p></div></div>
     ${skip.length ? `<div class="fskip"><span class="small dim">Left out:</span>${skip.map(k => `<button type="button" data-fu="${esc(k)}">${esc(calcPiece(sp, k).n || pickName(sp, calcPiece(sp, k)))} <span aria-hidden="true">↺</span></button>`).join("")}</div>` : ""}
     ${!R ? `<div class="offers">${[0, 1, 2].map(() => '<div class="offer sk" aria-hidden="true"></div>').join("")}</div><p class="dim" role="status">Checking every combination…</p>` : none ? `<p>No fair offer turned up. ${mode === "get" ? `${esc(t.n)} ${worthRaw(sp, pid) > Math.max(...(D.rosters[me] || []).map(k => worthRaw(sp, k))) ? "is worth more than anyone on your roster, so it would take a pile of pieces nobody should accept" : "doesn't match up well with what you have left"}.` : "Nobody has a clean match for him right now."}</p>`
       : `<div class="offers">${R.flatMap(z => z.o.map(o => [o, z.t])).map(([o, t2], i) => mode === "get" ? card(o, me, t2, i) : card(o, t2, me, i)).join("")}</div>${mode === "get" ? `<p class="small dim">Won't part with someone? Tap the ✕ beside them and the offers rebuild without them.</p>` : ""}`}
     </div></section>`;
  }
  return head("Trade finder", "Pick a player and get offers that grade out fair for both teams. Just ideas: nothing here has been offered to anyone.") + `
  <section class="band"><div class="wrap"><div class="ctop">${tradeTabs(sp, "find")}</div>
   <div class="ftop"><div class="cc-h">${me ? logo(sp, me, "lg") : '<span class="logo lg" aria-hidden="true">?</span>'}<div><label class="small dim" for="ftm">Your team</label><select id="ftm"><option value="">Choose your team</option>${D.tables[curSeason(sp)].map(z => `<option value="${esc(z.t)}" ${z.t === me ? "selected" : ""}>${tname(sp, z.t)}</option>`).join("")}</select></div></div>
   <div class="seg" id="fmode" role="group" aria-label="What do you want to do?"><button data-v="get" aria-pressed="${mode === "get"}">Get a player</button><button data-v="move" aria-pressed="${mode === "move"}">Move a player</button></div></div>
   ${pickr}</div></section>${res}`;
}

// ===================== MY TEAM =====================
// Who is looking, kept only in this browser. It is a preference, not a login.
const ME = {v: undefined};
function me() { if (ME.v === undefined) { try { ME.v = localStorage.getItem("jrmn-me") || ""; } catch (e) { ME.v = ""; } } return ME.v && ME.v !== "-" ? DB.owners.find(o => o.name === ME.v) || null : null; }
const myTeam = sp => me()?.[sp] || null;
function setMe(n) { ME.v = n; try { localStorage.setItem("jrmn-me", n); } catch (e) { /* private browsing: lasts until the page closes */ } meButton(); route.keep = true; route(); }
function meButton() {
  const b = $("#mebtn"); if (!b) return; const o = me(), sp = o && ["nba", "nfl", "mlb"].find(s => o[s]);
  b.innerHTML = o ? logo(sp, o[sp]) : `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4.2"/><path d="M4 20.5c1.2-4 4.300-5.800 8-5.800s6.800 1.800 8 5.800"/></svg>`;
  b.setAttribute("aria-label", o ? `My team: ${o.name}. Change` : "Pick your team"); b.title = o ? o.name : "Pick your team";
}
function whoSheet(then) {
  let d = $("#who"); if (!d) { d = document.createElement("dialog"); d.id = "who"; d.className = "sheet"; d.setAttribute("aria-labelledby", "whoh"); document.body.appendChild(d); }
  const o = me();
  d.innerHTML = `<div class="pk-top"><div><h2 id="whoh">Who are you?</h2><p class="small dim">Tap your name and the site puts your teams first. It's saved only on this device.</p></div><button type="button" class="shx">${o ? "Done" : "Skip"}</button></div>
   <div class="whos">${DB.owners.map(x => `<button type="button" data-who="${esc(x.name)}" aria-pressed="${o === x}"><span class="wl">${SPORTS.filter(s => x[s]).map(s => logo(s, x[s], "md")).join("")}</span><b>${esc(x.name)}</b></button>`).join("")}</div>
   ${o ? '<button type="button" class="linkish whooff" data-who="-">Turn off My Team</button>' : ""}`;
  let pick = null;
  d.onclick = e => { const b = e.target.closest("[data-who]"); if (b) { pick = b.dataset.who; d.close(); } else if (e.target === d || e.target.closest(".shx")) d.close(); };
  d.onclose = () => { unlockScroll(); if (pick) { setMe(pick); if (pick !== "-" && then) scrollTo({top: 0}); } else if (!ME.v) { ME.v = "-"; try { localStorage.setItem("jrmn-me", "-"); } catch (e) { /* ask again next time */ } } if (then) then(); };
  document.documentElement.classList.add("noscroll"); d.showModal(); d.querySelector(".shx").focus({preventScroll: true});
}
const askWho = then => { me(); ME.v ? then() : whoSheet(then); };
function myPanel() {
  const o = me(); if (!o) return "";
  const cards = ["nba", "nfl", "mlb"].filter(sp => o[sp]).map(sp => {
    const D = L(sp), t = o[sp], s = curSeason(sp), ph = phase(sp), r = D.tables[s].find(x => x.t === t) || {}, [, acc] = team(sp, t).colors || ["", "#8b5cff"], od = oddsFor(sp)?.rows.find(x => x.t === t), po = (D.playoffs?.[s] || []).filter(g => g.a === t || g.b === t), live = (D.live?.games || []).find(g => g[0] === t || g[2] === t);
    let big = "", lab = "", tiles = [];
    const vs = (x, mine, his, note) => `<a class="mp-m" href="#${sp}-team-${esc(x)}"><span class="mp-s">${logo(sp, t, "lg")}<b class="num">${mine == null ? "–" : f1(mine)}</b></span><small>vs</small><span class="mp-s r"><b class="num">${his == null ? "–" : f1(his)}</b>${logo(sp, x, "lg")}</span></a><p class="small dim mp-note">${note}</p>`;
    if (ph === "regular") {
      if (live) { const A = live[0] === t, x = A ? live[2] : live[0]; lab = `Week ${D.live.week}`; big = vs(x, A ? live[1] : live[3], A ? live[3] : live[1], `${tname(sp, x)} · ${D.live.locked ? "locked so far" : "so far"}`); }
      tiles.push([rec(r.w, r.l, r.tie), `${ord(r.rank)} place`, `#${sp}-standings`]);
      if (od) { tiles.push([pctTxt(od.in, od), "to make the playoffs", `#${sp}-standings`], [pctLow(od.title), "to win it all", `#${sp}-standings`]); }
    } else if (ph === "playoffs") {
      const g = po.find(x => x.win == null), last = po[po.length - 1];
      if (g) { const x = g.a === t ? g.b : g.a, A = live && live[0] === t; lab = `${g.label} · week ${g.w}`; big = vs(x, live ? (A ? live[1] : live[3]) : null, live ? (A ? live[3] : live[1]) : null, `${tname(sp, x)}${live ? " · so far" : ""}`); }
      else if (last) { const x = last.a === t ? last.b : last.a, won = last.win === t; lab = "Season over"; big = `<p class="mp-e"><b>${won ? "Won" : "Lost"} the ${esc(last.label.toLowerCase())}${/place/i.test(last.label) ? " game" : ""}</b> ${won ? "over" : "to"} ${tname(sp, x)}, ${f1(Math.max(last.pa, last.pb))}–${f1(Math.min(last.pa, last.pb))}</p>`; }
      else { lab = "Season over"; big = '<p class="mp-e"><b>Missed the playoffs.</b> On to next year.</p>'; }
      tiles.push([rec(r.w, r.l, r.tie), `${ord(r.rank)} in the regular season`, `#${sp}-standings`]);
    } else { const c = D.champs[s] || {}; lab = `${s} season`; big = `<p class="mp-e"><b>${c.champ === t ? "Champions 🏆" : c.runner === t ? "Runner-up" : `Finished ${ord(r.rank)} in the regular season`}</b>${(g => g && (g.a === t || g.b === t) ? ` ${g.win === t ? "Beat" : "Lost to"} ${tname(sp, g.a === t ? g.b : g.a)}, ${f1(Math.max(g.pa, g.pb))}–${f1(Math.min(g.pa, g.pb))} in the final.` : "")(po.find(g => /champ/i.test(g.label)))}</p>`; tiles.push([rec(r.w, r.l, r.tie), "final record", `#${sp}-recap-${s}`], [`${ord(r.rank)}`, "in the regular season", `#${sp}-standings`], [f1(r.avg), "points a week", `#${sp}-standings`]); }
    if (DYN(sp)) { const v = teamValues(sp).find(x => x.t === t); if (v) tiles.push([ord(v.nowR), "strongest right now", `#${sp}-rank`], [ord(v.futR), "in long-term value", `#${sp}-rank`]); }
    const nx = ph === "regular" && D.nextup?.[t], hurt = DYN(sp) ? (D.rosters[t] || []).filter(k => D.players[k]?.inj).sort((a, b) => worthRaw(sp, b) - worthRaw(sp, a)) : [], tr = D.trades.find(x => x.sides[t] && !x.reversed), rows = [];
    if (nx) rows.push(["Next up", `Week ${nx[0]}: <a href="#${sp}-team-${esc(nx[1])}">${tname(sp, nx[1])}</a> (${(z => rec(z.w, z.l, z.tie))(D.tables[s].find(z => z.t === nx[1]))})`]);
    if (hurt.length) rows.push(["Injuries", hurt.slice(0, 3).map(k => { const io = injOutlook(sp, k); return `${plink(sp, k, player(sp, k).n)} <small class="dim">${esc(io?.sev || player(sp, k).inj)}</small>`; }).join("<br>") + (hurt.length > 3 ? `<br><small class="dim">and ${hurt.length - 3} more</small>` : "")]);
    if (tr && DYN(sp)) { const g = tradeVerdict(sp, tr).grades[t], w = Object.keys(tr.sides).filter(k => k !== t); rows.push(["Last trade", `<a href="#${sp}-trades-${esc(tr.id)}">With ${w.map(k => tname(sp, k)).join(" and ")}</a>${g && g !== "–" ? ` · you got ${/^[AF]/.test(g) ? "an" : "a"} <b>${g}</b>` : ""}<br><small class="dim">${dayTxt(tr.day)}</small>`]); }
    return `<div class="mp-c" style="--tc:${esc(acc)}"><div class="mp-h">${logo(sp, t, "lg")}<div><small>${SPORT[sp].label}</small><a href="#${sp}-team-${esc(t)}"><b>${tname(sp, t)}</b></a></div></div><p class="mp-lab">${esc(lab)}</p>${big}
     <div class="mp-t">${tiles.slice(0, 5).map(([a, b, h]) => `<a href="${h}"><b class="num">${a}</b><small>${b}</small></a>`).join("")}</div>
     ${rows.length ? `<dl>${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>` : ""}
     ${DYN(sp) ? `<div class="mp-go"><a href="#${sp}-find-${esc(t)}-get">Find a trade</a><a href="#${sp}-team-${esc(t)}">My roster</a></div>` : `<div class="mp-go"><a href="#${sp}-recap-${s}">Season recap</a><a href="#${sp}-team-${esc(t)}">My roster</a></div>`}</div>`;
  });
  const pid = pokerId(o), tot = pid ? pokerTotals() : [], pr = tot.findIndex(x => x.p === pid), tro = trophies(o);
  after(() => { const c = $("#mechg"); if (c) c.onclick = () => whoSheet(); });
  return `<section class="mypanel"><div class="wrap"><div class="mp-top"><div><p class="kick">My team</p><h2>What's up, ${esc(firstName(o))}</h2></div><div class="mp-x">${pr >= 0 ? `<a href="#poker"><b class="num">${money(tot[pr].cash)}</b><small>Poker, ${ord(pr + 1)} all time</small></a>` : ""}<a href="#owner-${ownerIdx(o.name)}"><b class="num">${tro.length}</b><small>in your trophy case</small></a><button type="button" id="mechg">Not you?</button></div></div><div class="mp-g">${cards.join("")}</div></div></section>`;
}
function markMine() {                                          // light up my team's row in any table or list
  const o = me(); if (!o) return;
  for (const sp of SPORTS) if (o[sp]) document.querySelectorAll(`#app tr a.tm[href="#${sp}-team-${CSS.escape(o[sp])}"], #app .bar a.tm[href="#${sp}-team-${CSS.escape(o[sp])}"]`).forEach(a => { const r = a.closest("tr, .bar"); if (r && r.querySelector("a.tm") === a) r.classList.add("mine"); });
}

// ===================== TROPHY CASES =====================
const TRO_ORDER = ["champ", "gold", "money", "reg", "runner", "minorgold", "silver", "bronze", "minorsilver", "minorbronze", "record"];
const troSort = l => [...l].sort((a, b) => TRO_ORDER.indexOf(a.k) - TRO_ORDER.indexOf(b.k));
const troArt = (x, n) => x.k === "champ" ? realTrophy(x.sp, n) : x.k === "gold" ? realTrophy("poker", n) : trophySvg(x, n);
let T3D = null;
const load3D = () => T3D = T3D || new Promise((ok, no) => { const s = document.createElement("script"); s.src = "trophy3d.js?v=2"; s.onload = () => window.JRMN3D ? Promise.allSettled([document.fonts.load("40px Anton"), document.fonts.load('700 30px "DM Sans"')]).then(() => ok(window.JRMN3D)) : no(Error("no 3D")); s.onerror = () => no(Error("no 3D")); document.head.appendChild(s); });
function troFacts(o, x) {                                      // the story behind one piece
  if (x.sp === "poker") {
    const tour = DB.poker.tours.find(t => t.name === x.sub && t.medals.includes(pokerId(o)));
    if (!tour) return {year: "All time", lines: [["Total", x.sub.split(" · ").pop()]]};
    const r = tour.results.find(q => q.p === pokerId(o)), rest = tour.medals.filter(m => m !== pokerId(o)).map(m => esc(person(m).full));
    return {year: tour.name, lines: [["Event", esc(tour.name)], r ? ["Result", `${money(r.cash)}, ${ord(r.place)} of ${tour.results.length}`] : null, ["Also on the podium", rest.join(" and ")]].filter(Boolean)};
  }
  const sp = x.sp, D = L(sp), t = o[sp], s = (x.sub.match(/^\d{4}/) || [])[0];
  if (x.k === "record") return {year: "All time", lines: [["Record", esc(x.sub)], ["Team", tname(sp, t)]]};
  const r = D.tables[s]?.find(q => q.t === t), fin = (D.playoffs[s] || []).find(g => /champ/i.test(g.label)), g = x.k === "reg" ? null : fin, opp = g && (g.a === t ? g.b : g.a), c = D.champs[s] || {};
  return {year: s, lines: [["Team", tname(sp, t)], g && g.pa != null && (g.a === t || g.b === t) ? [g.win === t ? "Beat" : "Lost to", `${tname(sp, opp)}, ${f1(Math.max(g.pa, g.pb))}–${f1(Math.min(g.pa, g.pb))}`] : null, r ? ["Regular season", `${rec(r.w, r.l, r.tie)}, ${ord(r.rank)}`] : null, x.k === "champ" && c.mvp ? ["Top player in the final", `${esc(c.mvp.n)}, ${f1(c.mvp.fp)}`] : null, x.k === "reg" && r ? ["Points", f1(r.pf)] : null].filter(Boolean)};
}
function trophyCase(i, list, big) {
  const o = DB.owners[i], all = troSort(list), id = x => `${i}|${list.indexOf(x)}`;
  const top = all.filter(x => TROPHY_PTS[x.k] >= 4), low = all.filter(x => TROPHY_PTS[x.k] < 4), chunk = l => Array.from({length: Math.ceil(l.length / (big ? 6 : 3))}, (_, q) => l.slice(q * (big ? 6 : 3), (q + 1) * (big ? 6 : 3))), rows = top.length && low.length && all.length > 3 ? [...chunk(top), ...chunk(low)] : chunk(all);
  const item = (x, k) => `<button type="button" class="gct ${x.k === "champ" || x.k === "gold" ? "hero" : ""}" data-tro="${id(x)}" aria-label="${esc(x.title)}, ${esc(x.sub)}. Look closer"><span class="gct-a" data-t3="${x.sp}|${x.k}">${troArt(x, x.k === "champ" || x.k === "gold" ? 84 : 62)}</span><span class="gct-p"><b>${esc((t => t[0].toUpperCase() + t.slice(1))(x.title.replace(/^(Basketball|Football|Baseball|Poker) /, "")))}</b><small>${SPORT_ICON[x.sp]} ${esc(x.sub.split(" · ")[0])}</small></span></button>`;
  return `<div class="gcase ${big ? "big" : ""} ${all.length ? "" : "none"}"><div class="gc-in">${all.length ? rows.map(r => `<div class="gc-sh">${r.map(item).join("")}</div>`).join("") : '<div class="gc-sh"><p>Nothing in here yet.</p></div>'}<span class="gc-gl" aria-hidden="true"></span></div>${big ? "" : `<a class="gc-pl" href="#owner-${i}"><b>${esc(o.name)}</b><small>${trophyScore(list)} points · ${all.length} piece${all.length === 1 ? "" : "s"}</small></a>`}</div>`;
}
function troWire() {
  after(() => {
    document.querySelectorAll("[data-tro]").forEach(b => b.onclick = () => openTrophy(...b.dataset.tro.split("|").map(Number)));
    const S = [...document.querySelectorAll("[data-t3]")]; if (!S.length) return;
    load3D().then(async J => { const pics = {}; for (const el of S) { if (!el.isConnected) return; const k = el.dataset.t3; if (!(k in pics)) { const [sp, kind] = k.split("|"); pics[k] = J.thumb({sp, k: kind}, 260); await new Promise(r => setTimeout(r)); } if (pics[k]) el.innerHTML = `<img src="${pics[k]}" alt="">`; } }).catch(() => {});   // the drawn trophies stay if 3D isn't available
  });
}
function openTrophy(i, n) {
  const o = DB.owners[i], list = trophies(o), order = troSort(list); let at = order.indexOf(list[n]), view = null;
  let d = $("#tspot"); if (!d) { d = document.createElement("dialog"); d.id = "tspot"; d.setAttribute("aria-labelledby", "tsh"); document.body.appendChild(d); }
  d.innerHTML = `<button type="button" class="tz-x" aria-label="Close">✕</button><div class="tz-st"><div class="tz-beam" aria-hidden="true"></div><div class="tz-v"></div><p class="tz-h">Drag to spin</p></div><div class="tz-t"></div>`;
  const draw = () => {
    const x = order[at], f = troFacts(o, x), v = d.querySelector(".tz-v"); if (view) view.stop(); view = null;
    v.innerHTML = `<div class="tz-flat">${troArt(x, 190)}</div>`; d.querySelector(".tz-h").style.visibility = "hidden";
    load3D().then(J => { if (order[at] !== x || !d.open) return; v.innerHTML = ""; view = J.show(v, {sp: x.sp, k: x.k, plate: [x.title.replace(/^(Basketball|Football|Baseball|Poker) /, ""), x.sp === "poker" ? o.name : team(x.sp, o[x.sp]).name, f.year]}); d.querySelector(".tz-h").style.visibility = ""; }).catch(() => {});
    d.querySelector(".tz-t").innerHTML = `<p class="kick">${esc(o.name)}'s case · ${at + 1} of ${order.length}</p><h2 id="tsh">${esc(x.title)}</h2><dl>${f.lines.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}<dt>Worth</dt><dd>${TROPHY_PTS[x.k]} hardware point${TROPHY_PTS[x.k] === 1 ? "" : "s"}</dd></dl>${order.length > 1 ? `<div class="tz-n"><button type="button" data-d="-1">‹ Previous</button><button type="button" data-d="1">Next ›</button></div>` : ""}`;
  };
  const step = q => { at = (at + q + order.length) % order.length; draw(); };
  d.onclick = e => { const b = e.target.closest("[data-d]"); if (b) step(+b.dataset.d); else if (e.target === d || e.target.closest(".tz-x")) d.close(); };
  d.onkeydown = e => { if (e.target.closest(".tz-v")) return; if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); };
  d.onclose = () => { if (view) view.stop(); view = null; unlockScroll(); };
  document.documentElement.classList.add("noscroll"); d.showModal(); draw();
}

// ===================== boot =====================
(async () => {
  try {
    const get = async n => (await fetch(`data/${n}.json`, {cache: "no-cache"})).json();
    const [nba, nfl, mlb, poker, own, takes] = await Promise.all(["nba", "nfl", "mlb", "poker", "owners", "takes"].map(get));
    Object.assign(DB, {nba, nfl, mlb, poker, owners: own, takes});
    $("#gen").textContent = `Data as of ${nba.generated}.`;
    try { const run = tickerRun(); $("#miniled").innerHTML = `<div class="wrap"><div class="mled" title="Hover to pause"><span class="mled-tag">LIVE</span><div class="mled-win"><div class="mled-run"><div>${run}<span class="led-sep">★</span></div><div aria-hidden="true">${run}<span class="led-sep">★</span></div></div></div></div></div>`; } catch (e) { console.error(e); }
    $("#sbtn").onclick = openSearch; $("#mebtn").onclick = () => whoSheet(); meButton();
    route();
    // fact scroller buttons
    document.addEventListener("click", e => {
      const b = e.target.closest("#fprev,#fnext"); if (!b) return;
      const f = $("#facts"); f.scrollBy({left: (b.id === "fnext" ? 1 : -1) * f.clientWidth * .8, behavior: "smooth"});
    });
  } catch (err) {
    $("#app").innerHTML = `<div class="wrap band"><h2>Couldn't load the data</h2><p class="dim">${esc(err.message)}</p></div>`;
  }
})();
}
