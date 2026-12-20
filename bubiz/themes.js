// Temi grafici stagionali e delle feste. Ogni tema cambia colori e decorazioni animate.
const P = {
  snow: '<svg viewBox="0 0 24 24"><path d="M12 1v22M3 6.5l18 11M3 17.5l18-11M9 2.5l3 3 3-3M9 21.5l3-3 3 3M2 10l4 1.5L5 15M22 10l-4 1.5 1 3.5M2 14l4-1.5L5 9M22 14l-4-1.5 1-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 1l3 8h8l-6.5 5 2.5 8-7-5-7 5 2.5-8L1 9h8z" fill="currentColor"/></svg>',
  egg: '<svg viewBox="0 0 24 30"><ellipse cx="12" cy="16" rx="10" ry="13" fill="currentColor"/><path d="M3 15l4-3 4 3 4-3 4 3 3-2" fill="none" stroke="#fff" stroke-width="2" opacity=".8"/></svg>',
  petal: '<svg viewBox="0 0 24 24"><path d="M12 2C6 8 6 16 12 22c6-6 6-14 0-20z" fill="currentColor"/></svg>',
  flower: '<svg viewBox="0 0 24 24"><g fill="currentColor"><circle cx="12" cy="5" r="4"/><circle cx="19" cy="12" r="4"/><circle cx="12" cy="19" r="4"/><circle cx="5" cy="12" r="4"/></g><circle cx="12" cy="12" r="3.5" fill="#ffd84d"/></svg>',
  leaf: '<svg viewBox="0 0 24 24"><path d="M3 21C3 9 11 3 21 3c0 10-6 18-18 18z" fill="currentColor"/><path d="M3 21L15 9" stroke="rgba(0,0,0,.25)" stroke-width="1.5"/></svg>',
  bubble: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8" cy="8" r="2.5" fill="currentColor" opacity=".7"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="currentColor"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4M4 4l3 3M17 17l3 3M4 20l3-3M17 7l3-3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
};

export const THEMES = {
  classico:  { label: "Classico",  vars: { brand: "#2340d8", brand2: "#1a2fa8", c1: "#e9a400", c2: "#e8443a" }, parts: [] },
  natale:    { label: "Natale",    vars: { brand: "#b3122e", brand2: "#7d0c20", c1: "#1e6b3a", c2: "#e0b23a" }, parts: [[P.snow, "#fff"], [P.star, "#f4d06f"]], dir: "fall" },
  pasqua:    { label: "Pasqua",    vars: { brand: "#d9487e", brand2: "#a12f5a", c1: "#ffd84d", c2: "#7fd1b0" }, parts: [[P.egg, "#ffd84d"], [P.egg, "#9fdcff"], [P.egg, "#b9f0c8"], [P.egg, "#d9c2ff"]], dir: "fall" },
  primavera: { label: "Primavera", vars: { brand: "#2f8f55", brand2: "#1f6a3d", c1: "#f7a1c4", c2: "#ffd84d" }, parts: [[P.petal, "#ffc2da"], [P.flower, "#fff"], [P.petal, "#fff0f6"]], dir: "fall" },
  estate:    { label: "Estate",    vars: { brand: "#0a8fc4", brand2: "#076a92", c1: "#ffb703", c2: "#fb8500" }, parts: [[P.bubble, "#dff6ff"], [P.sun, "#ffd166"]], dir: "rise" },
  autunno:   { label: "Autunno",   vars: { brand: "#b5541c", brand2: "#7f3913", c1: "#e9a400", c2: "#7a2e12" }, parts: [[P.leaf, "#f2a541"], [P.leaf, "#d9541e"], [P.leaf, "#8c2d0f"], [P.leaf, "#e8c547"]], dir: "fall" },
  inverno:   { label: "Inverno",   vars: { brand: "#2b6f9e", brand2: "#1d4f73", c1: "#bfe3f5", c2: "#ffffff" }, parts: [[P.snow, "#fff"], [P.snow, "#d6efff"]], dir: "fall" }
};

// Domenica di Pasqua (calendario gregoriano, algoritmo di Meeus)
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, mo - 1, da);
}

// Tema in base alla data di oggi
export function autoTheme(d = new Date()) {
  const m = d.getMonth() + 1, day = d.getDate();
  if ((m === 12 && day >= 1) || (m === 1 && day <= 6)) return "natale";
  const e = easter(d.getFullYear());
  const diff = (new Date(d.getFullYear(), m - 1, day) - e) / 864e5;
  if (diff >= -7 && diff <= 1) return "pasqua";
  if (m >= 3 && m <= 5) return m === 3 && day < 21 ? "inverno" : "primavera";
  if (m >= 6 && m <= 8) return m === 6 && day < 21 ? "primavera" : "estate";
  if (m >= 9 && m <= 11) return m === 9 && day < 23 ? "estate" : "autunno";
  return "inverno";
}

let current = null;
export function applyTheme(name) {
  if (!THEMES[name]) name = "classico";
  if (name === current) return;
  current = name;
  const t = THEMES[name], r = document.documentElement.style;
  r.setProperty("--brand", t.vars.brand);
  r.setProperty("--brand-2", t.vars.brand2);
  r.setProperty("--deco1", t.vars.c1);
  r.setProperty("--deco2", t.vars.c2);
  document.documentElement.dataset.season = name;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t.vars.brand;
  let box = document.getElementById("deco");
  if (!box) { box = document.createElement("div"); box.id = "deco"; box.setAttribute("aria-hidden", "true"); document.body.prepend(box); }
  box.className = t.dir || "";
  if (!t.parts.length) { box.innerHTML = ""; return; }
  const n = Math.min(26, Math.round(window.innerWidth / 45));
  let html = "";
  for (let i = 0; i < n; i++) {
    const [svg, color] = t.parts[i % t.parts.length];
    const size = 14 + Math.random() * 22, dur = 9 + Math.random() * 10, delay = -Math.random() * dur;
    const sway = (Math.random() * 60 - 30).toFixed(0);
    html += `<i style="left:${(Math.random() * 100).toFixed(1)}%;width:${size.toFixed(0)}px;height:${size.toFixed(0)}px;color:${color};animation-duration:${dur.toFixed(1)}s;animation-delay:${delay.toFixed(1)}s;--sway:${sway}px">${svg}</i>`;
  }
  box.innerHTML = html;
}
