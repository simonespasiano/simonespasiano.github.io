/* Bubiz: quiz multigiocatore in tempo reale, tutto nel browser.
 * L'host apre una "stanza" PeerJS con id = PREFIX + PIN; i giocatori si collegano
 * direttamente al browser dell'host (WebRTC). Nessun server applicativo. */
(() => {
  "use strict";

  const PREFIX = "bubiz-v1-";
  const STORE = "bubiz.quizzes.v1";
  const app = document.getElementById("app");
  const params = new URLSearchParams(location.search);

  // Opzioni PeerJS: di default il server di segnalazione gratuito di PeerJS.
  // Per test locali: ?peerhost=localhost&peerport=9000&peerpath=/
  function peerOptions() {
    const o = { debug: 1 };
    if (params.get("peerhost")) {
      o.host = params.get("peerhost");
      o.port = Number(params.get("peerport") || 443);
      o.path = params.get("peerpath") || "/";
      o.secure = params.get("peersecure") !== "0";
    }
    return o;
  }

  /* ---------- utilità ---------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (sel) => app.querySelector(sel);
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  let toastT;
  function toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove("on"), 2800);
  }
  const SYMS = [
    '<svg viewBox="0 0 40 40" aria-hidden="true"><polygon points="20,2 25,15 39,15 28,24 32,38 20,30 8,38 12,24 1,15 15,15"/></svg>',
    '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 36 5 21A8 8 0 0 1 20 9a8 8 0 0 1 15 12Z"/></svg>',
    '<svg viewBox="0 0 40 40" aria-hidden="true"><polygon points="20,2 36,11 36,29 20,38 4,29 4,11"/></svg>',
    '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M26 4a16 16 0 1 0 10 24A13 13 0 1 1 26 4Z"/></svg>'
  ];
  const LET = ["A", "B", "C", "D"];
  const sym = (i) => `<span class="sym">${SYMS[i]}</span>`;

  function loadQuizzes() {
    try { return JSON.parse(localStorage.getItem(STORE)) || []; } catch { return []; }
  }
  function saveQuizzes(list) {
    try { localStorage.setItem(STORE, JSON.stringify(list)); return true; }
    catch { toast("Impossibile salvare in questo browser"); return false; }
  }
  function validQuiz(q) {
    if (!q || typeof q.title !== "string" || !Array.isArray(q.questions) || !q.questions.length) return false;
    return q.questions.every((x) => x && typeof x.q === "string" && x.q.trim() && Array.isArray(x.a) &&
      x.a.length >= 2 && x.a.length <= 4 && x.a.every((s) => typeof s === "string" && s.trim()) &&
      Number.isInteger(x.c) && x.c >= 0 && x.c < x.a.length && Number(x.t) >= 5 && Number(x.t) <= 240);
  }

  let cleanup = null; // chiude la sessione corrente (peer, timer)
  function leave() {
    if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  }

  /* ======================================================
   * HOME
   * ==================================================== */
  function home() {
    leave();
    app.innerHTML = `
      <section class="screen center hero">
        <h1 class="logo">Bu<span>biz</span></h1>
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
   * HOST: scelta ed editor dei quiz
   * ==================================================== */
  function pickQuiz() {
    leave();
    const mine = loadQuizzes();
    const card = (q, own) => `
      <article class="card quiz">
        <span class="tag">${own ? "Il mio quiz" : "Esempio"}</span>
        <h3>${esc(q.title)}</h3>
        <p class="muted">${q.questions.length} domande</p>
        <div class="row">
          <button class="btn small" data-play="${esc(q.id)}">Gioca</button>
          ${own ? `<button class="btn small ghost" data-edit="${esc(q.id)}">Modifica</button>
                   <button class="btn small ghost" data-del="${esc(q.id)}" aria-label="Elimina">Elimina</button>`
                : `<button class="btn small ghost" data-copy="${esc(q.id)}">Duplica e modifica</button>`}
        </div>
      </article>`;
    app.innerHTML = `
      <div class="bar"><button class="btn small light" id="back">← Indietro</button><strong style="font-family:var(--display);font-size:22px">Scegli un quiz</strong></div>
      <div class="wrap">
        <div class="row" style="margin-bottom:16px">
          <button class="btn" id="new">+ Nuovo quiz</button>
          <button class="btn ghost" id="imp">Importa JSON</button>
        </div>
        ${mine.length ? `<h2>I miei quiz</h2><div class="quizlist">${mine.map((q) => card(q, true)).join("")}</div>` : ""}
        <h2 style="margin-top:24px">Quiz di esempio</h2>
        <div class="quizlist">${window.SAMPLE_QUIZZES.map((q) => card(q, false)).join("")}</div>
        <p class="muted" style="margin-top:24px;font-size:14px">I tuoi quiz sono salvati in questo browser. Usa "Esporta" nell'editor per copiarli su un altro dispositivo.</p>
      </div>`;
    const all = [...mine, ...window.SAMPLE_QUIZZES];
    const find = (id) => all.find((q) => q.id === id);
    $("#back").onclick = home;
    $("#new").onclick = () => editor({ id: uid(), title: "", questions: [{ q: "", a: ["", "", "", ""], c: 0, t: 20 }] }, true);
    $("#imp").onclick = importDialog;
    app.querySelectorAll("[data-play]").forEach((b) => (b.onclick = () => hostGame(find(b.dataset.play))));
    app.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => editor(structuredClone(find(b.dataset.edit)), false)));
    app.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = () => {
      const c = structuredClone(find(b.dataset.copy)); c.id = uid(); c.title += " (copia)"; editor(c, true);
    }));
    app.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => {
      const q = find(b.dataset.del);
      confirmDialog(`Eliminare "${q.title}"?`, "Elimina", () => {
        saveQuizzes(loadQuizzes().filter((x) => x.id !== q.id)); pickQuiz();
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
    d.querySelector("#if").onchange = async (e) => {
      const f = e.target.files[0]; if (f) d.querySelector("#ij").value = await f.text();
    };
    d.querySelector("#ino").onclick = () => d.close();
    d.querySelector("#iok").onclick = () => {
      let q;
      try { q = JSON.parse(d.querySelector("#ij").value); } catch { return toast("JSON non valido"); }
      if (!validQuiz(q)) return toast("Il quiz non ha il formato giusto");
      q.id = uid();
      q.questions = q.questions.map((x) => ({ q: x.q, a: x.a, c: x.c, t: Number(x.t) }));
      if (saveQuizzes([...loadQuizzes(), q])) { d.close(); toast("Quiz importato"); pickQuiz(); }
    };
  }

  function editor(quiz, isNew) {
    leave();
    // ogni domanda in modifica ha sempre 4 caselle; quelle vuote vengono scartate al salvataggio
    quiz.questions.forEach((x) => { while (x.a.length < 4) x.a.push(""); });
    const qHtml = (x, i) => `
      <div class="card qedit" data-i="${i}">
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
          <p class="muted">Tocca il quadratino colorato per scegliere la risposta corretta. Servono almeno due risposte.</p>
          ${quiz.questions.map(qHtml).join("")}
          <div class="row"><button class="btn" id="add">+ Aggiungi domanda</button><span class="spacer"></span><button class="btn" id="save2">Salva quiz</button></div>
        </div>`;
      $("#back").onclick = () => pickQuiz();
      $("#add").onclick = () => { read(); quiz.questions.push({ q: "", a: ["", "", "", ""], c: 0, t: 20 }); draw(); $(`#q${quiz.questions.length - 1}`).focus(); };
      $("#save").onclick = $("#save2").onclick = save;
      $("#exp").onclick = () => { read(); const c = clean(); if (c) exportDialog(c); };
      app.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { read(); quiz.questions.splice(Number(b.dataset.rm), 1); draw(); }));
      app.querySelectorAll("[data-up]").forEach((b) => (b.onclick = () => {
        read(); const i = Number(b.dataset.up); [quiz.questions[i - 1], quiz.questions[i]] = [quiz.questions[i], quiz.questions[i - 1]]; draw();
      }));
    };
    // restituisce il quiz pulito (risposte vuote tolte) o null con un messaggio
    const clean = () => {
      const out = { id: quiz.id, title: quiz.title.trim(), questions: [] };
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
    function save() {
      read();
      const c = clean(); if (!c) return;
      const list = loadQuizzes();
      const at = list.findIndex((q) => q.id === c.id);
      if (at >= 0) list[at] = c; else list.push(c);
      if (saveQuizzes(list)) { toast("Quiz salvato"); pickQuiz(); }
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
   * ==================================================== */
  function hostGame(quiz) {
    leave();
    const S = {
      quiz, pin: "", peer: null, players: new Map(), // pid -> {pid,name,score,conn,online,ans,gain,streak}
      phase: "connecting", qi: -1, qStart: 0, tick: null, ended: false
    };
    let alive = true;
    cleanup = () => { alive = false; clearInterval(S.tick); S.players.forEach((p) => p.conn?.close()); S.peer?.destroy(); };

    app.innerHTML = `<section class="screen center hero"><div class="spinner"></div><p>Creo la stanza…</p></section>`;

    const newPin = () => String(Math.floor(100000 + Math.random() * 900000));
    let attempts = 0;
    function open() {
      S.pin = newPin();
      const peer = new Peer(PREFIX + S.pin, peerOptions());
      S.peer = peer;
      peer.on("open", () => { if (!alive) return; S.phase = "lobby"; render(); });
      peer.on("connection", (conn) => onConn(conn));
      peer.on("disconnected", () => { if (alive && !peer.destroyed) setTimeout(() => !peer.destroyed && peer.reconnect(), 1500); });
      peer.on("error", (err) => {
        if (!alive) return;
        if (err.type === "unavailable-id" && attempts++ < 5) { peer.destroy(); open(); return; }
        if (S.phase === "connecting") {
          app.innerHTML = `<section class="screen center hero"><h2>Non riesco a creare la stanza</h2>
            <p class="muted">${esc(err.type || err.message || "Errore di rete")}. Controlla la connessione e riprova.</p>
            <div class="row"><button class="btn light" id="retry">Riprova</button><button class="btn ghost" id="home">Home</button></div></section>`;
          $("#retry").onclick = () => hostGame(quiz); $("#home").onclick = home;
        } else if (err.type === "network" || err.type === "server-error") {
          toast("Connessione al server di segnalazione persa: i giocatori collegati continuano a giocare");
        }
      });
    }
    open();

    const list = () => [...S.players.values()];
    const ranked = () => list().sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    const send = (p, msg) => { if (p.conn && p.conn.open) { try { p.conn.send(msg); } catch {} } };
    const q = () => S.quiz.questions[S.qi];

    function stateFor(p) {
      if (S.phase === "lobby") return { t: "lobby", name: p.name };
      if (S.phase === "question") {
        const x = q();
        const left = Math.max(0, x.t * 1000 - (Date.now() - S.qStart));
        return { t: "question", qi: S.qi, total: S.quiz.questions.length, n: x.a.length, a: x.a, q: x.q, ms: left, answered: !!p.ans };
      }
      if (S.phase === "reveal" || S.phase === "board") return resultFor(p);
      if (S.phase === "end") return endFor(p);
      return { t: "lobby", name: p.name };
    }
    function resultFor(p) {
      const r = ranked(); const pos = r.indexOf(p) + 1;
      const ahead = pos > 1 ? r[pos - 2] : null;
      return { t: "result", qi: S.qi, ok: !!(p.ans && p.ans.ok), answered: !!p.ans, gain: p.gain || 0, score: p.score, rank: pos,
        behind: ahead ? { name: ahead.name, by: ahead.score - p.score } : null, streak: p.streak, correct: q().a[q().c] };
    }
    function endFor(p) { const pos = ranked().indexOf(p) + 1; return { t: "end", rank: pos, of: S.players.size, score: p.score }; }

    function onConn(conn) {
      let pid = null;
      conn.on("data", (m) => {
        if (!alive || !m || typeof m !== "object") return;
        if (m.t === "join") {
          const name = String(m.name || "").replace(/\s+/g, " ").trim().slice(0, 20);
          const id = String(m.pid || "").slice(0, 40);
          if (!name || !id) return conn.send({ t: "error", msg: "Nome non valido" });
          let p = S.players.get(id);
          if (!p) {
            if (S.phase === "end") return conn.send({ t: "error", msg: "La partita è finita" });
            if (list().some((o) => o.name.toLowerCase() === name.toLowerCase())) return conn.send({ t: "error", msg: "Questo nome è già preso, scegline un altro" });
            if (S.players.size >= 100) return conn.send({ t: "error", msg: "La stanza è piena" });
            p = { pid: id, name, score: 0, streak: 0, ans: null, gain: 0 };
            S.players.set(id, p);
          }
          if (p.conn && p.conn !== conn) { try { p.conn.close(); } catch {} }
          p.conn = conn; p.online = true; pid = id;
          send(p, { t: "welcome", name: p.name, pin: S.pin, title: S.quiz.title });
          send(p, stateFor(p));
          refresh();
        } else if (m.t === "answer" && pid) {
          const p = S.players.get(pid);
          if (!p || S.phase !== "question" || m.qi !== S.qi || p.ans) return;
          const ch = Number(m.choice);
          if (!Number.isInteger(ch) || ch < 0 || ch >= q().a.length) return;
          const ms = Date.now() - S.qStart;
          const lim = q().t * 1000;
          if (ms > lim + 500) return;
          const ok = ch === q().c;
          p.ans = { ch, ok, ms };
          send(p, { t: "answered" });
          refresh();
          if (list().filter((o) => o.online).every((o) => o.ans)) reveal();
        }
      });
      conn.on("close", () => {
        if (!alive || !pid) return;
        const p = S.players.get(pid);
        if (p && p.conn === conn) { p.online = false; p.conn = null; refresh(); }
      });
      conn.on("error", () => {});
    }

    function startQuestion(i) {
      S.qi = i; S.phase = "question"; S.qStart = Date.now();
      S.players.forEach((p) => { p.ans = null; p.gain = 0; });
      S.players.forEach((p) => send(p, stateFor(p)));
      render();
      clearInterval(S.tick);
      S.tick = setInterval(() => {
        const left = Math.ceil((q().t * 1000 - (Date.now() - S.qStart)) / 1000);
        const el = $("#timer"); if (el) el.textContent = Math.max(0, left);
        if (left <= 0) reveal();
      }, 200);
    }
    function reveal() {
      if (S.phase !== "question") return;
      clearInterval(S.tick);
      const lim = q().t * 1000;
      S.players.forEach((p) => {
        if (p.ans && p.ans.ok) {
          p.streak = (p.streak || 0) + 1;
          const base = Math.round(1000 * (1 - Math.min(p.ans.ms, lim) / lim / 2));
          const bonus = Math.min(p.streak - 1, 5) * 100; // bonus serie: +100 per ogni risposta giusta consecutiva, max 500
          p.gain = base + bonus;
          p.score += p.gain;
        } else { p.streak = 0; p.gain = 0; }
      });
      S.phase = "reveal";
      S.players.forEach((p) => send(p, resultFor(p)));
      render();
    }
    function next() {
      if (S.phase === "lobby") { if (!S.players.size) return toast("Aspetta almeno un giocatore"); startQuestion(0); }
      else if (S.phase === "question") reveal();
      else if (S.phase === "reveal") { S.phase = "board"; render(); }
      else if (S.phase === "board") {
        if (S.qi + 1 < S.quiz.questions.length) startQuestion(S.qi + 1);
        else { S.phase = "end"; S.players.forEach((p) => send(p, endFor(p))); render(); }
      }
    }

    function joinUrl() {
      const u = new URL(location.href); u.search = ""; u.hash = "";
      u.searchParams.set("pin", S.pin);
      for (const k of ["peerhost", "peerport", "peerpath", "peersecure"]) if (params.get(k)) u.searchParams.set(k, params.get(k));
      return u.toString();
    }
    function qrSvg(text) {
      try { const qr = qrcode(0, "M"); qr.addData(text); qr.make(); return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }
      catch { return ""; }
    }

    const bar = (extra = "") => `<div class="bar"><span class="pin">PIN <b>${esc(S.pin)}</b></span><span class="spacer"></span>${extra}
      <button class="btn small light" id="quit">Esci</button></div>`;
    function bindBar() {
      const b = $("#quit"); if (b) b.onclick = () => S.phase === "end" ? pickQuiz() : confirmDialog("Terminare la partita per tutti?", "Termina", () => pickQuiz());
      const n = $("#next"); if (n) n.onclick = next;
    }

    // aggiornamenti leggeri senza ridisegnare tutta la schermata
    function refresh() {
      if (S.phase === "lobby") {
        const box = $("#players"); if (!box) return;
        const ps = list();
        $("#pcount").textContent = ps.length;
        box.innerHTML = ps.length ? ps.map((p) => `<button class="chip ${p.online ? "" : "off"}" data-kick="${esc(p.pid)}" title="Tocca per rimuovere">${esc(p.name)}</button>`).join("")
          : `<p class="muted">In attesa dei giocatori…</p>`;
        box.querySelectorAll("[data-kick]").forEach((b) => (b.onclick = () => {
          const p = S.players.get(b.dataset.kick); if (!p) return;
          confirmDialog(`Rimuovere ${p.name}?`, "Rimuovi", () => { send(p, { t: "kicked" }); setTimeout(() => p.conn?.close(), 300); S.players.delete(p.pid); refresh(); });
        }));
        $("#next").disabled = !ps.length;
      } else if (S.phase === "question") {
        const el = $("#answered"); if (el) el.textContent = list().filter((p) => p.ans).length;
      }
    }

    function render() {
      if (!alive) return;
      const x = q();
      if (S.phase === "lobby") {
        const url = joinUrl();
        app.innerHTML = `<section class="screen hero">
          ${bar(`<button class="btn small light" id="next">Inizia</button>`)}
          <div class="wrap">
            <div class="lobby-top">
              <div>
                <p style="font-size:20px;margin:0">Vai su <strong style="overflow-wrap:anywhere">${esc(url.split("?")[0])}</strong> e inserisci il PIN</p>
                <div class="bigpin">${esc(S.pin.slice(0, 3))} ${esc(S.pin.slice(3))}</div>
                <p class="muted" style="margin-top:8px">${esc(S.quiz.title)} · ${S.quiz.questions.length} domande</p>
                <button class="btn small ghost" id="copy">Copia link di invito</button>
              </div>
              <div class="qr" aria-label="Codice QR per entrare">${qrSvg(url)}</div>
            </div>
            <h2 style="margin-top:28px">Giocatori: <span id="pcount">0</span></h2>
            <div class="players" id="players"></div>
          </div></section>`;
        $("#copy").onclick = async () => { try { await navigator.clipboard.writeText(url); toast("Link copiato"); } catch { toast(url); } };
        bindBar(); refresh();
      } else if (S.phase === "question") {
        const left = Math.max(0, Math.ceil((x.t * 1000 - (Date.now() - S.qStart)) / 1000));
        app.innerHTML = `<section class="screen">
          ${bar(`<span>Domanda ${S.qi + 1} di ${S.quiz.questions.length}</span><button class="btn small light" id="next">Salta</button>`)}
          <div class="wrap" style="flex:1;display:flex;flex-direction:column">
            <h2 class="qtext">${esc(x.q)}</h2>
            <div class="qmid"><div class="timer" id="timer" aria-label="Secondi rimasti">${left}</div>
              <div class="count"><b id="answered">0</b>risposte</div></div>
            <div class="answers" style="margin-top:auto">${x.a.map((a, i) => `<div class="ans a${i}">${sym(i)}<span>${esc(a)}</span></div>`).join("")}</div>
          </div></section>`;
        bindBar(); refresh();
      } else if (S.phase === "reveal") {
        const counts = x.a.map((_, i) => list().filter((p) => p.ans && p.ans.ch === i).length);
        const max = Math.max(1, ...counts);
        app.innerHTML = `<section class="screen">
          ${bar(`<span>Domanda ${S.qi + 1} di ${S.quiz.questions.length}</span><button class="btn small light" id="next">Classifica</button>`)}
          <div class="wrap" style="flex:1;display:flex;flex-direction:column">
            <h2 class="qtext">${esc(x.q)}</h2>
            <div class="dist" style="grid-template-columns:repeat(${x.a.length},minmax(0,1fr))">${counts.map((c, i) => `
              <div class="col"><span>${c}${i === x.c ? " ✓" : ""}</span><div class="b a${i}" style="height:${(c / max) * 85 + 4}%;${i === x.c ? "" : "opacity:.35"}"></div></div>`).join("")}</div>
            <div class="answers" style="margin-top:auto">${x.a.map((a, i) => `<div class="ans a${i} ${i === x.c ? "" : "dim"}">${sym(i)}<span>${esc(a)}</span>${i === x.c ? '<span class="n">✓</span>' : ""}</div>`).join("")}</div>
          </div></section>`;
        bindBar();
      } else if (S.phase === "board") {
        const last = S.qi + 1 >= S.quiz.questions.length;
        const top = ranked().slice(0, 5);
        app.innerHTML = `<section class="screen hero">
          ${bar(`<button class="btn small light" id="next">${last ? "Risultati finali" : "Prossima domanda"}</button>`)}
          <div class="wrap"><h2 style="text-align:center">Classifica</h2>
            <ol class="board">${top.map((p, i) => `<li style="color:var(--ink);animation-delay:${i * 80}ms"><span class="pos">${i + 1}</span><span>${esc(p.name)}</span>
              <span class="sc">${p.score}${p.gain ? `<span class="gain">+${p.gain}</span>` : ""}</span></li>`).join("") || `<li style="color:var(--ink)">Nessun giocatore</li>`}</ol>
          </div></section>`;
        bindBar();
      } else if (S.phase === "end") {
        const r = ranked();
        const st = (p, n) => p ? `<div class="st p${n}"><span class="nm">${esc(p.name)}</span><span>${p.score}</span><div class="blk">${n}</div></div>` : `<div></div>`;
        app.innerHTML = `<section class="screen hero">
          ${bar(`<button class="btn small light" id="again">Gioca ancora</button>`)}
          <div class="wrap"><h2 style="text-align:center">Podio</h2>
            <div class="podium">${st(r[1], 2)}${st(r[0], 1)}${st(r[2], 3)}</div>
            ${r.length > 3 ? `<ol class="board" start="4">${r.slice(3, 10).map((p, i) => `<li style="color:var(--ink)"><span class="pos">${i + 4}</span><span>${esc(p.name)}</span><span class="sc">${p.score}</span></li>`).join("")}</ol>` : ""}
          </div></section>`;
        bindBar();
        $("#again").onclick = () => pickQuiz();
      }
    }

    // tastiera: spazio/invio = avanti
    const onKey = (e) => {
      if (!alive || document.querySelector("dialog[open]")) return;
      if ((e.key === " " || e.key === "Enter" || e.key === "ArrowRight") && e.target === document.body) { e.preventDefault(); next(); }
    };
    document.addEventListener("keydown", onKey);
    const prevCleanup = cleanup;
    cleanup = () => { document.removeEventListener("keydown", onKey); prevCleanup(); };
    const warn = (e) => { if (alive && S.phase !== "end" && S.players.size) { e.preventDefault(); e.returnValue = ""; } };
    addEventListener("beforeunload", warn);
    const c2 = cleanup; cleanup = () => { removeEventListener("beforeunload", warn); c2(); };
  }

  /* ======================================================
   * GIOCATORE
   * ==================================================== */
  function joinForm(err) {
    leave();
    let saved = {};
    try { saved = JSON.parse(sessionStorage.getItem("bubiz.player")) || {}; } catch {}
    const pin = (params.get("pin") || saved.pin || "").replace(/\D/g, "").slice(0, 6);
    app.innerHTML = `
      <section class="screen center hero">
        <h1 class="logo" style="font-size:clamp(36px,8vw,64px)">Bu<span>biz</span></h1>
        <form class="panel" id="jf" autocomplete="off">
          <input id="pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="PIN di gioco" value="${esc(pin)}" aria-label="PIN di gioco">
          <input id="nick" maxlength="20" placeholder="Il tuo nome" value="${esc(saved.name || "")}" aria-label="Il tuo nome">
          <button class="btn big" type="submit">Entra</button>
          ${err ? `<p style="color:var(--ko);font-weight:600;margin:12px 0 0">${esc(err)}</p>` : ""}
        </form>
        <button class="btn ghost" id="back" style="margin-top:18px">← Home</button>
      </section>`;
    $("#back").onclick = () => { history.replaceState(null, "", location.pathname); home(); };
    (pin.length === 6 ? $("#nick") : $("#pin")).focus();
    $("#jf").onsubmit = (e) => {
      e.preventDefault();
      const p = $("#pin").value.replace(/\D/g, "");
      const n = $("#nick").value.replace(/\s+/g, " ").trim();
      if (p.length !== 6) return toast("Il PIN ha 6 cifre");
      if (!n) return toast("Scrivi il tuo nome");
      let pid = saved.pin === p && saved.pid ? saved.pid : uid();
      try { sessionStorage.setItem("bubiz.player", JSON.stringify({ pin: p, name: n, pid })); } catch {}
      play(p, n, pid);
    };
  }

  function play(pin, name, pid) {
    leave();
    const P = { conn: null, peer: null, name, state: null, score: 0, timer: null, chosen: null, retries: 0 };
    let alive = true;
    cleanup = () => { alive = false; clearInterval(P.timer); P.conn?.close(); P.peer?.destroy(); };

    const wait = (title, sub = "") => {
      app.innerHTML = `<section class="screen center hero"><h2>${esc(title)}</h2><div class="spinner"></div><p class="muted">${esc(sub)}</p></section>`;
    };
    wait("Mi collego…", `PIN ${pin}`);

    function connect() {
      const peer = new Peer(peerOptions());
      P.peer = peer;
      peer.on("open", () => {
        const conn = peer.connect(PREFIX + pin, { reliable: true });
        P.conn = conn;
        const to = setTimeout(() => { if (alive && !conn.open) fail("La partita non risponde"); }, 15000);
        conn.on("open", () => { clearTimeout(to); P.retries = 0; conn.send({ t: "join", name, pid }); });
        conn.on("data", onMsg);
        conn.on("close", () => { if (alive) lost(); });
        conn.on("error", () => {});
      });
      peer.on("error", (err) => {
        if (!alive) return;
        if (err.type === "peer-unavailable") fail(P.state ? "La partita non è più disponibile" : "Nessuna partita con questo PIN");
        else if (!P.conn || !P.conn.open) fail("Errore di connessione (" + (err.type || "rete") + ")");
      });
    }
    function fail(msg) { leave(); joinForm(msg); }
    function lost() {
      clearInterval(P.timer);
      if (P.state && P.state.t === "end") return;
      if (P.retries++ < 3) { wait("Connessione persa", "Provo a ricollegarmi…"); P.peer?.destroy(); setTimeout(() => alive && connect(), 1500); }
      else fail("Connessione persa con la partita");
    }
    connect();

    function status(extra = "") {
      return `<div class="status"><span>${esc(P.name)}</span>${extra}<span>${P.score} punti</span></div>`;
    }
    function onMsg(m) {
      if (!alive || !m || typeof m !== "object") return;
      clearInterval(P.timer);
      switch (m.t) {
        case "error": fail(m.msg); return;
        case "kicked": leave(); joinForm("Sei stato rimosso dalla partita"); return;
        case "welcome": P.name = m.name; return;
        case "lobby":
          P.state = m;
          app.innerHTML = `<section class="screen center hero"><h2>Ci sei, ${esc(P.name)}!</h2>
            <p class="muted">Guarda lo schermo dell'host: la partita inizia a breve.</p><div class="spinner"></div></section>`;
          return;
        case "question":
          P.state = m; P.chosen = null;
          if (m.answered) { answeredView(); return; }
          {
            const end = Date.now() + m.ms;
            app.innerHTML = `<section class="screen">${status(`<span>${m.qi + 1}/${m.total} · <span id="pt">${Math.ceil(m.ms / 1000)}</span>s</span>`)}
              <p style="text-align:center;font-weight:600;margin:12px 16px 0">${esc(m.q)}</p>
              <div class="pad ${m.n === 2 ? "n2" : ""}">${m.a.map((a, i) => `<button class="ans a${i}" data-c="${i}">${sym(i)}<span>${esc(a)}</span></button>`).join("")}</div></section>`;
            app.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => {
              if (P.chosen !== null) return;
              P.chosen = Number(b.dataset.c);
              P.conn.send({ t: "answer", qi: m.qi, choice: P.chosen });
              answeredView();
            }));
            P.timer = setInterval(() => {
              const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
              const el = $("#pt"); if (el) el.textContent = s;
              if (s <= 0) { clearInterval(P.timer); if (P.chosen === null) app.querySelectorAll("[data-c]").forEach((b) => (b.disabled = true)); }
            }, 250);
          }
          return;
        case "answered": return;
        case "result": {
          P.state = m; P.score = m.score;
          const cls = !m.answered ? "ko" : m.ok ? "ok" : "ko";
          const head = !m.answered ? "Tempo scaduto" : m.ok ? "Corretto!" : "Sbagliato";
          app.innerHTML = `<section class="screen">${status()}
            <div class="result ${cls}"><h1>${head}</h1>
              ${m.ok ? `<div class="pts">+${m.gain}</div>${m.streak > 1 ? `<p>Serie di ${m.streak} risposte giuste</p>` : ""}` : `<p>La risposta giusta era: <strong>${esc(m.correct)}</strong></p>`}
              <p style="font-size:20px;font-weight:700">Sei ${m.rank}°</p>
              ${m.behind ? `<p>A ${m.behind.by} punti da ${esc(m.behind.name)}</p>` : `<p>Sei in testa!</p>`}
            </div></section>`;
          return;
        }
        case "end":
          P.state = m; P.score = m.score;
          app.innerHTML = `<section class="screen center hero"><h2>Partita finita</h2>
            <div class="bigpin" style="font-size:clamp(64px,20vw,120px)">${m.rank}°</div>
            <p style="font-size:20px">su ${m.of} giocatori · ${m.score} punti</p>
            <button class="btn light" id="home" style="margin-top:20px">Torna alla home</button></section>`;
          $("#home").onclick = () => { history.replaceState(null, "", location.pathname); home(); };
          return;
      }
    }
    function answeredView() {
      clearInterval(P.timer);
      const i = P.chosen;
      app.innerHTML = `<section class="screen">${status()}
        <div class="result wait">${i !== null ? `<div class="ans a${i}" style="width:120px;height:120px;justify-content:center">${sym(i)}</div>` : ""}
          <h2 style="margin-top:16px">Risposta inviata</h2><p>Vediamo se è giusta…</p><div class="spinner"></div></div></section>`;
    }
  }

  /* ---------- avvio ---------- */
  if (params.get("pin")) joinForm(); else home();
})();
