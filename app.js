(() => {
'use strict';

/* ---------- Constantes & outils ---------- */
const $  = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const THEMES = window.QUIZ_THEMES;
const DEFAULT_N = 7, N_OPTIONS = [5, 7, 10, 15, 20], TIME = 20, REVEAL_MS = 2600;

const cfg = window.QUIZ_CONFIG || {};
const sbReady = !!(window.supabase && cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && !/VOTRE/.test(cfg.SUPABASE_URL));
const sb = sbReady ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;

const store = {
  get(k){ try { return localStorage.getItem(k); } catch(e){ return null; } },
  set(k,v){ try { localStorage.setItem(k,v); } catch(e){} }
};
const me = { id: store.get('md_id') || Math.random().toString(36).slice(2, 10), name: store.get('md_name') || '' };
store.set('md_id', me.id);

let G = null;           // duel en cours
let room = null;        // salon en ligne
let pending = 'online'; // après les réglages : online | solo | rematch
let setup = null;       // réglages en cours de saisie

const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
function placeSnd(id){
  const bar = document.getElementById('sndbar'), sc = document.getElementById(id); if (!bar || !sc) return;
  const slot = sc.querySelector('.snd-slot');
  if (slot){ slot.appendChild(bar); bar.classList.add('compact'); }
  else { sc.prepend(bar); bar.classList.remove('compact'); }
}
function show(id){ placeSnd(id); $$('.screen').forEach(s => s.classList.toggle('active', s.id === id)); if (id !== 's-rev-read') document.body.classList.remove('reading'); window.scrollTo(0,0); }
function toast(msg){
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600);
}
function mulberry(a){ return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffle(arr, rnd){ const a = arr.slice(); for (let i = a.length - 1; i > 0; i--){
  const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const newSeed = () => Math.floor(Math.random() * 2147483647);
const clean = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function hue(s){ let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function setAv(elm, name){
  const n = (name || '?').trim() || '?';
  elm.textContent = n.charAt(0).toUpperCase(); elm.style.background = `hsl(${hue(n)} 65% 45%)`;
}

/* ---------- Bruitages (WebAudio, aucun fichier) ---------- */
// Sons doux : sinusoïdes en "cloche" (fondamentale + harmonique discrète), attaque progressive,
// extinction exponentielle, filtre passe-bas. Aucune onde carrée ni en dents de scie.
const TICK = { calm: 0.5, tense: 0.33, final: 0.2 };   // secondes entre deux tics : normal, 5 dernières s, 3 dernières s
const TIMER_SOUND = 'minuterie';   // 'minuterie' (tic-tac mécanique de minuteur) ou 'cocotte' (souffle de vapeur)
const Sfx = (() => {
  let ctx = null, out = null, mix = null, noiseBuf = null, tickGain = null, clicks = null, muted = store.get('md_mute') === '1';
  let vol = parseFloat(store.get('md_vol'));
  if (!(vol >= 0 && vol <= 1)) vol = 0.5;          // curseur de volume (0 à 1), mémorisé
  const gainOf = v => v * v * 0.8;                 // courbe douce : 0,5 = 4 fois moins fort que le maximum
  function ensure(){
    if (!ctx){
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
        const master = ctx.createGain(); master.gain.value = gainOf(vol);
        lp.connect(master); master.connect(ctx.destination);
        out = lp; mix = master;
      } catch(e){ ctx = null; return null; }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function note(f, d, vol, delay, o){
    if (muted) return;
    const c = ensure(); if (!c) return;
    o = o || {};
    const t = c.currentTime + (delay || 0);
    [[1, 1], [2, 0.18]].forEach(([mul, rel]) => {   // [rapport de fréquence, volume relatif]
      const osc = c.createOscillator(), g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * mul, t);
      if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo * mul, t + d);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * rel, t + (o.attack || 0.015));
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      osc.connect(g); g.connect(out);
      osc.start(t); osc.stop(t + d + 0.05);
    });
  }
  // Souffle de vapeur : bruit blanc passé dans un filtre passe-bande qui glisse de f0 à f1.
  function puff(d, vol, f0, f1, q){
    if (muted) return;
    const c = ensure(); if (!c) return;
    if (!noiseBuf){
      noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    }
    const t = c.currentTime;
    const src = c.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + d);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.035);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(bp); bp.connect(g); g.connect(mix);
    src.start(t, Math.random() * 0.5); src.stop(t + d + 0.05);
  }
  // Minuterie : « tic-tac » d'horloge mécanique classique (tic aigu, tac plus creux). Les tics sont programmés d'avance sur
  // l'horloge audio (cadence parfaitement régulière), plus rapides et plus appuyés quand le temps se vide.
  function makeClicks(c){
    const sr = c.sampleRate, n = Math.floor(sr * 0.09), TAU = 2 * Math.PI;
    const rnd = () => Math.random() * 2 - 1;
    // Tic-tac d'horloge mécanique : claquement sec de l'échappement (avec son petit « rebond »),
    // résonance creuse du boîtier et léger choc grave. Le « tic » est plus aigu, le « tac » plus creux.
    const clock = (f1, f2, fLow, decay, thunk) => {
      const b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
      for (let i = 0; i < n; i++){
        const t = i / sr, u = t - 0.006;
        let v = rnd() * Math.exp(-t / 0.0008) * 0.6                                           // claquement
              + (Math.sin(TAU * f1 * t) * 0.55 + Math.sin(TAU * f2 * t) * 0.25) * Math.exp(-t / decay)   // boîtier
              + Math.sin(TAU * fLow * t) * Math.exp(-t / 0.015) * thunk;                      // choc grave
        if (u > 0) v += rnd() * Math.exp(-u / 0.0008) * 0.25;                                 // rebond de l'ancre
        d[i] = v * Math.min(1, t / 0.0003);
      }
      return b;
    };
    return [clock(1650, 2480, 260, 0.012, 0.30), clock(1180, 1770, 200, 0.016, 0.35)];
  }
  function startTicking(total){
    stopTicking();
    if (muted || TIMER_SOUND !== 'minuterie') return;
    const c = ensure(); if (!c) return;
    if (!clicks) clicks = makeClicks(c);
    const bus = tickGain = c.createGain(); bus.gain.value = 1; bus.connect(mix);
    const t0 = c.currentTime + 0.05;
    for (let e = 0, k = 0; e < total; k++){
      const rem = total - e;
      const src = c.createBufferSource(), g = c.createGain();
      src.buffer = clicks[k % 2];
      g.gain.value = rem <= 3 ? 0.18 : rem <= 5 ? 0.13 : 0.085;
      src.connect(g); g.connect(bus);
      src.start(t0 + e);
      e += rem <= 3 ? TICK.final : rem <= 5 ? TICK.tense : TICK.calm;
    }
  }
  function stopTicking(){ if (tickGain){ try { tickGain.disconnect(); } catch(e){} tickGain = null; } }
  function ring(){                                       // sonnerie de réveil mécanique : petit marteau qui trille
    for (let i = 0; i < 12; i++) note(1865, .12, .08 * (1 - i * .04), i * .065);
  }
  return {
    unlock: ensure,
    startTicking, stopTicking, ring,
    getVol: () => vol,
    setVol(v){ vol = Math.min(1, Math.max(0, v)); store.set('md_vol', String(vol)); if (mix) mix.gain.value = gainOf(vol); },
    preview(){ note(784, .25, .12); },
    isMuted: () => muted,
    toggle(){ muted = !muted; store.set('md_mute', muted ? '1' : '0'); if (muted) stopTicking(); if (!muted){ ensure(); this.tap(); } return muted; },
    tap(){ note(660, .09, .05); },
    beep(){ note(523, .3, .10); },                                   // 3, 2, 1
    go(){ note(784, .5, .11); note(1047, .6, .09, .09); },
    // Chrono « cocotte-minute » : une bouffée de vapeur par seconde, de plus en plus forte et aiguë,
    // puis deux par seconde dans les 3 dernières secondes.
    tick(urgent, last){
      if (TIMER_SOUND !== 'cocotte') return;
      if (last) puff(.17, .17, 2900, 4200, 1.1);
      else if (urgent) puff(.22, .13, 2400, 3500, 1.0);
      else puff(.32, .075, 1900, 2700, 0.9);
    },
    correct(){ note(659, .35, .13); note(880, .4, .12, .09); note(1319, .55, .09, .18); },   // petit arpège brillant
    wrong(){ note(294, .45, .11, 0, { slideTo: 220, attack: .03 }); },                     // « bloup » grave et doux
    opp(){ note(880, .12, .04); },
    win(){ [523, 659, 784, 1047].forEach((f, i) => note(f, .45, .12, i * .12)); note(1319, .9, .1, .5); },
    lose(){ [440, 392, 349].forEach((f, i) => note(f, .55, .09, i * .22, { slideTo: f * .97 })); },
    draw(){ note(523, .4, .1); note(523, .5, .09, .22); }
  };
})();
['pointerdown', 'touchstart', 'keydown'].forEach(ev => window.addEventListener(ev, () => Sfx.unlock(), { passive: true }));
document.addEventListener('click', e => { if (e.target.closest('.btn,.tcard,.pill,.icon-btn,.link')) Sfx.tap(); });
function refreshSnd(){ $$('.snd').forEach(b => b.textContent = Sfx.isMuted() ? '🔇' : '🔊'); }
$$('.snd').forEach(b => b.onclick = () => { Sfx.toggle(); refreshSnd(); });
refreshSnd();
placeSnd((document.querySelector('.screen.active')||{}).id);
function syncVol(){ $$('.vol').forEach(r => { r.value = Math.round(Sfx.getVol() * 100); }); }
$$('.vol').forEach(r => {
  r.oninput = () => { Sfx.setVol(r.value / 100); syncVol(); };
  r.onchange = () => { if (Sfx.isMuted()){ Sfx.toggle(); refreshSnd(); } Sfx.preview(); };
});
syncVol();

/* ---------- Questions : chapitres, tirage déterministe ---------- */
// Questions admissibles d'un thème pour une sélection de chapitres (chs = null : tous).
const LVL = [{ d: 1, n: 'Facile', ic: '🟢' }, { d: 2, n: 'Moyen', ic: '🟡' }, { d: 3, n: 'Difficile', ic: '🔴' }];
const qLvl = q => q.d || 2;
function pool(th, chs, lv){
  return th.questions.map((_, i) => i).filter(i => {
    const q = th.questions[i];
    if (lv && lv.length && !lv.includes(qLvl(q))) return false;
    if (!chs || !th.chapters) return true;
    return chs.includes(q.h === undefined ? -1 : q.h);
  });
}
// Même graine + mêmes réglages => mêmes questions, même ordre de propositions chez les deux joueurs.
function build(themeKey, seed, n, chs, lv){
  const th = THEMES.find(t => t.key === themeKey);
  let ids = pool(th, chs, lv);
  if (!ids.length) ids = pool(th, chs, null);
  if (!ids.length) ids = pool(th, null, null);
  const order = shuffle(ids, mulberry(seed)).slice(0, Math.min(n || DEFAULT_N, ids.length));
  return order.map((qi, k) => {
    const q = th.questions[qi];
    const chap = (th.chapters && th.chapters[q.h]) || '';
    // Vrai/Faux : deux boutons dans un ordre fixe (Vrai à gauche, Faux à droite).
    if (typeof q.vf === 'boolean')
      return { text: q.q, choices: ['Vrai', 'Faux'], correct: q.vf ? 0 : 1, exp: q.e || '', chap, vf: true, d: qLvl(q) };
    const perm = shuffle(q.c.map((_, j) => j), mulberry(seed + k + 1));
    return { text: q.q, choices: perm.map(p => q.c[p]), correct: perm.indexOf(0), exp: q.e || '', chap, d: qLvl(q) };
  });
}
function cfgLabel(c){
  if (!c) return '';
  const th = THEMES.find(t => t.key === c.themeKey);
  let s = `${th.name} · ${c.n} questions`;
  if (c.lv && c.lv.length && c.lv.length < 3) s += ' · ' + c.lv.map(d => LVL[d - 1].n).join(' + ');
  if (c.chs && th.chapters) s += ' · ' + c.chs.map(i => th.chapters[i]).join(', ');
  return s;
}

let wl = null;
async function keepAwake(){ try { if ('wakeLock' in navigator) wl = await navigator.wakeLock.request('screen'); } catch(e){} }

/* ---------- Accueil ---------- */
$('#name').value = me.name;
$('#net-note').textContent = sb
  ? 'Mode en ligne actif ✓'
  : "Mode en ligne non configuré (voir config.js). L'entraînement contre un bot fonctionne déjà.";
const urlRoom = clean(new URLSearchParams(location.search).get('room'));
if (urlRoom){ $('#code').value = urlRoom; toast('Invitation détectée : choisis un pseudo puis « Rejoindre un salon privé »'); }

function needName(){
  const v = $('#name').value.trim();
  if (!v){ toast('Choisis un pseudo'); $('#name').focus(); return false; }
  me.name = v.slice(0, 14); store.set('md_name', me.name); return true;
}
function needOnline(){ if (!sb){ toast('Mode en ligne non configuré (voir config.js)'); return false; } return true; }

$('#btn-pub').onclick  = () => { if (!needName() || !needOnline()) return; pending = 'public'; renderThemes(); show('s-themes'); };
$('#btn-priv').onclick = () => { if (!needName() || !needOnline()) return; pending = 'private'; renderThemes(); show('s-themes'); };
$('#btn-solo').onclick   = () => { if (!needName()) return; pending = 'solo'; renderThemes(); show('s-themes'); };
$('#btn-join').onclick   = () => {
  if (!needName() || !needOnline()) return;
  const c = clean($('#code').value);
  if (c.length !== 4){ toast('Le code fait 4 caractères'); return; }
  openRoom(c, 'guest');
};

/* ---------- Dossiers : promo > quadrimestre > (UE) > matière ---------- */
const PROMOS = window.QUIZ_PROMOS || [];
const promoOf = id => PROMOS.find(p => p.id === id) || { id, name: id || 'Autres', icon: '📁', color: '#64748b' };
const quadName = q => ({ Q1: '1er quadrimestre', Q2: '2e quadrimestre' })[q] || q || 'Divers';
const uniq = arr => [...new Set(arr)];
function navGet(k){ try { const v = JSON.parse(store.get(k) || 'null'); if (v && typeof v === 'object') return v; } catch(e){} return { promo: null, quad: null }; }
// Corrige la position (dossier disparu) et saute les niveaux qui n'ont qu'un seul choix.
function navFix(nav, items){
  const promos = uniq(items.map(i => i.promo));
  if (nav.promo && !promos.includes(nav.promo)) nav.promo = nav.quad = null;
  if (!nav.promo && promos.length === 1) nav.promo = promos[0];
  const quads = uniq(items.filter(i => i.promo === nav.promo).map(i => i.quad));
  if (nav.quad && !quads.includes(nav.quad)) nav.quad = null;
  if (nav.promo && !nav.quad && quads.length === 1) nav.quad = quads[0];
  return { promos, quads };
}
// Remonte d'un dossier ; renvoie false si on est déjà tout en haut.
function navUp(nav, items){
  const { promos, quads } = navFix(nav, items);
  if (nav.quad && quads.length > 1){ nav.quad = null; return true; }
  if (nav.promo && promos.length > 1){ nav.promo = nav.quad = null; return true; }
  return false;
}
function folderCard(icon, name, info, color, onClick){
  const b = document.createElement('button');
  b.className = 'tcard folder'; b.style.setProperty('--c', color);
  b.innerHTML = `<span class="ti">${icon}</span><span class="tn">${esc(name)}</span><span class="tc">${esc(info)}</span>`;
  b.onclick = onClick;
  return b;
}
/* box : conteneur ; items : objets avec promo / quad / ue ; leaf(item) : carte d'une matière ;
   count(liste) : texte sous un dossier ; key : clé de mémorisation ; title : élément <h2> à mettre à jour. */
function renderFolders({ box, items, leaf, count, key, title, leafTitle }){
  const nav = navGet(key);
  const { promos, quads } = navFix(nav, items);
  store.set(key, JSON.stringify(nav));
  const redraw = () => renderFolders({ box, items, leaf, count, key, title, leafTitle });
  const go = (p, q) => { store.set(key, JSON.stringify({ promo: p, quad: q })); redraw(); window.scrollTo(0, 0); };
  box.innerHTML = '';
  // Fil d'Ariane
  if (promos.length > 1 || quads.length > 1){
    const bc = el('nav', 'crumbs');
    const crumb = (txt, fn) => { const b = el('button', 'crumb' + (fn ? '' : ' cur'), txt); if (fn) b.onclick = fn; bc.appendChild(b); };
    crumb('🗂️ Promos', nav.promo && promos.length > 1 ? () => go(null, null) : null);
    if (nav.promo){
      const p = promoOf(nav.promo);
      bc.appendChild(el('span', 'crumb-sep', '›'));
      crumb(p.icon + ' ' + p.name, nav.quad && quads.length > 1 ? () => go(nav.promo, null) : null);
    }
    if (nav.quad){ bc.appendChild(el('span', 'crumb-sep', '›')); crumb(quadName(nav.quad), null); }
    box.appendChild(bc);
  }
  const g = el('div', 'theme-grid');
  if (!nav.promo){
    if (title) title.textContent = 'Choisis ta promo';
    promos.forEach(id => {
      const p = promoOf(id), list = items.filter(i => i.promo === id);
      const nq = uniq(list.map(i => i.quad)).length;
      g.appendChild(folderCard(p.icon, p.name, count(list) + (nq > 1 ? ` · ${nq} quadrimestres` : ''), p.color, () => go(id, null)));
    });
    box.appendChild(g); return;
  }
  if (!nav.quad){
    const p = promoOf(nav.promo);
    if (title) title.textContent = p.name;
    quads.forEach(q => {
      const list = items.filter(i => i.promo === nav.promo && i.quad === q);
      g.appendChild(folderCard('📂', quadName(q), count(list), p.color, () => go(nav.promo, q)));
    });
    box.appendChild(g); return;
  }
  if (title) title.textContent = leafTitle;
  const list = items.filter(i => i.promo === nav.promo && i.quad === nav.quad);
  const ues = uniq(list.map(i => i.ue || ''));
  ues.forEach(ue => {
    if (ue && ues.length > 1) box.appendChild(el('h3', 'rev-ue', ue));
    const gg = el('div', 'theme-grid');
    list.filter(i => (i.ue || '') === ue).forEach(i => gg.appendChild(leaf(i)));
    box.appendChild(gg);
  });
}

/* ---------- Thèmes ---------- */
const plural = (n, s) => `${n} ${s}${n > 1 ? 's' : ''}`;
function renderThemes(){
  renderFolders({
    box: $('#theme-grid'), items: THEMES, key: 'md_nav_quiz', title: $('#themes-title'), leafTitle: 'Choisis une matière',
    count: list => `${plural(list.length, 'matière')} · ${list.reduce((s, t) => s + t.questions.length, 0)} questions`,
    leaf: t => {
      const b = document.createElement('button');
      b.className = 'tcard'; b.style.setProperty('--c', t.color);
      const nch = t.chapters ? ` · ${t.chapters.length} chapitres` : '';
      b.innerHTML = `<span class="ti">${t.icon}</span><span class="tn">${esc(t.name)}</span><span class="tc">${t.questions.length} questions${nch}</span>`;
      b.onclick = () => openSetup(t.key);
      return b;
    }
  });
}
$('#themes-back').onclick = () => {
  const nav = navGet('md_nav_quiz');
  if (navUp(nav, THEMES)){ store.set('md_nav_quiz', JSON.stringify(nav)); renderThemes(); return; }
  if (pending === 'rematch') show('s-result');
  else { document.documentElement.style.removeProperty('--accent'); show('s-home'); }
};

/* ---------- Réglages : chapitres + nombre de questions ---------- */
const selArg = th => (th.chapters && setup.sel.size < th.chapters.length) ? [...setup.sel].sort((a, b) => a - b) : null;
const selLv = () => setup.lv.size === 3 ? null : [...setup.lv].sort();
function savedLv(){ try { const a = JSON.parse(store.get('md_lv') || 'null'); if (Array.isArray(a) && a.length) return a.filter(d => d >= 1 && d <= 3); } catch(e){} return [1]; }

function openSetup(key){
  const th = THEMES.find(t => t.key === key);
  setup = { key, sel: new Set((th.chapters || []).map((_, i) => i)), n: parseInt(store.get('md_n'), 10) || DEFAULT_N, lv: new Set(savedLv()),
            max: [2, 3, 4].includes(parseInt(store.get('md_max'), 10)) ? parseInt(store.get('md_max'), 10) : 2 };
  document.documentElement.style.setProperty('--accent', th.color);
  renderSetup();
  show('s-setup');
}
function renderSetup(){
  const th = THEMES.find(t => t.key === setup.key);
  $('#setup-title').textContent = th.name;
  const hasCh = !!(th.chapters && th.chapters.length);
  const box = $('#chap-chips'); box.innerHTML = '';
  $('#chap-all').hidden = !hasCh;
  if (hasCh){
    th.chapters.forEach((name, i) => {
      const cnt = th.questions.filter(q => q.h === i).length;
      const b = el('button', 'pill' + (setup.sel.has(i) ? ' on' : ''), `${name} · ${cnt}`);
      b.onclick = () => { setup.sel.has(i) ? setup.sel.delete(i) : setup.sel.add(i); renderSetup(); };
      box.appendChild(b);
    });
  } else {
    box.appendChild(el('p', 'hint', "Ce thème n'a pas encore de chapitres : toutes ses questions sont utilisées."));
  }
  const lvb = $('#lv-chips'); lvb.innerHTML = '';
  LVL.forEach(L => {
    const cnt = pool(th, selArg(th), [L.d]).length;
    const b = el('button', 'pill' + (setup.lv.has(L.d) ? ' on' : ''));
    b.append(el('span', '', `${L.ic} ${L.n}`), el('small', '', String(cnt)));
    b.onclick = () => {
      if (setup.lv.has(L.d)){ if (setup.lv.size > 1) setup.lv.delete(L.d); } else setup.lv.add(L.d);
      renderSetup();
    };
    lvb.appendChild(b);
  });
  const avail = pool(th, selArg(th), selLv()).length;
  $('#pool-hint').textContent = avail
    ? `${avail} question${avail > 1 ? 's' : ''} disponible${avail > 1 ? 's' : ''}`
    : 'Choisis au moins un chapitre';
  const nb = $('#n-chips'); nb.innerHTML = '';
  const std = N_OPTIONS.filter(x => x <= avail);
  const opts = (avail === 0 || std.includes(avail)) ? std : std.concat([avail]);
  const eff = Math.min(setup.n, avail);
  opts.forEach(x => {
    const b = el('button', 'pill' + (x === eff ? ' on' : ''), N_OPTIONS.includes(x) ? String(x) : `Toutes (${x})`);
    b.onclick = () => { setup.n = x; renderSetup(); };
    nb.appendChild(b);
  });
  const pp = $('#pl-panel'); pp.hidden = !(pending === 'public' || pending === 'private');
  const pc = $('#pl-chips'); pc.innerHTML = '';
  [2, 3, 4].forEach(x => {
    const b = el('button', 'pill' + (x === setup.max ? ' on' : ''), x === 2 ? '2 · duel' : `${x} joueurs`);
    b.onclick = () => { setup.max = x; renderSetup(); };
    pc.appendChild(b);
  });
  const go = $('#setup-go');
  go.disabled = avail === 0;
  go.textContent = pending === 'public' ? 'Créer le salon public' : pending === 'private' ? 'Créer le salon privé' : pending === 'rematch' ? 'Lancer le duel' : 'Lancer';
}
$('#chap-all').onclick = () => {
  const th = THEMES.find(t => t.key === setup.key);
  if (setup.sel.size === th.chapters.length) setup.sel.clear();
  else th.chapters.forEach((_, i) => setup.sel.add(i));
  renderSetup();
};
$('#setup-back').onclick = () => show('s-themes');
$('#setup-go').onclick = () => {
  const th = THEMES.find(t => t.key === setup.key);
  const chs = selArg(th), lv = selLv();
  const avail = pool(th, chs, lv).length;
  if (!avail) return;
  store.set('md_n', String(setup.n)); store.set('md_lv', JSON.stringify([...setup.lv]));
  if (pending === 'public' || pending === 'private') store.set('md_max', String(setup.max));
  const c = { themeKey: setup.key, n: Math.min(setup.n, avail), chs, lv };
  if (pending === 'solo') beginMatch({ mode: 'solo', ...c, seed: newSeed(), opp: { id: 'bot', name: 'Bot' } });
  else if (pending === 'public') openRoom(randomCode(), 'host', c, true, setup.max);
  else if (pending === 'private') openRoom(randomCode(), 'host', c, false, setup.max);
  else if (pending === 'rematch') hostStart(c);
};

/* ---------- Salon en ligne (Supabase Realtime) ---------- */
function randomCode(){
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => a[Math.floor(Math.random() * a.length)]).join('');
}

function openRoom(code, role, c, pub, max){
  leaveRoom();
  room = { code, role, cfg: c || null, joined: false, resync: false, opps: [], host: null, peers: [],
           pub: !!pub, max: max || 2, t0: Date.now(), auto: !!pub && role === 'host' };
  connect();
  showLobby();
  if (role === 'guest') setTimeout(() => {
    if (room && room.code === code && !room.host && $('#s-lobby').classList.contains('active'))
      $('#lb-status').textContent = 'Salon introuvable ou hôte absent. Vérifie le code.';
  }, 7000);
}

function connect(){
  if (room.ch){ try { sb.removeChannel(room.ch); } catch(e){} }
  const ch = sb.channel('mediduel:' + room.code, { config: { broadcast: { self: false }, presence: { key: me.id } } });
  room.ch = ch;
  ch.on('presence', { event: 'sync' }, onPresence);
  ['start', 'q', 'ans', 'end', 'rematch_req', 'need_state', 'state', 'full'].forEach(ev =>
    ch.on('broadcast', { event: ev }, ({ payload }) => onMsg(ev, payload || {})));
  ch.subscribe(status => {
    if (status === 'SUBSCRIBED'){
      room.joined = true;
      ch.track({ id: me.id, name: me.name, role: room.role, t: room.t0, max: room.role === 'host' ? room.max : undefined });
      if (room.resync){ room.resync = false; if (room.role === 'guest' && G) send('need_state', {}); }
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT'){
      room.joined = false; toast('Connexion perdue…');
    } else if (status === 'CLOSED'){ room.joined = false; }
  });
}

function leaveRoom(){
  if (room && room.ch){ try { sb.removeChannel(room.ch); } catch(e){} }
  room = null; pubUpdate();
}
function send(event, payload){
  if (room && room.ch && room.joined) room.ch.send({ type: 'broadcast', event, payload });
}

function onPresence(){
  if (!room) return;
  const seen = new Set();
  const others = Object.values(room.ch.presenceState()).flat()
    .filter(p => p && p.id && p.id !== me.id && !seen.has(p.id) && seen.add(p.id));
  if (room.role === 'host'){
    // Places limitées (room.max joueurs, hôte compris) : priorité à ceux déjà acceptés, puis par ordre d'arrivée.
    const guests = others.filter(p => p.role === 'guest').sort((a, b) => (a.t || 0) - (b.t || 0));
    const inGame = G && G.mode === 'online' ? new Set(G.players.map(p => p.id)) : null;
    const prev = new Set(room.opps.map(p => p.id));
    const order = [...guests.filter(p => prev.has(p.id)), ...guests.filter(p => !prev.has(p.id) && (!inGame || inGame.has(p.id)))];
    room.opps = order.slice(0, room.max - 1);
    const kept = new Set(room.opps.map(p => p.id));
    guests.filter(p => !kept.has(p.id) && !(inGame && inGame.has(p.id))).forEach(p => send('full', { to: p.id }));
  } else {
    room.host = others.find(p => p.role === 'host') || null;
    room.peers = others.filter(p => p.role === 'guest');
    if (room.host && room.host.max) room.max = room.host.max;
  }
  renderLobby(); pubUpdate();
  // Salon public : l'hôte lance tout seul dès que le salon est plein.
  if (room.role === 'host' && room.auto && room.opps.length >= room.max - 1 && !G){
    room.auto = false;
    setTimeout(() => { if (room && room.opps.length && !G) hostStart(room.cfg); }, 1200);
  }
}

function showLobby(){ renderLobby(); show('s-lobby'); }
function lobbySlot(p){
  const s = el('div', 'slot'), av = el('div', 'av'), nm = el('div', 'nm');
  if (p){ setAv(av, p.name); nm.textContent = p.name; }
  else { av.textContent = '?'; av.classList.add('ghost-av'); nm.textContent = 'En attente…'; }
  s.append(av, nm); return s;
}
function renderLobby(){
  if (!room) return;
  $('#lb-code').textContent = room.code;
  $('#lb-kind').textContent = (room.pub ? 'Salon public · code' : 'Code du salon privé') + (room.max > 2 ? ` · ${room.max} joueurs` : '');
  $('#lb-pubnote').hidden = !(room.pub && room.role === 'host');
  $('#lb-pubnote').textContent = room.max > 2
    ? `🌐 Ton salon apparaît dans la liste « Salons publics » de l'accueil. Le duel démarre tout seul quand les ${room.max} places sont prises — ou lance-le avant avec le bouton.`
    : "🌐 Ton salon apparaît dans la liste « Salons publics » de l'accueil : le premier qui clique sur « Rejoindre » joue contre toi, le duel démarre tout seul.";
  $('#btn-share').hidden = room.role !== 'host';
  setAv($('#lb-av-me'), me.name); $('#lb-nm-me').textContent = me.name;
  const others = room.role === 'host' ? room.opps : [room.host, ...room.peers].filter(Boolean);
  const box = $('#lb-opps'); box.innerHTML = '';
  box.classList.toggle('many', room.max > 2);
  for (let k = 0; k < Math.max(1, room.max - 1); k++) box.appendChild(lobbySlot(others[k]));
  const start = $('#lb-start');
  const cnt = room.max > 2 ? ` (${1 + room.opps.length}/${room.max})` : '';
  if (room.role === 'host'){
    start.hidden = false; start.disabled = !room.opps.length;
    start.textContent = room.max > 2 && room.opps.length ? `Lancer le duel à ${1 + room.opps.length}` : 'Lancer le duel';
    const names = room.opps.map(p => p.name).join(', ');
    $('#lb-status').textContent = (room.opps.length ? `${names} ${room.opps.length > 1 ? 'sont là' : 'est là'} !${cnt} ` : room.pub ? (room.max > 2 ? 'En attente d’adversaires… ' : 'En attente d’un adversaire… ') : 'Partage le code ou le lien. ') + cfgLabel(room.cfg);
  } else {
    start.hidden = true;
    const n = 1 + (room.host ? 1 : 0) + room.peers.length;
    $('#lb-status').textContent = room.host
      ? `Connecté au salon de ${room.host.name}${room.max > 2 ? ` (${n}/${room.max})` : ''}. Il va lancer le duel…`
      : 'Connexion au salon…';
  }
}
$('#lb-start').onclick = () => hostStart(room.cfg);
$('#lb-leave').onclick = () => { leaveRoom(); show('s-home'); };
$('#btn-share').onclick = async () => {
  const url = location.href.split('?')[0].split('#')[0] + '?room=' + room.code;
  const text = `Je te défie sur Supa BossuDeLaNaturu ! Code : ${room.code}`;
  if (navigator.share){ try { await navigator.share({ title: 'Supa BossuDeLaNaturu', text, url }); return; } catch(e){} }
  try { await navigator.clipboard.writeText(url); toast('Lien copié'); } catch(e){ toast(url); }
};

function hostStart(c){
  if (!room || room.role !== 'host' || !c) return;
  if (!room.opps.length){ toast("Aucun adversaire dans le salon"); return; }
  const seed = newSeed();
  room.cfg = c;
  const players = [{ id: me.id, name: me.name }, ...room.opps.map(p => ({ id: p.id, name: p.name }))];
  send('start', { theme: c.themeKey, seed, n: c.n, chs: c.chs, lv: c.lv || null, players });
  beginMatch({ mode: 'online', themeKey: c.themeKey, seed, n: c.n, chs: c.chs, lv: c.lv || null, players });
  pubUpdate();
}
function guestPlayers(p){
  if (Array.isArray(p.players) && p.players.length) return p.players;
  const h = room.host || { id: 'host', name: 'Adversaire' };
  return [{ id: h.id, name: h.name }, { id: me.id, name: me.name }];
}

function onMsg(ev, p){
  if (!room) return;
  switch (ev){
    case 'full':
      if (room.role !== 'guest' || p.to !== me.id || (G && G.mode === 'online')) return;
      toast('Ce salon est déjà complet'); leaveRoom(); show('s-home');
      break;
    case 'start': {
      if (room.role !== 'guest') return;
      const players = guestPlayers(p);
      if (!players.some(x => x.id === me.id)){ if (!G){ toast('Le duel a été lancé sans toi (salon complet)'); leaveRoom(); show('s-home'); } return; }
      room.cfg = { themeKey: p.theme, n: p.n, chs: p.chs || null, lv: p.lv || null };
      beginMatch({ mode: 'online', themeKey: p.theme, seed: p.seed, n: p.n, chs: p.chs || null, lv: p.lv || null, players });
      break;
    }
    case 'q':
      if (room.role !== 'guest') return;
      if (!G){ send('need_state', {}); return; }
      stopCountdown(); clearInterval(G.tick);
      showQuestion(p.i);
      break;
    case 'ans': {
      if (!G || G.mode !== 'online') return;
      const from = p.id || (G.players.find(x => x.id !== me.id) || {}).id;
      if (!from || from === me.id) return;
      G.answers[p.i] = G.answers[p.i] || {};
      G.answers[p.i][from] = { choice: p.choice, correct: p.correct, pts: p.pts };
      if (p.i === G.idx){ paint(); Sfx.opp(); }
      updateScores(); checkAdvance(p.i);
      break;
    }
    case 'end':
      if (G && room.role === 'guest' && !G.done) finish();
      break;
    case 'rematch_req':
      if (room.role === 'host' && G) hostStart(G.cfg);
      break;
    case 'need_state':
      if (room.role === 'host' && G && G.mode === 'online')
        send('state', { theme: G.cfg.themeKey, seed: G.seed, n: G.cfg.n, chs: G.cfg.chs, lv: G.cfg.lv || null, idx: G.idx, done: !!G.done,
          players: G.players, answers: G.answers.map(a => a || null) });
      break;
    case 'state': {
      if (room.role !== 'guest') return;
      const players = guestPlayers(p);
      if (!players.some(x => x.id === me.id)) return;
      if (!G || G.seed !== p.seed)
        beginMatch({ mode: 'online', themeKey: p.theme, seed: p.seed, n: p.n, chs: p.chs || null, lv: p.lv || null, players, skipCd: true });
      (p.answers || []).forEach((a, i) => {
        if (!a) return;
        G.answers[i] = G.answers[i] || {};
        Object.keys(a).forEach(id => { if (a[id] && !G.answers[i][id]) G.answers[i][id] = a[id]; });
      });
      if (p.done){ if (!G.done) finish(); return; }
      if (p.idx >= 0 && G.idx !== p.idx){
        stopCountdown(); clearInterval(G.tick);
        showQuestion(p.idx);
        if (myAns(p.idx)){ G.locked = true; clearInterval(G.tick); Sfx.stopTicking(); }
      }
      paint(); updateScores();
      break;
    }
  }
}

// Reprise après verrouillage du téléphone / coupure réseau
function tryReconnect(){
  if (!room || !sb || document.visibilityState !== 'visible') return;
  if (room.ch && room.ch.state === 'joined') return;
  room.joined = false; room.resync = true; connect();
}
document.addEventListener('visibilitychange', tryReconnect);
window.addEventListener('online', tryReconnect);

/* ---------- Salons publics ---------- */
// Canal commun : chaque hôte d'un salon public en attente s'y déclare (Presence) ; l'accueil affiche la liste.
const PUB = { ch: null, ready: false, list: [], tracked: false, refresh: null };

function pubInit(){
  if (!sb || (PUB.ch && PUB.ch.state !== 'closed' && PUB.ch.state !== 'errored')) return;
  if (PUB.ch){ try { sb.removeChannel(PUB.ch); } catch(e){} }
  const ch = sb.channel('mediduel:public', { config: { presence: { key: me.id } } });
  PUB.ch = ch; PUB.ready = false; PUB.tracked = false;
  ch.on('presence', { event: 'sync' }, pubSync);
  ch.subscribe(st => {
    if (st === 'SUBSCRIBED'){ PUB.ready = true; pubUpdate(); pubSync(); }
    else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED'){ PUB.ready = false; PUB.tracked = false; pubRender(); }
  });
}
// Mon salon public est-il ouvert (hôte, personne d'autre, pas de duel) ? -> visible dans la liste.
function pubUpdate(){
  if (!PUB.ch || !PUB.ready) return;
  const open = !!(room && room.pub && room.role === 'host' && room.opps.length < room.max - 1 && !G);
  if (open){
    const c = room.cfg;
    PUB.ch.track({ id: me.id, name: me.name, code: room.code, label: cfgLabel(c), color: (THEMES.find(t => t.key === c.themeKey) || {}).color,
                   since: room.t0, n: 1 + room.opps.length, max: room.max });
    PUB.tracked = true;
  } else if (PUB.tracked){ try { PUB.ch.untrack(); } catch(e){} PUB.tracked = false; }
}
function pubSync(){
  if (!PUB.ch) return;
  const seen = new Set();
  PUB.list = Object.values(PUB.ch.presenceState()).flat()
    .filter(p => p && p.id && p.code && p.id !== me.id && !seen.has(p.id) && seen.add(p.id))
    .sort((a, b) => (a.since || 0) - (b.since || 0));
  pubRender();
}
function ago(ts){
  const s = Math.max(0, Math.round((Date.now() - (ts || Date.now())) / 1000));
  return s < 60 ? "à l'instant" : `depuis ${Math.round(s / 60)} min`;
}
function pubRender(){
  const box = $('#pub-list'); if (!box) return;
  box.innerHTML = '';
  $('#pub-n').textContent = PUB.list.length;
  $('#pub-dot').classList.toggle('off', !PUB.list.length);
  if (!sb){ box.appendChild(el('div', 'mm-empty', 'Mode en ligne non configuré.')); return; }
  if (!PUB.ready){ box.appendChild(el('div', 'mm-empty', 'Connexion…')); return; }
  if (!PUB.list.length){
    box.appendChild(el('div', 'mm-empty', 'Aucun salon public pour l’instant. Crée le tien : il apparaîtra ici chez tout le monde.'));
    return;
  }
  PUB.list.forEach(p => {
    const row = el('div', 'mm-row');
    const av = el('div', 'av'); setAv(av, p.name);
    const info = el('div', 'mm-info');
    const pl = (p.max || 2) > 2 ? `👥 ${p.n || 1}/${p.max} · ` : '';
    info.append(el('span', 'mm-nm', p.name), el('span', 'mm-c', `${pl}${p.label || ''} · ${ago(p.since)}`));
    const b = el('button', 'btn primary', 'Rejoindre');
    b.onclick = () => { if (!needName() || !needOnline()) return; openRoom(p.code, 'guest'); };
    row.append(av, info, b); box.appendChild(row);
  });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pubInit(); });
window.addEventListener('online', pubInit);
pubInit(); pubRender();
clearInterval(PUB.refresh); PUB.refresh = setInterval(() => { if ($('#s-home').classList.contains('active')) pubRender(); }, 20000);


/* ---------- Duel (2 à 4 joueurs ; l'interface montre toujours toi contre le meilleur adversaire) ---------- */
const isDriver = () => G && (G.mode === 'solo' || G.mode === 'drill' || (room && room.role === 'host'));
const total = id => G.answers.reduce((s, a) => s + ((a && a[id] && a[id].pts) || 0), 0);
const myAns = i => G && G.answers[i] && G.answers[i][me.id];
const oppsOf = g => g.players.filter(p => p.id !== me.id);
function leader(){
  const o = oppsOf(G); if (!o.length) return null;
  return o.reduce((b, p) => total(p.id) > total(b.id) ? p : b, o[0]);
}
function ranking(){
  return G.players.map(p => ({ ...p, sc: total(p.id) })).sort((a, b) => b.sc - a.sc);
}

function beginMatch({ mode, themeKey, seed, n, chs, lv, players, opp, skipCd, questions, theme }){
  clearTimers();
  const th = theme || THEMES.find(t => t.key === themeKey);
  const qs = questions || build(themeKey, seed, n, chs, lv);
  if (!players) players = [{ id: me.id, name: me.name }].concat(opp ? [{ id: opp.id, name: opp.name }] : []);
  G = { mode, theme: th, seed, players, cfg: { themeKey, n, chs: chs || null, lv: lv || null }, questions: qs, nq: qs.length,
        idx: -1, answers: [], locked: true, adv: {}, done: false, lastTick: null };
  document.documentElement.style.setProperty('--accent', th.color);
  setAv($('#av-me'), me.name);  $('#nm-me').textContent = me.name;
  $('#s-game').classList.toggle('drill', mode === 'drill');
  $('#btn-next').hidden = true;
  $('#qtext').textContent = ''; $('#choices').innerHTML = ''; $('#exp').hidden = true;
  $('#chip-opp').textContent = ''; $('#qn').textContent = `0/${G.nq}`;
  updateScores();
  show('s-game');
  keepAwake();
  if (skipCd) return;
  countdown(() => { if (isDriver()) nextQ(0); });
}

function countdown(cb){
  const ov = $('#countdown'); let n = 3; ov.hidden = false; ov.textContent = n; Sfx.beep();
  G.cd = setInterval(() => {
    n--;
    if (n > 0){ ov.textContent = n; Sfx.beep(); }
    else { stopCountdown(); Sfx.go(); cb(); }
  }, 900);
}
function stopCountdown(){ if (G && G.cd){ clearInterval(G.cd); G.cd = null; } $('#countdown').hidden = true; }
function clearTimers(){ if (G){ clearInterval(G.tick); clearInterval(G.cd); clearTimeout(G.wd); clearTimeout(G.t2); clearTimeout(G.botT); } }

function nextQ(i){
  showQuestion(i);
  if (G.mode === 'online') send('q', { i });
}

function showQuestion(i){
  const g = G;
  g.idx = i; g.locked = false; g.qStart = performance.now(); g.lastTick = TIME; g.answers[i] = g.answers[i] || {};
  const q = g.questions[i], drill = g.mode === 'drill';
  $('#qn').textContent = `${i + 1}/${g.nq}` + (i === g.nq - 1 && !drill ? ' · ×2' : '') + ' ' + LVL[(q.d || 2) - 1].ic;
  $('#qtext').textContent = q.text;
  const box = $('#choices'); box.innerHTML = '';
  box.classList.toggle('vf', !!q.vf);
  q.choices.forEach((c, k) => {
    const b = document.createElement('button');
    b.className = 'ch' + (q.vf ? (k === 0 ? ' v' : ' f') : '');
    b.innerHTML = '<span class="lt"></span><span class="tx"></span><span class="tag"></span>';
    b.children[0].textContent = q.vf ? (k === 0 ? '✓' : '✗') : 'ABCD'[k]; b.children[1].textContent = c;
    b.onclick = () => answer(k);
    box.appendChild(b);
  });
  $('#exp').hidden = true; $('#btn-next').hidden = true;
  const bar = $('#bar'); bar.style.width = '100%'; bar.classList.remove('low'); bar.parentElement.classList.remove('urgent');
  clearInterval(g.tick);
  if (drill){ paint(); return; }   // révision des erreurs : pas de chrono
  g.tick = setInterval(() => {
    const rem = TIME - (performance.now() - g.qStart) / 1000;
    bar.style.width = Math.max(0, rem / TIME * 100) + '%';
    bar.classList.toggle('low', rem <= 5);
    bar.parentElement.classList.toggle('urgent', rem <= 5);
    if (rem <= 0){ answer(-1); return; }
    // tic-tac chaque seconde, deux fois par seconde pendant les 3 dernières
    const s = rem <= 3 ? Math.ceil(rem * 2) + 1000 : Math.ceil(rem);
    if (g.lastTick !== s && !g.locked){ g.lastTick = s; Sfx.tick(rem <= 5, rem <= 3); }
  }, 100);
  Sfx.startTicking(TIME);
  if (g.mode === 'solo') scheduleBot(i);
  if (isDriver() && g.mode === 'online'){
    clearTimeout(g.wd);
    // Garde-fou : un joueur qui ne répond jamais (déconnecté) compte comme « temps écoulé ».
    g.wd = setTimeout(() => {
      if (G !== g || g.idx !== i || !g.answers[i]) return;
      oppsOf(g).forEach(p => { if (!g.answers[i][p.id]) g.answers[i][p.id] = { choice: -1, correct: false, pts: 0 }; });
      paint(); updateScores(); checkAdvance(i);
    }, (TIME + 5) * 1000);
  }
  paint();
}

function points(ok, remaining, i){
  if (G.mode === 'drill') return ok ? 1 : 0;
  const pts = ok ? Math.round(60 + 40 * remaining / TIME) : 0;
  return i === G.nq - 1 ? pts * 2 : pts;
}

function answer(k){
  if (!G || G.locked) return;
  G.locked = true; clearInterval(G.tick);
  const i = G.idx, q = G.questions[i];
  const rem = Math.max(0, TIME - (performance.now() - G.qStart) / 1000);
  const ok = k === q.correct;
  const pts = points(ok, rem, i);
  G.answers[i][me.id] = { choice: k, correct: ok, pts };
  if (G.mode === 'online') send('ans', { i, id: me.id, choice: k, correct: ok, pts });
  Sfx.stopTicking();
  $('#bar').parentElement.classList.remove('urgent');
  if (ok) Sfx.correct(); else { if (k < 0) Sfx.ring(); else Sfx.wrong(); shake(); }
  if (navigator.vibrate) navigator.vibrate(ok ? 20 : [70, 40, 70, 40, 110]);
  if (G.mode === 'drill'){
    errMark(q, ok);
    const nb = $('#btn-next'); nb.hidden = false; nb.textContent = i < G.nq - 1 ? 'Question suivante →' : 'Voir le bilan';
  }
  paint(); updateScores(); checkAdvance(i);
  if (G.mode === 'solo' && G.botFire) G.botFire();
}
$('#btn-next').onclick = () => {
  if (!G || G.mode !== 'drill' || !myAns(G.idx)) return;
  if (G.idx < G.nq - 1) nextQ(G.idx + 1); else finish();
};

function shake(){
  const sc = $('#s-game');
  sc.classList.remove('shake'); void sc.offsetWidth; sc.classList.add('shake');
  setTimeout(() => sc.classList.remove('shake'), 500);
}

function paint(){
  if (!G || G.idx < 0) return;
  const i = G.idx, a = G.answers[i] || {}, q = G.questions[i], mine = a[me.id];
  const opps = oppsOf(G);
  $$('#choices .ch').forEach((b, k) => {
    b.disabled = !!mine;
    b.classList.remove('correct', 'wrong', 'dim');
    const tag = b.querySelector('.tag'); tag.textContent = '';
    if (mine){
      if (k === q.correct) b.classList.add('correct');
      else if (k === mine.choice) b.classList.add('wrong');
      else b.classList.add('dim');
      const who = opps.filter(p => a[p.id] && a[p.id].choice === k).map(p => p.name.slice(0, opps.length > 1 ? 6 : 8));
      tag.textContent = who.join(' · ');
    }
  });
  const exp = $('#exp'); exp.hidden = !mine;
  if (mine) exp.textContent = (mine.correct ? '✓ ' : '✗ ') + ((q.vf || !q.exp) ? q.choices[q.correct] + (q.exp ? '. ' : '') : '') + (q.exp || '');
  const chip = $('#chip-opp');
  if (opps.length === 1){
    const o = a[opps[0].id];
    if (o){
      chip.textContent = o.choice < 0 ? 'temps écoulé' : (o.correct ? '✓ juste' : '✗ faux');
      chip.className = 'chip ' + (o.choice < 0 ? '' : (o.correct ? 'ok' : 'ko'));
    } else { chip.textContent = ''; chip.className = 'chip'; }
  } else if (opps.length > 1){
    const done = opps.filter(p => a[p.id]).length;
    chip.textContent = done ? `${done}/${opps.length} ont répondu` : '';
    chip.className = 'chip' + (done === opps.length ? ' ok' : '');
  }
}

function updateScores(){
  $('#sc-me').textContent = total(me.id);
  const L = leader();
  if (L){
    setAv($('#av-opp'), L.name); $('#nm-opp').textContent = L.name; $('#sc-opp').textContent = total(L.id);
  }
  const mr = $('#mini-rank');
  mr.hidden = G.players.length <= 2;
  if (!mr.hidden){
    mr.innerHTML = '';
    ranking().forEach((p, k) => {
      const s = el('span', 'mr-i' + (p.id === me.id ? ' me' : ''));
      s.append(el('b', '', `${k + 1}.`), document.createTextNode(` ${p.name} `), el('em', '', String(p.sc)));
      mr.appendChild(s);
    });
  }
}

// Seul l'hôte (ou le mode solo) fait avancer la partie, quand tout le monde a répondu.
function checkAdvance(i){
  if (!isDriver() || G.mode === 'drill') return;
  const g = G, a = g.answers[i];
  if (!a || !g.players.every(p => a[p.id]) || g.adv[i]) return;
  g.adv[i] = true; clearTimeout(g.wd);
  g.t2 = setTimeout(() => {
    if (G !== g) return;
    if (i < g.nq - 1) nextQ(i + 1);
    else { if (g.mode === 'online') send('end', {}); finish(); }
  }, REVEAL_MS);
}

function scheduleBot(i){
  const g = G, q = g.questions[i];
  const t = 2500 + Math.random() * 13000, ok = Math.random() < 0.65;
  // En entraînement, le bot répond tout de suite si tu réponds avant lui (ses points restent ceux de son temps prévu).
  const fire = g.botFire = () => {
    clearTimeout(g.botT); g.botFire = null;
    if (G !== g || g.idx !== i || g.answers[i].bot) return;
    const wrong = q.choices.map((_, x) => x).filter(x => x !== q.correct);
    const choice = ok ? q.correct : wrong[Math.floor(Math.random() * wrong.length)];
    g.answers[i].bot = { choice, correct: ok, pts: points(ok, TIME - t / 1000, i) };
    paint(); updateScores(); Sfx.opp(); checkAdvance(i);
  };
  g.botT = setTimeout(fire, t);
}

/* ---------- Résultats & revue des questions ---------- */
function finish(){
  if (!G || G.done) return;
  G.done = true; clearTimers(); G.locked = true; $('#bar').parentElement.classList.remove('urgent'); Sfx.stopTicking();
  $('#btn-next').hidden = true;
  const drill = G.mode === 'drill';
  const good = G.answers.filter(a => a && a[me.id] && a[me.id].correct).length;
  const v = $('#verdict');
  const fin = $('#s-result .final'), rk = $('#rf-rank');
  if (drill){
    const left = G.nq - good;
    v.textContent = `${good}/${G.nq} justes`;
    v.className = 'verdict ' + (good === G.nq ? 'win' : good >= G.nq / 2 ? 'draw' : 'lose');
    good === G.nq ? Sfx.win() : Sfx.draw();
    fin.hidden = true; rk.hidden = true;
    $('#rv-sum').textContent = good === G.nq ? 'Toutes corrigées : elles sortent de ta liste d’erreurs 🎉'
      : `${good} question${good > 1 ? 's' : ''} corrigée${good > 1 ? 's' : ''} (retirée${good > 1 ? 's' : ''} de ta liste), ${left} encore à revoir.`;
  } else {
    const R = ranking(), m = total(me.id);
    const pos = 1 + R.filter(p => p.sc > m).length, tied = R.filter(p => p.sc === m).length > 1;
    const L = leader(), o = total(L.id);
    if (G.players.length <= 2){
      v.textContent = m > o ? 'Victoire !' : m < o ? 'Défaite' : 'Égalité';
      v.className = 'verdict ' + (m > o ? 'win' : m < o ? 'lose' : 'draw');
    } else {
      v.textContent = pos === 1 ? (tied ? 'Égalité en tête' : 'Victoire !') : `${pos}e sur ${G.players.length}`;
      v.className = 'verdict ' + (pos === 1 ? (tied ? 'draw' : 'win') : 'lose');
    }
    (pos === 1 && !tied) ? Sfx.win() : pos === 1 ? Sfx.draw() : Sfx.lose();
    fin.hidden = false;
    setAv($('#rf-av-me'), me.name);   $('#rf-nm-me').textContent = me.name;   $('#rf-sc-me').textContent = m;
    setAv($('#rf-av-opp'), L.name); $('#rf-nm-opp').textContent = L.name; $('#rf-sc-opp').textContent = o;
    rk.hidden = G.players.length <= 2; rk.innerHTML = '';
    if (!rk.hidden) R.forEach((p, k) => {
      const r = el('div', 'rk-row' + (p.id === me.id ? ' me' : ''));
      const av = el('div', 'av sm'); setAv(av, p.name);
      r.append(el('span', 'rk-n', ['🥇', '🥈', '🥉'][k] || String(k + 1)), av, el('span', 'rk-nm', p.name), el('span', 'rk-sc', String(p.sc)));
      rk.appendChild(r);
    });
    $('#rv-sum').textContent = `${good}/${G.nq} bonnes réponses · ${cfgLabel(G.cfg)}`;
    histSave();
  }
  renderReview(false);
  const isGuest = G.mode === 'online' && room && room.role === 'guest';
  $('#btn-other').hidden = isGuest || drill;
  const rm = $('#btn-rematch'); rm.disabled = false;
  rm.textContent = drill ? (good < G.nq ? 'Revoir les ratées' : 'Encore une série') : 'Revanche';
  const missed = G.questions.filter((q, i) => !(myAns(i) && myAns(i).correct));
  const dr = $('#btn-drill-this'); dr.hidden = drill || !missed.length;
  dr.textContent = `📕 Réviser mes ${missed.length} erreur${missed.length > 1 ? 's' : ''} de ce duel`;
  $('#rv-hint').textContent = drill ? 'Touche une question pour revoir la réponse et l’explication.'
    : G.players.length > 2 ? "Touche une question pour voir la réponse et l'explication. À droite : toi, puis combien d'adversaires ont juste."
    : "Touche une question pour voir la réponse et l'explication. ✓/✗ et points : toi, puis ton adversaire.";
  show('s-result');
  if (G.mode === 'online' && room && room.role === 'host') saveMatch();
}

function renderReview(onlyErr){
  $('#rv-all').classList.toggle('on', !onlyErr);
  $('#rv-err').classList.toggle('on', !!onlyErr);
  const box = $('#review'); box.innerHTML = '';
  const opps = oppsOf(G);
  const mark = r => r ? `${r.correct ? '✓' : '✗'} ${r.pts}` : '–';
  const cls = r => r ? (r.correct ? 'ok' : 'ko') : '';
  G.questions.forEach((q, i) => {
    const a = G.answers[i] || {}, mine = a[me.id];
    const okMe = !!(mine && mine.correct);
    if (onlyErr && okMe) return;
    const d = el('details', 'rv ' + (okMe ? 'ok' : 'ko'));
    const s = el('summary');
    let oCell;
    if (opps.length === 1) oCell = el('span', 'rv-o ' + cls(a[opps[0].id]), mark(a[opps[0].id]));
    else if (opps.length > 1){
      const n = opps.filter(p => a[p.id] && a[p.id].correct).length;
      oCell = el('span', 'rv-o ' + (n ? 'ok' : 'ko'), `✓ ${n}/${opps.length}`);
    } else oCell = el('span', 'rv-o', '');
    s.append(el('span', 'rv-n', 'Q' + (i + 1)), el('span', 'rv-t', q.text), el('span', 'rv-m ' + cls(mine), G.mode === 'drill' ? (mine ? (mine.correct ? '✓' : '✗') : '–') : mark(mine)), oCell);
    const b = el('div', 'rv-b');
    if (q.chap) b.appendChild(el('div', 'rv-ch', q.chap));
    b.appendChild(el('div', 'rv-a ok', '✓ ' + q.choices[q.correct]));
    if (mine && !mine.correct)
      b.appendChild(el('div', 'rv-a ko', 'Ta réponse : ' + (mine.choice >= 0 ? q.choices[mine.choice] : 'temps écoulé')));
    opps.forEach(p => {
      const r = a[p.id]; if (!r) return;
      b.appendChild(el('div', 'rv-a', `${p.name} : ${r.choice >= 0 ? q.choices[r.choice] : 'temps écoulé'}${r.correct ? ' ✓' : ''}`));
    });
    b.appendChild(el('div', 'rv-e', q.exp));
    d.append(s, b); box.appendChild(d);
  });
  if (!box.children.length) box.appendChild(el('p', 'hint center', 'Aucune erreur, bravo !'));
}
$('#rv-all').onclick = () => { if (G) renderReview(false); };
$('#rv-err').onclick = () => { if (G) renderReview(true); };

// Tableau des scores : une ligne « duel » par paire de joueurs (à 3 ou 4, chacun affronte chacun).
function saveMatch(){
  if (!sb) return;
  try {
    const R = G.players.map(p => ({ name: p.name, sc: total(p.id) }));
    const rows = [];
    for (let x = 0; x < R.length; x++) for (let y = x + 1; y < R.length; y++)
      rows.push({ room: room.code, theme: G.theme.key, host_name: R[x].name, guest_name: R[y].name, host_score: R[x].sc, guest_score: R[y].sc });
    sb.from('matches').insert(rows).then(() => {}, () => {});
  } catch(e){}
}

$('#btn-rematch').onclick = () => {
  if (!G) return;
  if (G.mode === 'solo') beginMatch({ mode: 'solo', ...G.cfg, seed: newSeed(), players: G.players });
  else if (G.mode === 'drill'){
    const again = G.questions.filter((q, i) => !(myAns(i) && myAns(i).correct));
    startDrill(again.length ? again.map(q => q.src) : errList(G.drillKey), G.drillKey);
  }
  else if (room && room.role === 'host') hostStart(G.cfg);
  else if (room){ send('rematch_req', {}); const b = $('#btn-rematch'); b.disabled = true; b.textContent = "Demande envoyée…"; }
};
$('#btn-other').onclick = () => {
  pending = (G && G.mode === 'solo') ? 'solo' : 'rematch';
  renderThemes(); show('s-themes');
};
$('#btn-drill-this').onclick = () => {
  if (!G) return;
  const missed = G.questions.filter((q, i) => !(myAns(i) && myAns(i).correct)).map(q => errItem(q, G.theme.key));
  leaveRoom(); startDrill(missed, null);
};
function goHome(){ clearTimers(); Sfx.stopTicking(); G = null; leaveRoom(); document.documentElement.style.removeProperty('--accent'); show('s-home'); homeCounts(); }
$('#btn-home').onclick = goHome;
$('#btn-quit').onclick = () => { if (G && G.mode === 'drill'){ if (G.answers.some(a => a && a[me.id])) finish(); else goHome(); return; } if (confirm('Quitter le duel ?')) goHome(); };


/* ---------- Historique des challenges & liste d'erreurs (gardés sur cet appareil) ---------- */
const HIST_MAX = 100;
const jget = (k, d) => { try { const v = JSON.parse(store.get(k) || 'null'); return v == null ? d : v; } catch(e){ return d; } };
const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch(e){ return false; } };
const errKey = (th, text) => th + '|' + text;

// Une question telle qu'on la garde : texte, propositions, bonne réponse, explication…
function errItem(q, th, mine){
  return { th, q: q.text, c: q.choices, k: q.correct, e: q.exp || '', ch: q.chap || '', d: q.d || 2, vf: !!q.vf,
           a: mine ? mine.choice : -1 };
}
function errAll(){ return jget('md_err', {}); }
function errList(th){
  const E = errAll();
  return Object.values(E).filter(x => !th || x.th === th).sort((a, b) => (b.n || 1) - (a.n || 1) || (b.t || 0) - (a.t || 0));
}
// Bonne réponse => la question sort de la liste ; ratée => elle y entre (ou son compteur monte).
function errMark(q, ok){
  const src = q.src || errItem(q, G.theme.key);
  const E = errAll(), k = errKey(src.th, src.q);
  if (ok) delete E[k];
  else E[k] = { ...src, a: undefined, n: ((E[k] && E[k].n) || 0) + 1, t: Date.now() };
  jset('md_err', E);
}

function histSave(){
  if (!G || G.mode === 'drill') return;
  const R = ranking(), m = total(me.id);
  const missed = [];
  const E = errAll();
  G.questions.forEach((q, i) => {
    const mine = myAns(i), it = errItem(q, G.theme.key, mine), k = errKey(it.th, it.q);
    if (mine && mine.correct){ delete E[k]; return; }
    missed.push(it);
    E[k] = { ...it, a: undefined, n: ((E[k] && E[k].n) || 0) + 1, t: Date.now() };
  });
  jset('md_err', E);
  const h = jget('md_hist', []);
  h.unshift({ t: Date.now(), mode: G.mode, th: G.theme.key, label: cfgLabel(G.cfg), n: G.nq,
              good: G.nq - missed.length, players: R.map(p => ({ name: p.name, sc: p.sc, me: p.id === me.id })),
              pos: 1 + R.filter(p => p.sc > m).length, miss: missed });
  while (h.length > HIST_MAX) h.pop();
  while (!jset('md_hist', h) && h.length > 5) h.splice(Math.floor(h.length / 2));   // stockage plein : on garde les plus récents
}

function homeCounts(){
  const n = Object.keys(errAll()).length, h = jget('md_hist', []).length;
  $('#btn-err').textContent = n ? `📕 Mes erreurs (${n})` : '📕 Mes erreurs';
  $('#btn-hist').textContent = h ? `🕘 Historique (${h})` : '🕘 Historique';
  const r = $('#rev-err'); if (r){ r.hidden = !n; r.textContent = `📕 Réviser mes ${n} question${n > 1 ? 's' : ''} ratée${n > 1 ? 's' : ''}`; }
}

const fmtDate = t => { const d = new Date(t); return d.toLocaleDateString('fr-BE', { day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' }); };
function histResult(h){
  const meP = h.players.find(p => p.me) || { sc: 0 };
  const others = h.players.filter(p => !p.me);
  if (!others.length) return { t: '', c: '' };
  if (h.players.length <= 2){
    const o = others[0].sc;
    return { t: (meP.sc > o ? 'Victoire' : meP.sc < o ? 'Défaite' : 'Égalité') + ` ${meP.sc}–${o}`, c: meP.sc > o ? 'ok' : meP.sc < o ? 'ko' : '' };
  }
  return { t: `${h.pos}e sur ${h.players.length} · ${meP.sc} pts`, c: h.pos === 1 ? 'ok' : 'ko' };
}

function histRender(){
  const H = jget('md_hist', []), box = $('#hist-list'); box.innerHTML = '';
  const n = Object.keys(errAll()).length;
  const eb = $('#hist-err'); eb.disabled = !n; eb.textContent = n ? `📕 Réviser mes erreurs (${n} questions)` : '📕 Aucune erreur à réviser';
  $('#hist-clear').hidden = !H.length;
  if (!H.length){ box.appendChild(el('div', 'mm-empty', 'Aucun challenge pour l’instant. Tes duels (en ligne ou contre le bot) apparaîtront ici avec les questions ratées.')); return; }
  H.forEach((h, idx) => {
    const th = THEMES.find(t => t.key === h.th) || { icon: '❔', color: '#94a3b8' };
    const r = histResult(h);
    const row = el('button', 'hs-row');
    row.style.setProperty('--c', th.color);
    const info = el('span', 'hs-info');
    const opp = h.players.filter(p => !p.me).map(p => p.name).join(', ');
    info.append(el('span', 'hs-t', `${h.mode === 'solo' ? '🤖' : '🌐'} ${h.label}`),
                el('span', 'hs-s', `${fmtDate(h.t)} · contre ${opp}`),
                el('span', 'hs-r ' + r.c, r.t));
    const miss = el('span', 'hs-m' + (h.miss.length ? '' : ' ok'), h.miss.length ? `✗ ${h.miss.length}` : '✓');
    row.append(el('span', 'hs-ic', th.icon), info, miss);
    row.onclick = () => histOpen(idx);
    box.appendChild(row);
  });
}

function histOpen(idx){
  const h = jget('md_hist', [])[idx]; if (!h) return;
  const th = THEMES.find(t => t.key === h.th) || { icon: '❔', name: h.th, color: '#94a3b8' };
  document.documentElement.style.setProperty('--accent', th.color);
  $('#hd-title').textContent = `${th.icon} ${th.name}`;
  const r = histResult(h);
  $('#hd-sum').textContent = `${fmtDate(h.t)} · ${h.mode === 'solo' ? 'entraînement contre le bot' : 'en ligne'} · ${h.good}/${h.n} justes`;
  $('#hd-res').textContent = r.t; $('#hd-res').className = 'hd-res ' + r.c;
  const pl = $('#hd-players'); pl.innerHTML = '';
  [...h.players].sort((a, b) => b.sc - a.sc).forEach((p, k) => {
    const row = el('div', 'rk-row' + (p.me ? ' me' : ''));
    const av = el('div', 'av sm'); setAv(av, p.name);
    row.append(el('span', 'rk-n', ['🥇', '🥈', '🥉'][k] || String(k + 1)), av, el('span', 'rk-nm', p.name), el('span', 'rk-sc', String(p.sc)));
    pl.appendChild(row);
  });
  const E = errAll();
  const b = $('#hd-drill'); b.hidden = !h.miss.length;
  b.textContent = `🔁 Réviser ces ${h.miss.length} erreur${h.miss.length > 1 ? 's' : ''}`;
  b.onclick = () => startDrill(h.miss, null);
  const box = $('#hd-miss'); box.innerHTML = '';
  $('#hd-mh').textContent = h.miss.length ? `Questions ratées (${h.miss.length})` : 'Aucune question ratée 🎉';
  h.miss.forEach((m, i) => {
    const fixed = !E[errKey(m.th, m.q)];
    const d = el('details', 'rv ko');
    const s = el('summary');
    s.append(el('span', 'rv-n', '✗'), el('span', 'rv-t', m.q), el('span', 'rv-m ' + (fixed ? 'ok' : ''), fixed ? 'corrigée' : ''), el('span', 'rv-o', ''));
    const bd = el('div', 'rv-b');
    if (m.ch) bd.appendChild(el('div', 'rv-ch', m.ch));
    bd.appendChild(el('div', 'rv-a ok', '✓ ' + m.c[m.k]));
    bd.appendChild(el('div', 'rv-a ko', 'Ta réponse : ' + (m.a >= 0 ? m.c[m.a] : 'temps écoulé')));
    if (m.e) bd.appendChild(el('div', 'rv-e', m.e));
    d.append(s, bd); box.appendChild(d);
  });
  show('s-hist-d');
}

function errRender(){
  const all = errList(null), g = $('#err-grid'); g.innerHTML = '';
  $('#err-hint').textContent = all.length
    ? `${all.length} question${all.length > 1 ? 's' : ''} ratée${all.length > 1 ? 's' : ''} à revoir. Sans chrono, avec l'explication après chaque réponse. Une question réussie sort de la liste ; les plus souvent ratées passent en premier (${DRILL_N} par série).`
    : 'Aucune erreur à revoir pour l’instant. Les questions que tu rates en duel ou contre le bot arrivent ici.';
  if (!all.length) return;
  const card = (icon, name, n, color, key) => {
    const b = document.createElement('button');
    b.className = 'tcard'; b.style.setProperty('--c', color);
    b.innerHTML = `<span class="ti">${icon}</span><span class="tn">${esc(name)}</span><span class="tc">${n} à revoir</span>`;
    b.onclick = () => startDrill(errList(key), key);
    g.appendChild(b);
  };
  card('📕', 'Toutes les matières', all.length, '#f87171', null);
  THEMES.forEach(t => { const n = all.filter(x => x.th === t.key).length; if (n) card(t.icon, t.name, n, t.color, t.key); });
}

const DRILL_N = 20;
function startDrill(items, key){
  items = (items || []).filter(Boolean);
  if (!items.length){ toast('Rien à réviser ici'); return; }
  const top = items.slice(0, Math.max(DRILL_N, 0));
  const pick = shuffle(top.length > DRILL_N ? top.slice(0, DRILL_N) : top, Math.random);
  const qs = pick.map(x => {
    if (x.vf) return { text: x.q, choices: x.c, correct: x.k, exp: x.e, chap: x.ch, vf: true, d: x.d, src: x };
    const perm = shuffle(x.c.map((_, j) => j), Math.random);
    return { text: x.q, choices: perm.map(p => x.c[p]), correct: perm.indexOf(x.k), exp: x.e, chap: x.ch, d: x.d, src: x };
  });
  const ths = [...new Set(pick.map(x => x.th))];
  const one = ths.length === 1 && THEMES.find(t => t.key === ths[0]);
  const theme = one || { key: 'err', name: 'Mes erreurs', color: '#f87171', icon: '📕' };
  leaveRoom();
  beginMatch({ mode: 'drill', themeKey: theme.key, seed: 0, n: qs.length, questions: qs, theme, players: [{ id: me.id, name: me.name }] });
  G.drillKey = key;
}

$('#btn-hist').onclick = () => { histRender(); show('s-hist'); };
$('#btn-err').onclick = () => { errRender(); show('s-err'); };
$('#hist-back').onclick = () => { show('s-home'); homeCounts(); };
$('#hist-err').onclick = () => { errRender(); show('s-err'); };
$('#hist-clear').onclick = () => { if (confirm("Effacer tout l'historique des challenges ? (ta liste d'erreurs à revoir est gardée)")){ jset('md_hist', []); histRender(); } };
$('#hd-back').onclick = () => { document.documentElement.style.removeProperty('--accent'); histRender(); show('s-hist'); };
$('#err-back').onclick = () => { document.documentElement.style.removeProperty('--accent'); show('s-home'); homeCounts(); };
homeCounts();


/* ---------- Tableau des scores (victoires / défaites par joueur) ---------- */
const Board = { rows: null, theme: 'all', err: null };
const normName = n => String(n || '').trim().toLowerCase();

async function boardLoad(){
  Board.rows = null; Board.err = null; boardRender();
  if (!sb){ Board.err = "Mode en ligne non configuré (voir config.js)."; boardRender(); return; }
  try {
    const all = [];
    for (let from = 0; from < 20000; from += 1000){
      const { data, error } = await sb.from('matches')
        .select('theme,host_name,guest_name,host_score,guest_score')
        .order('created_at', { ascending: false }).range(from, from + 999);
      if (error) throw error;
      all.push(...data);
      if (data.length < 1000) break;
    }
    Board.rows = all;
  } catch(e){
    Board.err = /matches|relation|schema/i.test((e && e.message) || '')
      ? "La table des duels n'existe pas encore : colle supabase-setup.sql dans Supabase > SQL Editor."
      : "Impossible de charger les scores pour l'instant.";
  }
  boardRender();
}

function boardStats(rows){
  const P = new Map();
  const get = n => {
    const k = normName(n);
    if (!P.has(k)) P.set(k, { name: String(n).trim(), w: 0, l: 0, d: 0, pts: 0 });
    return P.get(k);
  };
  rows.forEach(r => {
    if (normName(r.host_name) === normName(r.guest_name)) return;
    const h = get(r.host_name), g = get(r.guest_name);
    h.pts += r.host_score; g.pts += r.guest_score;
    if (r.host_score > r.guest_score){ h.w++; g.l++; }
    else if (r.host_score < r.guest_score){ g.w++; h.l++; }
    else { h.d++; g.d++; }
  });
  return [...P.values()].map(p => ({ ...p, n: p.w + p.l + p.d, pct: (p.w + p.l + p.d) ? p.w / (p.w + p.l + p.d) : 0 }))
    .sort((a, b) => b.w - a.w || b.pct - a.pct || a.l - b.l || b.pts - a.pts);
}

function boardRender(){
  const f = $('#board-filter'); f.innerHTML = '';
  const used = new Set((Board.rows || []).map(r => r.theme));
  const opts = [{ key: 'all', name: 'Toutes les matières' }, ...THEMES.filter(t => used.has(t.key)).map(t => ({ key: t.key, name: t.icon + ' ' + t.name }))];
  if (!opts.some(o => o.key === Board.theme)) Board.theme = 'all';
  opts.forEach(o => {
    const b = el('button', 'pill' + (o.key === Board.theme ? ' on' : ''), o.name);
    b.onclick = () => { Board.theme = o.key; boardRender(); };
    f.appendChild(b);
  });
  const box = $('#board'); box.innerHTML = '';
  if (Board.err){ box.appendChild(el('p', 'hint center', Board.err)); return; }
  if (!Board.rows){ box.appendChild(el('p', 'hint center', 'Chargement…')); return; }
  const rows = Board.theme === 'all' ? Board.rows : Board.rows.filter(r => r.theme === Board.theme);
  const st = boardStats(rows);
  if (!st.length){ box.appendChild(el('p', 'hint center', 'Aucun duel joué pour l\'instant. Le premier à gagner prend la tête !')); return; }
  const head = el('div', 'bd-row bd-head');
  ['#', 'Joueur', 'V', 'D', 'N', '%'].forEach(t => head.appendChild(el('span', '', t)));
  box.appendChild(head);
  st.forEach((p, i) => {
    const r = el('div', 'bd-row' + (normName(p.name) === normName(me.name) ? ' me' : ''));
    const medal = ['🥇', '🥈', '🥉'][i] || String(i + 1);
    const who = el('span', 'bd-who'); const av = el('div', 'av sm'); setAv(av, p.name);
    who.append(av, el('span', 'bd-nm', p.name));
    r.append(el('span', 'bd-rk', medal), who, el('span', 'bd-w', p.w), el('span', 'bd-l', p.l),
             el('span', 'bd-d', p.d), el('span', 'bd-p', Math.round(p.pct * 100) + '%'));
    box.appendChild(r);
  });
}
$('#btn-board').onclick = () => { show('s-board'); boardLoad(); };
$('#board-back').onclick = () => show('s-home');


/* ---------- Révision : résumés de cours avec bulles de définitions ---------- */
const REV = { cur: null, loading: {} };
const revIndex = window.REVISION_INDEX || [];

function revRenderList(){
  renderFolders({
    box: $('#rev-list'), items: revIndex, key: 'md_nav_rev', title: $('#rev-title'), leafTitle: 'Fiches résumés',
    count: list => plural(list.length, 'cours'),
    leaf: r => {
      const b = document.createElement('button');
      b.className = 'tcard'; b.style.setProperty('--c', r.color);
      b.innerHTML = `<span class="ti">${r.icon}</span><span class="tn">${esc(r.title)}</span><span class="tc">${r.nsec} parties · ${r.nterms} mots expliqués</span>`;
      b.onclick = () => revOpen(r.key);
      return b;
    }
  });
}

function revLoad(key){
  if (window.REVISION && window.REVISION[key]) return Promise.resolve(window.REVISION[key]);
  if (REV.loading[key]) return REV.loading[key];
  return REV.loading[key] = new Promise((ok, ko) => {
    const sc = document.createElement('script');
    sc.src = 'revision/' + key + '.js';
    sc.onload = () => (window.REVISION && window.REVISION[key]) ? ok(window.REVISION[key]) : ko();
    sc.onerror = () => { delete REV.loading[key]; ko(); };
    document.head.appendChild(sc);
  });
}

async function revOpen(key){
  let d;
  try { d = await revLoad(key); } catch(e){ toast('Impossible de charger ce cours'); return; }
  REV.cur = d;
  document.documentElement.style.setProperty('--accent', d.color);
  $('#revr-title').textContent = d.icon + ' ' + d.title;
  const toc = $('#revr-toc'); toc.innerHTML = ''; toc.hidden = true;
  d.toc.forEach((t, i) => {
    const a = el('button', 'rv-toc-i', t);
    a.onclick = () => { toc.hidden = true; const h = document.getElementById('s' + i); if (h) h.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    toc.appendChild(a);
  });
  $('#revr-doc').innerHTML = d.html;
  document.body.classList.add('reading');
  show('s-rev-read');
  glHide();
}
$('#btn-rev').onclick = () => { revRenderList(); homeCounts(); show('s-rev'); };
$('#rev-hero-sub').textContent = `${revIndex.length} cours · mots clés expliqués en bulle`;

/* ---------- Paquets Anki : choix à la carte ---------- */
const DECKS = window.ANKI_DECKS || [];
function ankiOpen(){
  const box = $('#anki-list'); box.innerHTML = '';
  DECKS.forEach((d, i) => {
    const lab = el('label', 'anki-it');
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.dataset.i = i;
    lab.append(cb, el('span', 'anki-ic', d.icon), el('span', 'anki-nm', d.label), el('small', 'anki-sz', d.size));
    box.appendChild(lab);
  });
  $('#anki-dlg').hidden = false;
}
function ankiClose(){ $('#anki-dlg').hidden = true; }
$('#btn-anki').onclick = ankiOpen;
$('#anki-x').onclick = ankiClose;
$('#anki-dlg').onclick = e => { if (e.target.id === 'anki-dlg') ankiClose(); };
$('#anki-go').onclick = () => {
  const sel = $$('#anki-list input:checked').map(c => DECKS[+c.dataset.i]);
  if (!sel.length){ toast('Coche au moins un paquet'); return; }
  // un lien par paquet, avec un petit délai pour que le navigateur accepte plusieurs téléchargements
  sel.forEach((d, k) => setTimeout(() => {
    const a = document.createElement('a'); a.href = d.file; a.download = d.name;
    document.body.appendChild(a); a.click(); a.remove();
  }, k * 600));
  ankiClose();
  toast(sel.length > 1 ? `${sel.length} paquets en téléchargement` : 'Téléchargement lancé');
};
$('#rev-err').onclick = () => { errRender(); show('s-err'); };
$('#rev-back').onclick = () => {
  const nav = navGet('md_nav_rev');
  if (navUp(nav, revIndex)){ store.set('md_nav_rev', JSON.stringify(nav)); revRenderList(); return; }
  show('s-home');
};
$('#revr-back').onclick = () => { glHide(); document.body.classList.remove('reading'); document.documentElement.style.removeProperty('--accent'); show('s-rev'); };
$('#revr-toc-btn').onclick = () => { const t = $('#revr-toc'); t.hidden = !t.hidden; };
$('#revr-up').onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });

/* Bulle : définition + images d'exemple (Wikipédia, chargées à la demande) */
const GL = { el: null, t: null, hideT: null, cache: {} };
const canHover = window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches;
const BAD_IMG = /(icon|logo|flag|drapeau|symbol|disambig|question_book|nuvola|crystal|commons-|wikiquote|wiktionary|wikibooks|wikiversity|edit-clear|padlock|ambox|portal|star_of_life|stub|loudspeaker|speaker|increase|decrease|steady|red_pog|blue_pog|searchtool|info_simple|emblem|oojs|gnome|p_medicine|caduceus|rod_of_asclepius)/i;

function wikiImages(title){
  if (!title) return Promise.resolve(null);
  if (GL.cache[title]) return GL.cache[title];
  const api = 'https://fr.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&redirects=1&titles=' + encodeURIComponent(title);
  const page = 'https://fr.wikipedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_'));
  const get = async u => { try { const r = await fetch(u); return r.ok ? await r.json() : null; } catch(e){ return null; } };
  return GL.cache[title] = (async () => {
    const [lead, all] = await Promise.all([
      get(api + '&action=query&prop=pageimages&piprop=thumbnail&pithumbsize=400'),
      get(api + '&action=query&generator=images&gimlimit=25&prop=imageinfo&iiprop=url|mime&iiurlwidth=360')
    ]);
    const imgs = [];
    const p0 = lead && lead.query && lead.query.pages && lead.query.pages[0];
    if (p0 && p0.missing) return { imgs, page: null };
    if (p0 && p0.thumbnail) imgs.push(p0.thumbnail.source);
    const files = (all && all.query && all.query.pages) || [];
    files.forEach(f => {
      const ii = (f.imageinfo || [])[0]; if (!ii || imgs.length >= 3) return;
      if (BAD_IMG.test(f.title || '') || !/image\/(jpeg|png|svg|gif|webp)/.test(ii.mime || '')) return;
      const u = ii.thumburl || ii.url;
      const key = s => decodeURIComponent((s || '').split('/').pop()).replace(/^\d+px-/, '').replace(/\.png$/, '');
      if (u && !imgs.some(x => key(x) === key(u))) imgs.push(u);
    });
    return { imgs, page };
  })();
}

function glShow(span){
  if (!REV.cur) return;
  const t = REV.cur.gl[span.dataset.t]; if (!t) return;
  clearTimeout(GL.hideT);
  if (GL.t === span && !$('#gl-pop').hidden) return;
  $$('.gl.on').forEach(x => x.classList.remove('on'));
  span.classList.add('on');
  GL.t = span;
  const pop = $('#gl-pop');
  const shown = span.textContent.trim();
  $('#gl-n').textContent = shown.charAt(0).toUpperCase() + shown.slice(1);
  const note = (REV.cur.ctx || {})[span.dataset.s + ':' + span.dataset.t] || (REV.cur.ctx || {})['*:' + span.dataset.t];
  const cx = $('#gl-ctx'); cx.textContent = note || ''; cx.hidden = !note;
  $('#gl-d').textContent = t.d;
  const xs = t.x || {}; const xp = xs[shown] || xs[Object.keys(xs).find(k => k.toLowerCase() === shown.toLowerCase())] || '';
  const xe = $('#gl-xp'); xe.textContent = xp; xe.hidden = !xp;
  const box = $('#gl-img'); box.innerHTML = ''; const src = $('#gl-src'); src.hidden = true;
  if (t.w){
    box.appendChild(el('div', 'gl-load', 'Chargement des images…'));
    wikiImages(t.w).then(res => {
      if (GL.t !== span) return;
      box.innerHTML = '';
      if (!res || !res.imgs.length){ if (res && res.page){ src.href = res.page; src.textContent = 'En savoir plus : Wikipédia ↗'; src.hidden = false; } return; }
      src.textContent = 'Images : Wikipédia ↗';
      res.imgs.forEach(u => {
        const im = document.createElement('img'); im.loading = 'lazy'; im.alt = t.n; im.src = u;
        im.onerror = () => im.remove();
        im.onclick = () => window.open(u, '_blank', 'noopener');
        box.appendChild(im);
      });
      src.href = res.page; src.hidden = false;
      glPlace();
    });
  }
  pop.hidden = false;
  glPlace();
}
function glPlace(){
  const pop = $('#gl-pop'), span = GL.t; if (!span || pop.hidden) return;
  const sheet = !canHover || window.innerWidth < 640;
  pop.classList.toggle('sheet', sheet);
  if (sheet){ pop.style.left = pop.style.top = ''; return; }
  const r = span.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  let x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8);
  let y = r.bottom + 8;
  if (y + h > window.innerHeight - 8 && r.top - h - 8 > 8) y = r.top - h - 8;
  pop.style.left = (x + window.scrollX) + 'px'; pop.style.top = (y + window.scrollY) + 'px';
}
function glHide(){ clearTimeout(GL.hideT); $('#gl-pop').hidden = true; $$('.gl.on').forEach(x => x.classList.remove('on')); GL.t = null; }
function glHideSoon(){ clearTimeout(GL.hideT); GL.hideT = setTimeout(glHide, 280); }

const doc = $('#revr-doc');
doc.addEventListener('click', e => { const s = e.target.closest('.gl'); if (s){ e.stopPropagation(); glShow(s); } });
doc.addEventListener('keydown', e => { const s = e.target.closest('.gl'); if (s && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); glShow(s); } });
if (canHover){
  doc.addEventListener('mouseover', e => { const s = e.target.closest('.gl'); if (s) glShow(s); });
  doc.addEventListener('mouseout', e => { const s = e.target.closest('.gl'); if (s && !s.contains(e.relatedTarget)) glHideSoon(); });
  $('#gl-pop').addEventListener('mouseenter', () => clearTimeout(GL.hideT));
  $('#gl-pop').addEventListener('mouseleave', glHideSoon);
}
$('#gl-x').onclick = glHide;
document.addEventListener('click', e => { if (!$('#gl-pop').hidden && !e.target.closest('#gl-pop') && !e.target.closest('.gl')) glHide(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') glHide(); });
window.addEventListener('resize', glPlace);

})();
