/* Bubiz: quiz multigiocatore in tempo reale.
 * Sito statico (GitHub Pages) + Firebase Realtime Database come canale della partita:
 * l'host scrive lo stato in games/<PIN>, i giocatori lo leggono in tempo reale e scrivono
 * la loro risposta. Tutto passa su HTTPS/WebSocket, quindi funziona su quasi ogni rete.
 * Vedi README.md e database.rules.json. */
import * as F from "./vendor/firebase.js";
import { firebaseConfig } from "./firebase-config.js";
import { THEMES, autoTheme, applyTheme } from "./themes.js";

const app = document.getElementById("app");
const params = new URLSearchParams(location.search);
const LOCAL_STORE = "bubiz.quizzes.v1"; // vecchi quiz salvati nel browser (versione PeerJS)

/* ---------- utilità ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = (sel) => app.querySelector(sel);
const uid8 = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};
let toastT;
function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3200);
}
const SYMS = [
  '<svg viewBox="0 0 40 40" aria-hidden="true"><polygon points="20,2 25,15 39,15 28,24 32,38 20,30 8,38 12,24 1,15 15,15"/></svg>',
  '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 36 5 21A8 8 0 0 1 20 9a8 8 0 0 1 15 12Z"/></svg>',
  '<svg viewBox="0 0 40 40" aria-hidden="true"><polygon points="20,2 36,11 36,29 20,38 4,29 4,11"/></svg>',
  '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M26 4a16 16 0 1 0 10 24A13 13 0 1 1 26 4Z"/></svg>'
];
const LET = ["A", "B", "C", "D"];
const sym = (i) => `<span class="sym">${SYMS[i]}</span>`;
const logo = (size = "") => `<h1 class="logo" ${size ? `style="font-size:${size}"` : ""}>Bu<span>biz</span></h1>`;

function validQuiz(q) {
  if (!q || typeof q.title !== "string" || !q.title.trim() || !Array.isArray(q.questions) || !q.questions.length || q.questions.length > 100) return false;
  return q.questions.every((x) => x && typeof x.q === "string" && x.q.trim() && Array.isArray(x.a) &&
    x.a.length >= 2 && x.a.length <= 4 && x.a.every((s) => typeof s === "string" && s.trim()) &&
    Number.isInteger(x.c) && x.c >= 0 && x.c < x.a.length && Number(x.t) >= 5 && Number(x.t) <= 240);
}
const cleanQuiz = (q, id) => ({ id, title: q.title.trim().slice(0, 80), theme: THEMES[q.theme] ? q.theme : "auto",
  questions: q.questions.map((x) => ({ q: x.q.trim().slice(0, 240), a: x.a.map((s) => s.trim().slice(0, 90)), c: x.c, t: Number(x.t) })) });

/* ---------- temi ---------- */
const themeName = (t) => (t && t !== "auto" && THEMES[t] ? t : autoTheme());
applyTheme(themeName(ls.get("bubiz.theme", "auto")));

/* ---------- Firebase ---------- */
let auth = null, db = null, offset = 0;
const EMU = params.get("emu"); // test locali con l'emulatore: ?emu=127.0.0.1
const cfg = EMU ? { apiKey: "demo-key", projectId: "demo-bubiz", databaseURL: "https://demo-bubiz-default-rtdb.firebaseio.com" } : firebaseConfig;
if (cfg && cfg.apiKey && cfg.databaseURL) {
  const fapp = F.initializeApp(cfg);
  auth = F.getAuth(fapp); db = F.getDatabase(fapp);
  if (EMU) { F.connectAuthEmulator(auth, `http://${EMU}:9099`, { disableWarnings: true }); F.connectDatabaseEmulator(db, EMU, 9000); }
  F.onValue(F.ref(db, ".info/serverTimeOffset"), (s) => { offset = s.val() || 0; });
}
const now = () => Date.now() + offset; // ora del server
const R = (path) => F.ref(db, path);

const authReady = new Promise((res) => { if (!auth) return res(null); const u = F.onAuthStateChanged(auth, (x) => { u(); res(x); }); });
async function me() {
  await authReady;
  if (!auth.currentUser) await F.signInAnonymously(auth);
  return auth.currentUser;
}
function fbError(e) {
  const c = (e && (e.code || e.message)) || "";
  if (/PERMISSION_DENIED|permission/i.test(c)) return "Permesso negato dal database";
  if (/network|unavailable|offline/i.test(c)) return "Problema di connessione";
  if (/admin-restricted|operation-not-allowed/i.test(c)) return "Accesso non abilitato nel progetto Firebase";
  return c || "Errore imprevisto";
}

let cleanup = null; // chiude la schermata corrente (listener, timer)
function leave() { if (cleanup) { try { cleanup(); } catch {} cleanup = null; } }
function track() { // raccoglie le funzioni da chiamare quando si esce dalla schermata
  const fns = []; let alive = true;
  cleanup = () => { alive = false; fns.splice(0).forEach((f) => { try { f(); } catch {} }); };
  return { add: (f) => fns.push(f), alive: () => alive };
}

/* ======================================================
 * HOME
 * ==================================================== */
function setupNeeded() {
  app.innerHTML = `<section class="screen center hero">${logo()}
    <div class="setup"><h2>Manca la configurazione di Firebase</h2>
    <p>Incolla i valori del tuo progetto nel file <code>firebase-config.js</code> del repository. Le istruzioni sono nel README.</p></div></section>`;
}
function home() {
  leave();
  if (!db) return setupNeeded();
  app.innerHTML = `
    <section class="screen center hero">
      ${logo()}
      <p class="muted" style="font-size:18px;max-width:520px">Proietta le domande, i tuoi amici rispondono dal telefono. Vince chi è più veloce e preciso.</p>
      <div class="home-actions">
        <button class="btn big light" id="go-join">Partecipa con un PIN</button>
        <button class="btn big ghost" id="go-host">Crea una partita</button>
      </div>
    </section>`;
  $("#go-join").onclick = () => joinForm();
  $("#go-host").onclick = () => pickQuiz();
}

/* ======================================================
 * QUIZ: archivio online (quizzes/<uid>/<id>)
 * ==================================================== */
async function loadQuizzes() {
  const u = await me();
  const s = await F.get(R(`quizzes/${u.uid}`));
  const v = s.val() || {};
  return Object.values(v).filter(validQuiz).sort((a, b) => a.title.localeCompare(b.title));
}
async function saveQuiz(q) { const u = await me(); await F.set(R(`quizzes/${u.uid}/${q.id}`), q); }
async function deleteQuiz(id) { const u = await me(); await F.remove(R(`quizzes/${u.uid}/${id}`)); }

// Porta online i quiz salvati nel browser dalla versione precedente
async function migrateLocal() {
  const old = ls.get(LOCAL_STORE, []);
  if (!Array.isArray(old) || !old.length || ls.get("bubiz.migrated")) return;
  for (const q of old) if (validQuiz(q)) await saveQuiz(cleanQuiz(q, q.id || uid8()));
  ls.set("bubiz.migrated", true);
}

async function googleSignIn() {
  const provider = new F.GoogleAuthProvider();
  const before = auth.currentUser;
  try {
    await F.linkWithPopup(before, provider); // stesso utente: i quiz restano dove sono
    toast("Account Google collegato");
  } catch (e) {
    if (e.code === "auth/credential-already-in-use") {
      // account Google già usato altrove: entra con quello e porta con te i quiz di questo browser
      const mine = await loadQuizzes().catch(() => []);
      const cred = F.GoogleAuthProvider.credentialFromError(e);
      await F.signInWithCredential(auth, cred);
      for (const q of mine) await saveQuiz(q);
      toast("Accesso eseguito");
    } else if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") {
      toast(fbError(e));
    }
  }
}

async function pickQuiz() {
  leave();
  if (!db) return setupNeeded();
  const T = track();
  app.innerHTML = `<section class="screen center hero"><div class="spinner"></div></section>`;
  let mine = [], err = "";
  try { await me(); await migrateLocal(); mine = await loadQuizzes(); } catch (e) { err = fbError(e); }
  if (!T.alive()) return;
  const u = auth.currentUser;
  const running = await resumable();
  if (!T.alive()) return;
  const card = (q, own) => `
    <article class="card quiz">
      <span class="tag">${own ? "Il mio quiz" : "Esempio"}${q.theme && q.theme !== "auto" && THEMES[q.theme] ? " · " + esc(THEMES[q.theme].label) : ""}</span>
      <h3>${esc(q.title)}</h3>
      <p class="muted">${q.questions.length} domande</p>
      <div class="row">
        <button class="btn small" data-play="${esc(q.id)}">Gioca</button>
        ${own ? `<button class="btn small ghost" data-edit="${esc(q.id)}">Modifica</button>
                 <button class="btn small ghost" data-del="${esc(q.id)}">Elimina</button>`
              : `<button class="btn small ghost" data-copy="${esc(q.id)}">Duplica e modifica</button>`}
      </div>
    </article>`;
  app.innerHTML = `
    <div class="bar"><button class="btn small light" id="back">← Indietro</button><strong style="font-family:var(--display);font-size:22px">Scegli un quiz</strong>
      <span class="spacer"></span>
      <span class="who">${u && !u.isAnonymous ? `${esc(u.displayName || u.email || "Account Google")} <button class="btn small light" id="out">Esci</button>`
        : `<button class="btn small light" id="google">Accedi con Google</button>`}</span></div>
    <div class="wrap">
      ${running ? `<div class="card row" style="margin-bottom:16px;border:2px solid var(--brand)"><strong>Hai una partita in corso (PIN ${esc(running.pin)}): ${esc(running.title)}</strong><span class="spacer"></span>
        <button class="btn small" id="resume">Riprendi</button><button class="btn small ghost" id="close-run">Chiudila</button></div>` : ""}
      ${err ? `<p class="card" style="color:var(--ko);font-weight:600">Non riesco a leggere i tuoi quiz: ${esc(err)}</p>` : ""}
      <div class="row" style="margin-bottom:16px">
        <button class="btn" id="new">+ Nuovo quiz</button>
        <button class="btn ghost" id="imp">Importa JSON</button>
      </div>
      ${mine.length ? `<h2>I miei quiz</h2><div class="quizlist">${mine.map((q) => card(q, true)).join("")}</div>` : ""}
      <h2 style="margin-top:24px">Quiz di esempio</h2>
      <div class="quizlist">${window.SAMPLE_QUIZZES.map((q) => card(q, false)).join("")}</div>
      <p class="muted" style="margin-top:24px;font-size:14px">${u && !u.isAnonymous
        ? "I tuoi quiz sono salvati online e li ritrovi su ogni dispositivo in cui accedi con questo account Google."
        : "I tuoi quiz sono salvati online, legati a questo browser. Accedi con Google per ritrovarli anche su altri dispositivi."}</p>
    </div>`;
  const all = [...mine, ...window.SAMPLE_QUIZZES];
  const find = (id) => all.find((q) => q.id === id);
  $("#back").onclick = home;
  const g = $("#google"); if (g) g.onclick = async () => { await googleSignIn(); pickQuiz(); };
  const o = $("#out"); if (o) o.onclick = async () => { await F.signOut(auth); pickQuiz(); };
  if (running) {
    $("#resume").onclick = () => hostGame(null, running.pin);
    $("#close-run").onclick = () => confirmDialog("Chiudere la partita in corso per tutti?", "Chiudi", async () => { await deleteGame(running.pin); pickQuiz(); });
  }
  $("#new").onclick = () => editor({ id: uid8(), title: "", theme: "auto", questions: [{ q: "", a: ["", "", "", ""], c: 0, t: 20 }] }, true);
  $("#imp").onclick = importDialog;
  app.querySelectorAll("[data-play]").forEach((b) => (b.onclick = () => hostGame(find(b.dataset.play))));
  app.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => editor(structuredClone(find(b.dataset.edit)), false)));
  app.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = () => {
    const c = structuredClone(find(b.dataset.copy)); c.id = uid8(); c.title += " (copia)"; editor(c, true);
  }));
  app.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => {
    const q = find(b.dataset.del);
    confirmDialog(`Eliminare "${q.title}"?`, "Elimina", async () => {
      try { await deleteQuiz(q.id); } catch (e) { toast(fbError(e)); } pickQuiz();
    });
  }));
}

function dialog(html) {
  const d = document.createElement("dialog");
  d.innerHTML = html;
  document.body.appendChild(d);
  d.addEventListener("close", () => d.remove());
  d.showModal();
  return d;
}
function confirmDialog(text, ok, fn) {
  const d = dialog(`<p style="font-size:18px;font-weight:600">${esc(text)}</p>
    <div class="row"><button class="btn danger" id="dok">${esc(ok)}</button><button class="btn ghost" id="dno">Annulla</button></div>`);
  d.querySelector("#dok").onclick = () => { d.close(); fn(); };
  d.querySelector("#dno").onclick = () => d.close();
}
function importDialog() {
  const d = dialog(`<h3>Importa un quiz</h3>
    <p class="muted">Incolla il JSON esportato oppure scegli un file .json.</p>
    <textarea class="json" id="ij" placeholder='{"title":"…","questions":[…]}'></textarea>
    <div class="row" style="margin-top:12px">
      <input type="file" id="if" accept=".json,application/json">
      <span class="spacer"></span>
      <button class="btn" id="iok">Importa</button><button class="btn ghost" id="ino">Annulla</button>
    </div>`);
  d.querySelector("#if").onchange = async (e) => { const f = e.target.files[0]; if (f) d.querySelector("#ij").value = await f.text(); };
  d.querySelector("#ino").onclick = () => d.close();
  d.querySelector("#iok").onclick = async () => {
    let q;
    try { q = JSON.parse(d.querySelector("#ij").value); } catch { return toast("JSON non valido"); }
    if (!validQuiz(q)) return toast("Il quiz non ha il formato giusto");
    try { await saveQuiz(cleanQuiz(q, uid8())); d.close(); toast("Quiz importato"); pickQuiz(); }
    catch (e) { toast(fbError(e)); }
  };
}

const themeOptions = (sel) => `<option value="auto" ${sel === "auto" ? "selected" : ""}>Automatico (in base alla data)</option>` +
  Object.entries(THEMES).map(([k, t]) => `<option value="${k}" ${sel === k ? "selected" : ""}>${esc(t.label)}</option>`).join("");

function editor(quiz, isNew) {
  leave();
  quiz.theme = quiz.theme || "auto";
  quiz.questions.forEach((x) => { while (x.a.length < 4) x.a.push(""); });
  const qHtml = (x, i) => `
    <div class="card qedit">
      <div class="row"><strong>Domanda ${i + 1}</strong><span class="spacer"></span>
        <button class="btn small ghost" data-up="${i}" aria-label="Sposta su" ${i ? "" : "disabled"}>↑</button>
        <button class="btn small ghost" data-rm="${i}" ${quiz.questions.length > 1 ? "" : "disabled"}>Rimuovi</button></div>
      <label class="field">Testo<textarea id="q${i}" rows="2" maxlength="240">${esc(x.q)}</textarea></label>
      ${x.a.map((a, j) => `
        <div class="ansrow">
          <label class="a${j}" title="Segna come corretta"><input type="radio" name="c${i}" value="${j}" ${x.c === j ? "checked" : ""} aria-label="Risposta ${LET[j]} corretta"></label>
          <input type="text" id="a${i}_${j}" maxlength="90" value="${esc(a)}" placeholder="Risposta ${LET[j]}${j > 1 ? " (facoltativa)" : ""}">
        </div>`).join("")}
      <label class="field" style="max-width:220px">Tempo
        <select id="t${i}">${[5, 10, 15, 20, 30, 45, 60, 90, 120].map((s) => `<option value="${s}" ${Number(x.t) === s ? "selected" : ""}>${s} secondi</option>`).join("")}</select>
      </label>
    </div>`;
  const read = () => {
    quiz.title = $("#title").value;
    quiz.theme = $("#theme").value;
    quiz.questions.forEach((x, i) => {
      x.q = $(`#q${i}`).value;
      x.a = x.a.map((_, j) => $(`#a${i}_${j}`).value);
      x.c = Number(app.querySelector(`input[name=c${i}]:checked`)?.value ?? 0);
      x.t = Number($(`#t${i}`).value);
    });
  };
  const draw = () => {
    app.innerHTML = `
      <div class="bar"><button class="btn small light" id="back">← Quiz</button>
        <strong style="font-family:var(--display);font-size:22px">${isNew ? "Nuovo quiz" : "Modifica quiz"}</strong>
        <span class="spacer"></span><button class="btn small light" id="exp">Esporta</button><button class="btn small light" id="save">Salva</button></div>
      <div class="wrap" style="max-width:820px">
        <label class="field">Titolo del quiz<input id="title" maxlength="80" value="${esc(quiz.title)}" placeholder="Es. Serata quiz tra amici"></label>
        <label class="field" style="max-width:360px">Tema grafico<select id="theme">${themeOptions(quiz.theme)}</select></label>
        <p class="muted">Tocca il quadratino colorato per scegliere la risposta corretta. Servono almeno due risposte.</p>
        ${quiz.questions.map(qHtml).join("")}
        <div class="row"><button class="btn" id="add">+ Aggiungi domanda</button><span class="spacer"></span><button class="btn" id="save2">Salva quiz</button></div>
      </div>`;
    $("#back").onclick = () => pickQuiz();
    $("#theme").onchange = (e) => applyTheme(themeName(e.target.value));
    $("#add").onclick = () => { read(); quiz.questions.push({ q: "", a: ["", "", "", ""], c: 0, t: 20 }); draw(); $(`#q${quiz.questions.length - 1}`).focus(); };
    $("#save").onclick = $("#save2").onclick = save;
    $("#exp").onclick = () => { read(); const c = clean(); if (c) exportDialog(c); };
    app.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { read(); quiz.questions.splice(Number(b.dataset.rm), 1); draw(); }));
    app.querySelectorAll("[data-up]").forEach((b) => (b.onclick = () => {
      read(); const i = Number(b.dataset.up); [quiz.questions[i - 1], quiz.questions[i]] = [quiz.questions[i], quiz.questions[i - 1]]; draw();
    }));
  };
  const clean = () => {
    const out = { id: quiz.id, title: quiz.title.trim(), theme: quiz.theme, questions: [] };
    if (!out.title) { toast("Dai un titolo al quiz"); $("#title").focus(); return null; }
    for (let i = 0; i < quiz.questions.length; i++) {
      const x = quiz.questions[i];
      if (!x.q.trim()) { toast(`Scrivi il testo della domanda ${i + 1}`); $(`#q${i}`).focus(); return null; }
      const kept = x.a.map((a, j) => ({ a: a.trim(), j })).filter((o) => o.a);
      if (kept.length < 2) { toast(`La domanda ${i + 1} ha bisogno di almeno due risposte`); return null; }
      const c = kept.findIndex((o) => o.j === x.c);
      if (c < 0) { toast(`La risposta corretta della domanda ${i + 1} è vuota`); return null; }
      out.questions.push({ q: x.q.trim(), a: kept.map((o) => o.a), c, t: x.t });
    }
    return out;
  };
  async function save() {
    read();
    const c = clean(); if (!c) return;
    try { await saveQuiz(cleanQuiz(c, c.id)); toast("Quiz salvato"); pickQuiz(); } catch (e) { toast(fbError(e)); }
  }
  draw();
}

function exportDialog(q) {
  const { id, ...data } = q;
  const text = JSON.stringify(data, null, 2);
  const d = dialog(`<h3>Esporta "${esc(q.title)}"</h3>
    <textarea class="json" readonly id="ej"></textarea>
    <div class="row" style="margin-top:12px"><button class="btn" id="ecp">Copia</button><a class="btn ghost" id="edl" style="text-decoration:none;display:inline-flex;align-items:center">Scarica .json</a><span class="spacer"></span><button class="btn ghost" id="eno">Chiudi</button></div>`);
  d.querySelector("#ej").value = text;
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = d.querySelector("#edl"); a.href = url; a.download = (q.title || "quiz").replace(/[^\w-]+/g, "_") + ".json";
  d.addEventListener("close", () => URL.revokeObjectURL(url));
  d.querySelector("#ecp").onclick = async () => {
    try { await navigator.clipboard.writeText(text); toast("Copiato"); } catch { d.querySelector("#ej").select(); toast("Seleziona e copia a mano"); }
  };
  d.querySelector("#eno").onclick = () => d.close();
}

/* ======================================================
 * HOST: partita
 * games/<pin>         : { host, title, createdAt, theme, state, scores, players, answers, kicked }
 * hostdata/<pin>/quiz : il quiz con le soluzioni, leggibile solo dall'host
 * ==================================================== */
async function resumable() {
  const pin = ls.get("bubiz.hostGame");
  if (!pin) return null;
  try {
    const u = await me();
    const s = await F.get(R(`games/${pin}`));
    const g = s.val();
    if (!g || g.host !== u.uid || !g.state || g.state.phase === "end") { ls.del("bubiz.hostGame"); return null; }
    return { pin, title: g.title };
  } catch { return null; }
}
async function deleteGame(pin) {
  try { await F.remove(R(`hostdata/${pin}`)); await F.remove(R(`games/${pin}`)); } catch {}
  if (ls.get("bubiz.hostGame") === pin) ls.del("bubiz.hostGame");
}

async function createGame(quiz) {
  const u = await me();
  const old = ls.get("bubiz.hostGame"); if (old) await deleteGame(old);
  for (let attempt = 0; attempt < 8; attempt++) {
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    const tx = await F.runTransaction(R(`games/${pin}`), (cur) => cur === null
      ? { host: u.uid, title: quiz.title, createdAt: now(), theme: themeName(quiz.theme), state: { phase: "lobby", total: quiz.questions.length } }
      : undefined, { applyLocally: false });
    if (tx.committed) {
      await F.set(R(`hostdata/${pin}`), { quiz: cleanQuiz(quiz, quiz.id || "q") });
      ls.set("bubiz.hostGame", pin);
      return pin;
    }
  }
  throw new Error("Nessun PIN libero, riprova");
}

async function hostGame(quiz, resumePin) {
  leave();
  const T = track();
  app.innerHTML = `<section class="screen center hero"><div class="spinner"></div><p>${resumePin ? "Riprendo la partita…" : "Creo la partita…"}</p></section>`;
  let pin, g;
  try {
    if (resumePin) {
      pin = resumePin;
      quiz = (await F.get(R(`hostdata/${pin}/quiz`))).val();
      g = (await F.get(R(`games/${pin}`))).val();
      if (!quiz || !g) throw new Error("Partita non trovata");
    } else {
      pin = await createGame(quiz);
      g = (await F.get(R(`games/${pin}`))).val();
    }
  } catch (e) {
    if (!T.alive()) return;
    app.innerHTML = `<section class="screen center hero"><h2>Non riesco a creare la partita</h2>
      <p class="muted">${esc(fbError(e))}. Controlla la connessione e riprova.</p>
      <div class="row"><button class="btn light" id="retry">Riprova</button><button class="btn ghost" id="home">Indietro</button></div></section>`;
    $("#retry").onclick = () => hostGame(quiz, resumePin); $("#home").onclick = pickQuiz;
    return;
  }
  if (!T.alive()) return;

  const G = `games/${pin}`;
  const S = {
    state: g.state, theme: g.theme || themeName(quiz.theme),
    players: {}, scores: g.scores || {}, answers: {},
    auto: ls.get("bubiz.auto", true), tick: null, adv: null, stopLbl: null, ansOff: null
  };
  applyTheme(S.theme);
  const q = () => quiz.questions[S.state.qi];
  const online = () => Object.entries(S.players).filter(([, p]) => p && p.online !== false);
  const ranked = () => Object.entries(S.players).map(([id, p]) => ({ id, name: p.name, ...(S.scores[id] || { score: 0, gain: 0, streak: 0 }) }))
    .sort((a, b) => (b.score || 0) - (a.score || 0) || a.name.localeCompare(b.name));
  const write = (patch) => F.update(R(G), patch).catch((e) => toast(fbError(e)));

  T.add(F.onValue(R(`${G}/players`), (s) => { S.players = s.val() || {}; refresh(); }));
  T.add(() => { clearInterval(S.tick); clearTimeout(S.adv); S.stopLbl?.(); S.ansOff?.(); });

  function listenAnswers() {
    S.ansOff?.(); S.answers = {};
    S.ansOff = F.onValue(R(`${G}/answers/${S.state.qk}`), (s) => {
      S.answers = s.val() || {};
      refresh();
      if (S.state.phase === "question") {
        const on = online();
        if (on.length && on.every(([id]) => S.answers[id])) reveal();
      }
    });
  }

  function startQuestion(i) {
    const x = quiz.questions[i];
    S.state = { phase: "question", qi: i, qk: "q" + i, total: quiz.questions.length, q: x.q, a: x.a, t: x.t, qStart: now() };
    write({ state: S.state });
    listenAnswers();
    render();
  }
  function runTimer() {
    clearInterval(S.tick);
    S.tick = setInterval(() => {
      const left = Math.ceil((S.state.qStart + q().t * 1000 - now()) / 1000);
      const el = $("#timer"); if (el) el.textContent = Math.max(0, left);
      if (left <= 0) reveal();
    }, 200);
  }
  function reveal() {
    if (S.state.phase !== "question") return;
    clearInterval(S.tick);
    const x = q(), lim = x.t * 1000;
    const counts = x.a.map(() => 0);
    const scores = { ...S.scores };
    for (const [id, p] of Object.entries(S.players)) {
      const prev = scores[id] || { score: 0, streak: 0 };
      const a = S.answers[id];
      const ms = a ? a.at - S.state.qStart : Infinity;
      const valid = a && Number.isInteger(a.c) && a.c >= 0 && a.c < x.a.length && ms <= lim + 1500;
      if (valid) counts[a.c]++;
      const ok = valid && a.c === x.c;
      const streak = ok ? (prev.streak || 0) + 1 : 0;
      // fino a 1000 punti in base alla velocità + 100 per ogni risposta giusta consecutiva (max +500)
      const gain = ok ? Math.round(1000 * (1 - Math.max(0, Math.min(ms, lim)) / lim / 2)) + Math.min(streak - 1, 5) * 100 : 0;
      scores[id] = { name: p.name, score: (prev.score || 0) + gain, gain, streak, ok: !!ok, answered: !!valid, qk: S.state.qk };
    }
    // posizione e distanza da chi precede
    const order = Object.entries(scores).sort((a, b) => b[1].score - a[1].score || a[1].name.localeCompare(b[1].name));
    order.forEach(([, sc], i) => { sc.rank = i + 1; sc.behind = i ? { name: order[i - 1][1].name, by: order[i - 1][1].score - sc.score } : null; });
    S.scores = scores;
    S.state = { ...S.state, phase: "reveal", c: x.c, correct: x.a[x.c], counts };
    write({ state: S.state, scores });
    render();
  }
  function next() {
    clearTimeout(S.adv); S.stopLbl?.();
    const ph = S.state.phase;
    if (ph === "lobby") { if (!online().length) return toast("Aspetta almeno un giocatore"); startQuestion(0); }
    else if (ph === "question") reveal();
    else if (ph === "reveal") {
      const top = ranked().slice(0, 5).map((p) => ({ name: p.name, score: p.score || 0, gain: p.gain || 0 }));
      S.state = { phase: "board", qi: S.state.qi, qk: S.state.qk, total: quiz.questions.length, top };
      write({ state: S.state }); render();
    } else if (ph === "board") {
      if (S.state.qi + 1 < quiz.questions.length) startQuestion(S.state.qi + 1);
      else {
        const top = ranked().slice(0, 10).map((p) => ({ name: p.name, score: p.score || 0 }));
        S.state = { phase: "end", total: quiz.questions.length, top, n: Object.keys(S.players).length };
        write({ state: S.state }); ls.del("bubiz.hostGame"); render();
      }
    }
  }
  function setTheme(t) {
    S.theme = t; applyTheme(t); write({ theme: t });
    app.querySelectorAll("[data-theme]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.theme === t)));
  }
  function kick(id) {
    const p = S.players[id]; if (!p) return;
    confirmDialog(`Rimuovere ${p.name}?`, "Rimuovi", () => write({ [`kicked/${id}`]: true, [`players/${id}`]: null, [`scores/${id}`]: null }));
  }

  const AUTO_MS = 5000;
  function schedule() {
    clearTimeout(S.adv); S.stopLbl?.();
    if (!S.auto || (S.state.phase !== "reveal" && S.state.phase !== "board")) return;
    const ph = S.state.phase, qi = S.state.qi, end = Date.now() + AUTO_MS;
    const lbl = $("#next"), base = lbl ? lbl.textContent : "";
    const tickLbl = () => { if (lbl) lbl.textContent = `${base} (${Math.max(0, Math.ceil((end - Date.now()) / 1000))})`; };
    tickLbl();
    const iv = setInterval(tickLbl, 250);
    S.stopLbl = () => clearInterval(iv);
    S.adv = setTimeout(() => { clearInterval(iv); if (T.alive() && S.state.phase === ph && S.state.qi === qi) next(); }, AUTO_MS);
  }

  function joinUrl() {
    const u = new URL(location.href); u.search = ""; u.hash = "";
    u.searchParams.set("pin", pin);
    if (EMU) u.searchParams.set("emu", EMU);
    return u.toString();
  }
  function qrSvg(text) {
    try { const qr = window.qrcode(0, "M"); qr.addData(text); qr.make(); return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }
    catch { return ""; }
  }
  const bar = (extra = "") => `<div class="bar"><span class="pin">PIN <b>${esc(pin)}</b></span><span class="spacer"></span>${extra}
    <button class="btn small light" id="quit">Esci</button></div>`;
  function bindBar() {
    const b = $("#quit");
    if (b) b.onclick = () => S.state.phase === "end" ? pickQuiz()
      : confirmDialog("Terminare la partita per tutti?", "Termina", async () => { await deleteGame(pin); pickQuiz(); });
    const n = $("#next"); if (n) n.onclick = next;
  }

  function refresh() {
    if (S.state.phase === "lobby") {
      const box = $("#players"); if (!box) return;
      const ps = Object.entries(S.players);
      $("#pcount").textContent = ps.length;
      box.innerHTML = ps.length ? ps.map(([id, p]) => `<button class="chip ${p.online === false ? "off" : ""}" data-kick="${esc(id)}" title="Tocca per rimuovere">${esc(p.name)}</button>`).join("")
        : `<p class="muted">In attesa dei giocatori…</p>`;
      box.querySelectorAll("[data-kick]").forEach((b) => (b.onclick = () => kick(b.dataset.kick)));
      $("#next").disabled = !online().length;
    } else if (S.state.phase === "question") {
      const el = $("#answered"); if (el) el.textContent = Object.keys(S.answers).length;
    }
  }

  function render() {
    if (!T.alive()) return;
    const st = S.state, x = st.qi !== undefined ? quiz.questions[st.qi] : null;
    if (st.phase === "lobby") {
      const url = joinUrl();
      app.innerHTML = `<section class="screen hero">
        ${bar(`<button class="btn small light" id="next">Inizia</button>`)}
        <div class="wrap">
          <div class="lobby-top">
            <div>
              <p style="font-size:20px;margin:0">Vai su <strong style="overflow-wrap:anywhere">${esc(url.split("?")[0])}</strong> e inserisci il PIN</p>
              <div class="bigpin">${esc(pin.slice(0, 3))} ${esc(pin.slice(3))}</div>
              <p class="muted" style="margin-top:8px">${esc(quiz.title)} · ${quiz.questions.length} domande</p>
              <div class="row" style="margin-top:4px"><button class="btn small ghost" id="copy">Copia link di invito</button>
                <label class="row" style="gap:8px;font-weight:600;cursor:pointer"><input type="checkbox" id="auto" style="width:22px;height:22px" ${S.auto ? "checked" : ""}>Avanza da solo dopo ogni domanda</label></div>
              <div class="themes" role="group" aria-label="Tema grafico">${Object.entries(THEMES).map(([k, t]) =>
                `<button data-theme="${k}" aria-pressed="${k === S.theme}">${esc(t.label)}</button>`).join("")}</div>
            </div>
            <div class="qr" aria-label="Codice QR per entrare">${qrSvg(url)}</div>
          </div>
          <h2 style="margin-top:28px">Giocatori: <span id="pcount">0</span></h2>
          <div class="players" id="players"></div>
        </div></section>`;
      $("#auto").onchange = (e) => { S.auto = e.target.checked; ls.set("bubiz.auto", S.auto); };
      $("#copy").onclick = async () => { try { await navigator.clipboard.writeText(url); toast("Link copiato"); } catch { toast(url); } };
      app.querySelectorAll("[data-theme]").forEach((b) => (b.onclick = () => setTheme(b.dataset.theme)));
      bindBar(); refresh();
    } else if (st.phase === "question") {
      const left = Math.max(0, Math.ceil((st.qStart + x.t * 1000 - now()) / 1000));
      app.innerHTML = `<section class="screen">
        ${bar(`<span>Domanda ${st.qi + 1} di ${quiz.questions.length}</span><button class="btn small light" id="next">Salta</button>`)}
        <div class="wrap" style="flex:1;display:flex;flex-direction:column">
          <h2 class="qtext">${esc(x.q)}</h2>
          <div class="qmid"><div class="timer" id="timer" aria-label="Secondi rimasti">${left}</div>
            <div class="count"><b id="answered">0</b>risposte</div></div>
          <div class="answers" style="margin-top:auto">${x.a.map((a, i) => `<div class="ans a${i}">${sym(i)}<span>${esc(a)}</span></div>`).join("")}</div>
        </div></section>`;
      bindBar(); refresh(); runTimer();
    } else if (st.phase === "reveal") {
      const counts = st.counts || x.a.map(() => 0);
      const max = Math.max(1, ...counts);
      app.innerHTML = `<section class="screen">
        ${bar(`<span>Domanda ${st.qi + 1} di ${quiz.questions.length}</span><button class="btn small light" id="next">Classifica</button>`)}
        <div class="wrap" style="flex:1;display:flex;flex-direction:column">
          <h2 class="qtext">${esc(x.q)}</h2>
          <div class="dist" style="grid-template-columns:repeat(${x.a.length},minmax(0,1fr))">${counts.map((c, i) => `
            <div class="col"><span>${c}${i === x.c ? " ✓" : ""}</span><div class="b a${i}" style="height:${(c / max) * 85 + 4}%;${i === x.c ? "" : "opacity:.35"}"></div></div>`).join("")}</div>
          <div class="answers" style="margin-top:auto">${x.a.map((a, i) => `<div class="ans a${i} ${i === x.c ? "" : "dim"}">${sym(i)}<span>${esc(a)}</span>${i === x.c ? '<span class="n">✓</span>' : ""}</div>`).join("")}</div>
        </div></section>`;
      bindBar(); schedule();
    } else if (st.phase === "board") {
      const last = st.qi + 1 >= quiz.questions.length;
      const top = st.top || [];
      app.innerHTML = `<section class="screen hero">
        ${bar(`<button class="btn small light" id="next">${last ? "Risultati finali" : "Prossima domanda"}</button>`)}
        <div class="wrap"><h2 style="text-align:center">Classifica</h2>
          <ol class="board">${top.map((p, i) => `<li style="color:var(--ink);animation-delay:${i * 80}ms"><span class="pos">${i + 1}</span><span>${esc(p.name)}</span>
            <span class="sc">${p.score}${p.gain ? `<span class="gain">+${p.gain}</span>` : ""}</span></li>`).join("") || `<li style="color:var(--ink)">Nessun giocatore</li>`}</ol>
        </div></section>`;
      bindBar(); schedule();
    } else if (st.phase === "end") {
      const r = st.top || [];
      const stp = (p, n) => p ? `<div class="st p${n}"><span class="nm">${esc(p.name)}</span><span>${p.score}</span><div class="blk">${n}</div></div>` : `<div></div>`;
      app.innerHTML = `<section class="screen hero">
        ${bar(`<button class="btn small light" id="again">Gioca ancora</button>`)}
        <div class="wrap"><h2 style="text-align:center">Podio</h2>
          <div class="podium">${stp(r[1], 2)}${stp(r[0], 1)}${stp(r[2], 3)}</div>
          ${r.length > 3 ? `<ol class="board" start="4">${r.slice(3, 10).map((p, i) => `<li style="color:var(--ink)"><span class="pos">${i + 4}</span><span>${esc(p.name)}</span><span class="sc">${p.score}</span></li>`).join("")}</ol>` : ""}
        </div></section>`;
      bindBar();
      $("#again").onclick = () => pickQuiz();
    }
  }

  // ripresa: se eravamo in una domanda, riascolta le risposte
  if (S.state.phase === "question") listenAnswers();
  render();

  const onKey = (e) => {
    if (!T.alive() || document.querySelector("dialog[open]")) return;
    if ((e.key === " " || e.key === "Enter" || e.key === "ArrowRight") && e.target === document.body) { e.preventDefault(); next(); }
  };
  document.addEventListener("keydown", onKey);
  T.add(() => document.removeEventListener("keydown", onKey));
}

/* ======================================================
 * GIOCATORE
 * ==================================================== */
function joinForm(err) {
  leave();
  if (!db) return setupNeeded();
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem("bubiz.player")) || {}; } catch { return {}; } })();
  const pin = (params.get("pin") || saved.pin || "").replace(/\D/g, "").slice(0, 6);
  app.innerHTML = `
    <section class="screen center hero">
      ${logo("clamp(36px,8vw,64px)")}
      <form class="panel" id="jf" autocomplete="off">
        <input id="pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="PIN di gioco" value="${esc(pin)}" aria-label="PIN di gioco">
        <input id="nick" maxlength="20" placeholder="Il tuo nome" value="${esc(saved.name || "")}" aria-label="Il tuo nome">
        <button class="btn big" type="submit">Entra</button>
        ${err ? `<p style="color:var(--ko);font-weight:600;margin:12px 0 0">${esc(err)}</p>` : ""}
      </form>
      <button class="btn ghost" id="back" style="margin-top:18px">← Home</button>
    </section>`;
  $("#back").onclick = () => { history.replaceState(null, "", location.pathname + (EMU ? `?emu=${EMU}` : "")); home(); };
  (pin.length === 6 ? $("#nick") : $("#pin")).focus();
  $("#jf").onsubmit = (e) => {
    e.preventDefault();
    const p = $("#pin").value.replace(/\D/g, "");
    const n = $("#nick").value.replace(/\s+/g, " ").trim();
    if (p.length !== 6) return toast("Il PIN ha 6 cifre");
    if (!n) return toast("Scrivi il tuo nome");
    try { sessionStorage.setItem("bubiz.player", JSON.stringify({ pin: p, name: n })); } catch {}
    play(p, n);
  };
}

async function play(pin, name) {
  leave();
  const T = track();
  const G = `games/${pin}`;
  const wait = (title, sub = "") => {
    app.innerHTML = `<section class="screen center hero"><h2>${esc(title)}</h2><div class="spinner"></div><p class="muted">${esc(sub)}</p></section>`;
  };
  wait("Mi collego…", `PIN ${pin}`);
  let u, g;
  try {
    u = await me();
    g = (await F.get(R(G))).val();
  } catch (e) { if (T.alive()) joinForm(fbError(e)); return; }
  if (!T.alive()) return;
  if (!g || !g.state) return joinForm("Nessuna partita con questo PIN");
  const mine = g.players && g.players[u.uid];
  if (!mine) {
    if (g.kicked && g.kicked[u.uid]) return joinForm("Sei stato rimosso da questa partita");
    if (g.state.phase === "end") return joinForm("La partita è finita");
    const taken = Object.values(g.players || {}).some((p) => p.name.toLowerCase() === name.toLowerCase());
    if (taken) return joinForm("Questo nome è già preso, scegline un altro");
  }
  const meRef = R(`${G}/players/${u.uid}`);
  try {
    await F.set(meRef, { name: mine ? mine.name : name, online: true, joinedAt: now() });
    await F.onDisconnect(meRef).update({ online: false });
  } catch (e) { return joinForm(fbError(e)); }
  T.add(() => { F.update(meRef, { online: false }).catch(() => {}); });

  const P = { name: mine ? mine.name : name, state: null, score: null, chosen: {}, timer: null, joined: true };
  T.add(() => clearInterval(P.timer));

  T.add(F.onValue(R(`${G}/theme`), (s) => applyTheme(themeName(s.val()))));
  T.add(F.onValue(R(`${G}/state`), (s) => {
    const st = s.val();
    if (!st) { leave(); joinForm("La partita è stata chiusa dall'host"); return; }
    P.state = st; draw();
  }));
  T.add(F.onValue(R(`${G}/scores/${u.uid}`), (s) => { P.score = s.val(); if (P.state && P.state.phase === "reveal") draw(); }));
  T.add(F.onValue(meRef, (s) => {
    if (!s.exists() && P.joined) {
      F.get(R(`${G}/kicked/${u.uid}`)).then((k) => { if (k.exists() && T.alive()) { leave(); joinForm("Sei stato rimosso dalla partita"); } }).catch(() => {});
    }
  }));

  const status = (extra = "") => `<div class="status"><span>${esc(P.name)}</span>${extra}<span>${(P.score && P.score.score) || 0} punti</span></div>`;
  async function answer(qk, c) {
    if (P.chosen[qk] !== undefined) return;
    P.chosen[qk] = c; answeredView(c);
    try { await F.set(R(`${G}/answers/${qk}/${u.uid}`), { c, at: F.serverTimestamp() }); }
    catch (e) { toast(/PERMISSION/i.test(String(e.code || e.message)) ? "Tempo scaduto" : fbError(e)); }
  }
  function answeredView(i) {
    clearInterval(P.timer);
    app.innerHTML = `<section class="screen">${status()}
      <div class="result wait"><div class="ans a${i}" style="width:120px;height:120px;justify-content:center">${sym(i)}</div>
        <h2 style="margin-top:16px">Risposta inviata</h2><p>Vediamo se è giusta…</p><div class="spinner"></div></div></section>`;
  }
  async function draw() {
    if (!T.alive()) return;
    clearInterval(P.timer);
    const st = P.state;
    if (st.phase === "lobby") {
      app.innerHTML = `<section class="screen center hero"><h2>Ci sei, ${esc(P.name)}!</h2>
        <p class="muted">Guarda lo schermo dell'host: la partita inizia a breve.</p><div class="spinner"></div></section>`;
    } else if (st.phase === "question") {
      if (P.chosen[st.qk] === undefined) {
        // dopo un ricaricamento controlla se avevo già risposto
        const prev = (await F.get(R(`${G}/answers/${st.qk}/${u.uid}`)).catch(() => null))?.val();
        if (prev) P.chosen[st.qk] = prev.c;
        if (!T.alive() || P.state !== st) return;
      }
      if (P.chosen[st.qk] !== undefined) return answeredView(P.chosen[st.qk]);
      const end = st.qStart + st.t * 1000;
      const secs = () => Math.max(0, Math.ceil((end - now()) / 1000));
      app.innerHTML = `<section class="screen">${status(`<span>${st.qi + 1}/${st.total} · <span id="pt">${secs()}</span>s</span>`)}
        <p style="text-align:center;font-weight:600;margin:12px 16px 0">${esc(st.q)}</p>
        <div class="pad ${st.a.length === 2 ? "n2" : ""}">${st.a.map((a, i) => `<button class="ans a${i}" data-c="${i}">${sym(i)}<span>${esc(a)}</span></button>`).join("")}</div></section>`;
      app.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => answer(st.qk, Number(b.dataset.c))));
      P.timer = setInterval(() => {
        const s = secs(); const el = $("#pt"); if (el) el.textContent = s;
        if (s <= 0) { clearInterval(P.timer); app.querySelectorAll("[data-c]").forEach((b) => (b.disabled = true)); }
      }, 250);
    } else if (st.phase === "reveal" || st.phase === "board") {
      const m = P.score;
      if (!m || m.qk !== st.qk) {
        app.innerHTML = `<section class="screen">${status()}<div class="result wait"><h2>Risultati in arrivo…</h2><div class="spinner"></div></div></section>`;
        return;
      }
      const cls = m.ok ? "ok" : "ko";
      const head = !m.answered ? "Tempo scaduto" : m.ok ? "Corretto!" : "Sbagliato";
      app.innerHTML = `<section class="screen">${status()}
        <div class="result ${cls}"><h1>${head}</h1>
          ${m.ok ? `<div class="pts">+${m.gain}</div>${m.streak > 1 ? `<p>Serie di ${m.streak} risposte giuste</p>` : ""}` : `<p>La risposta giusta era: <strong>${esc(st.correct ?? "")}</strong></p>`}
          <p style="font-size:20px;font-weight:700">Sei ${m.rank}°</p>
          ${m.behind ? `<p>A ${m.behind.by} punti da ${esc(m.behind.name)}</p>` : `<p>Sei in testa!</p>`}
        </div></section>`;
      if (st.phase === "board" && !st.correct) {
        // in classifica non serve ripetere la soluzione
        const p = app.querySelector(".result p"); if (p && !m.ok) p.remove();
      }
    } else if (st.phase === "end") {
      const pos = (P.score && P.score.rank) || "–";
      app.innerHTML = `<section class="screen center hero"><h2>Partita finita</h2>
        <div class="bigpin" style="font-size:clamp(64px,20vw,120px)">${esc(pos)}°</div>
        <p style="font-size:20px">su ${esc(st.n || "")} giocatori · ${(P.score && P.score.score) || 0} punti</p>
        <button class="btn light" id="home" style="margin-top:20px">Torna alla home</button></section>`;
      $("#home").onclick = () => { history.replaceState(null, "", location.pathname + (EMU ? `?emu=${EMU}` : "")); home(); };
    }
  }
}

/* ---------- avvio ---------- */
if (params.get("pin")) joinForm(); else home();
