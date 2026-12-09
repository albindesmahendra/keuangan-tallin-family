/* Dompet Keluarga — Telegram Mini App. Data dari project Bot (Apps Script) lewat API ber-initData. */
(function () {
  'use strict';

  var tg = window.Telegram && window.Telegram.WebApp;
  var CONFIG = window.APP_CONFIG || {};

  // ---------- Util ----------
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var T_EXP = 'Pengeluaran', T_INC = 'Pemasukan', T_MOVE = 'Pindah Kantong';
  var KAS = 'Kas Besar';
  var T_EV_IN = 'Dana Acara', T_EV_OUT = 'Belanja Acara'; // kantong acara uang kantor (bukan keuangan keluarga)

  function rp(n) {
    var s = Math.round(Math.abs(n || 0)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (n < 0 ? '−Rp ' : 'Rp ') + s;
  }
  function signed(n) { return (n < 0 ? '−' : '+') + rp(Math.abs(n)).replace('Rp ', 'Rp '); }
  function short(n) {
    var a = Math.abs(n || 0), sign = n < 0 ? '−' : '';
    if (a >= 1e6) return sign + (Math.round(a / 1e5) / 10 + 'jt').replace('.', ',');
    if (a >= 1e3) return sign + Math.round(a / 1e3) + 'rb';
    return sign + Math.round(a);
  }
  function monthLabel(m, long) { var p = m.split('-'); return (long ? MONTHS_LONG : MONTHS)[+p[1] - 1] + ' ' + p[0]; }
  function dayLabel(k) { var p = k.split('-'); return +p[2] + ' ' + MONTHS[+p[1] - 1]; }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') e.textContent = v;
      else if (k === 'on') Object.keys(v).forEach(function (ev) { e.addEventListener(ev, v[ev]); });
      else if (k === 'style') e.style.cssText = v;
      else e.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function toast(msg) {
    var t = el('div', { class: 'toast', role: 'status', text: msg });
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2000);
  }
  function haptic(kind) { try { tg && tg.HapticFeedback && tg.HapticFeedback.notificationOccurred(kind); } catch (e) { /* opsional */ } }

  // ---------- Sesi browser (di luar Telegram) ----------
  var inTelegram = !!(tg && tg.initData);
  var SESSION_KEY = 'dk_session', memToken = null;
  function getToken() {
    try { return localStorage.getItem(SESSION_KEY) || memToken; } catch (e) { return memToken; }
  }
  function setToken(t) {
    memToken = t;
    try { if (t) localStorage.setItem(SESSION_KEY, t); else localStorage.removeItem(SESSION_KEY); } catch (e) { /* mode privat */ }
  }

  // ---------- API ----------
  function api(action, payload) {
    if (window.APP_API) return window.APP_API(action, payload || {}); // dipakai untuk uji/pratinjau
    var auth = inTelegram ? { initData: tg.initData } : { session: getToken() || '' };
    var body = Object.assign({ api: action }, auth, payload || {});
    return fetch(CONFIG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) {
        if (!r.ok) throw new Error('Server sedang bermasalah (' + r.status + '). Coba lagi sebentar.');
        return r.text();
      })
      .then(function (txt) {
        try { return JSON.parse(txt); } catch (e) { throw new Error('Server Apps Script sedang sibuk atau error. Coba lagi sebentar.'); }
      })
      .then(function (j) {
        if (!j.ok && j.error === 'unauthorized' && !inTelegram && action !== 'login') {
          setToken(null); showLogin('Sesi berakhir. Silakan masuk lagi.');
          throw new Error('Silakan masuk lagi.');
        }
        if (!j.ok) throw new Error(j.error === 'unauthorized' ? 'Akses ditolak. Buka lewat tombol 📊 Dashboard di bot.' : j.error);
        return j.data;
      });
  }

  // ---------- State ----------
  var state = { data: null, month: null, tab: 'beranda', txs: null, filter: 'Semua', cat: null, q: '', section: 'Pengeluaran', loading: false };

  /** Badge nama pencatat: orang pertama biru, kedua hijau, Kas Besar kuning, lainnya abu. */
  function whoBadge(name) {
    var i = state.data ? state.data.people.indexOf(name) : -1;
    var cls = name === KAS ? 'kas' : i === 0 ? 'p1' : i === 1 ? 'p2' : 'px';
    return el('span', { class: 'who-badge ' + cls, text: name || '—' });
  }
  function pocketClass(name) {
    var i = state.data ? state.data.people.indexOf(name) : -1;
    return i === 0 ? 'baba' : i === 1 ? 'bubu' : 'other';
  }
  function catColor(c, slot) {
    if (state.data && c === fallback(T_EXP)) return 'var(--c8)';
    if (slot === undefined) slot = expenseNames().indexOf(c);
    if (slot < 0 || slot > 8) return 'var(--c8)';
    return 'var(--c' + (slot === 8 ? 9 : slot) + ')';
  }
  function expenseNames() { return state.data.settings.Pengeluaran.filter(function (e) { return e.active; }).map(function (e) { return e.name; }); }
  function fallback(type) {
    var list = state.data.settings[type === T_INC ? 'Pemasukan' : 'Pengeluaran'];
    var f = list.filter(function (e) { return /^lain/i.test(e.name); })[0];
    return f ? f.name : 'Lainnya';
  }
  function emojiOf(cat, type) {
    if (type === T_MOVE) return '🔁';
    var list = state.data.settings[type === T_INC ? 'Pemasukan' : 'Pengeluaran'] || [];
    for (var i = 0; i < list.length; i++) if (list[i].name === cat) return list[i].emoji || '•';
    return '•';
  }

  // ---------- Muat data ----------
  var loadSeq = 0;
  function load(month) {
    var seq = ++loadSeq;
    state.loading = true;
    if (!state.data) document.getElementById('view').replaceChildren(el('div', { class: 'skeleton', 'aria-label': 'Memuat' }, [el('div'), el('div'), el('div')]));
    return api('bootstrap', month ? { month: month } : {}).then(function (d) {
      if (seq !== loadSeq) return; // respons lama (bulan lain dipilih sesudahnya)
      state.data = d; state.month = d.month; state.txs = null; state.loading = false;
      fillMonths(); render();
    }).catch(function (e) { if (seq === loadSeq) showError(e); });
  }
  function loadTxs() {
    var m = state.month;
    return api('transactions', { month: m }).then(function (list) { if (m === state.month) state.txs = list; });
  }
  function localToday() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function refresh() { return load(state.month); }

  function showError(err) {
    state.loading = false;
    var v = document.getElementById('view');
    v.replaceChildren(el('section', { class: 'card error-card' }, [
      el('div', { style: 'font-size:28px', text: '⚠️' }),
      el('p', { text: err && err.message ? err.message : 'Gagal memuat data.' }),
      el('button', { class: 'btn primary', text: 'Coba lagi', on: { click: function () { load(state.month); } } }),
    ]));
  }

  function fillMonths() {
    var sel = document.getElementById('month-select');
    sel.replaceChildren.apply(sel, state.data.months.map(function (m) { return el('option', { value: m, text: monthLabel(m), selected: m === state.month }); }));
    var i = state.data.months.indexOf(state.month);
    document.getElementById('prev-month').disabled = i >= state.data.months.length - 1;
    document.getElementById('next-month').disabled = i <= 0;
  }

  // ---------- Navigasi ----------
  var tabs = document.querySelectorAll('nav.tabs button');
  function go(tab, opts) {
    state.tab = tab;
    if (opts && 'cat' in opts) { state.cat = opts.cat; state.filter = 'Semua'; state.q = ''; }
    if (opts && opts.filter) { state.filter = opts.filter; state.cat = null; }
    tabs.forEach(function (b) { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    render();
    window.scrollTo(0, 0);
  }
  tabs.forEach(function (b) { b.addEventListener('click', function () { go(b.dataset.tab); }); });
  document.getElementById('month-select').addEventListener('change', function (e) { load(e.target.value); });
  document.getElementById('prev-month').addEventListener('click', function () {
    var i = state.data.months.indexOf(state.month); if (i < state.data.months.length - 1) load(state.data.months[i + 1]);
  });
  document.getElementById('next-month').addEventListener('click', function () {
    var i = state.data.months.indexOf(state.month); if (i > 0) load(state.data.months[i - 1]);
  });

  function render() {
    if (!state.data) return;
    var titles = { beranda: 'Halo, ' + state.data.me + ' 👋', transaksi: 'Transaksi', anggaran: 'Anggaran', pengaturan: 'Pengaturan' };
    document.getElementById('title').textContent = titles[state.tab];
    document.getElementById('subtitle').textContent = monthLabel(state.month, true) + (state.data.isCurrent ? ' · bulan berjalan' : '');
    var v = document.getElementById('view');
    v.replaceChildren();
    ({ beranda: renderHome, transaksi: renderTx, anggaran: renderBudget, pengaturan: renderSettings })[state.tab](v);
  }

  // ---------- Beranda ----------
  function renderHome(v) {
    var d = state.data, s = d.summary;
    var wrap = el('div', { style: 'display:grid;gap:14px' });
    var used = s.usedPct === null ? null : Math.min(100, s.usedPct);
    wrap.appendChild(el('section', { class: 'card hero', 'aria-label': 'Sisa bulan ini' }, [
      el('div', { class: 'label', text: d.isCurrent ? 'Sisa bulan ini' : 'Sisa ' + monthLabel(d.month, true) }),
      el('div', { class: 'big num', text: rp(s.sisa) }),
      el('div', { class: 'sub', text: d.isCurrent ? (s.daysLeft + ' hari lagi · aman ± ' + rp(s.safePerDay) + ' per hari') : 'Bulan sudah selesai' }),
      used === null ? null : el('div', { class: 'bar' }, [el('i', { style: 'width:' + used + '%' })]),
      el('div', { class: 'chips' }, [
        used === null ? el('span', { class: 'chip', text: 'Belum ada pemasukan tercatat' }) : el('span', { class: 'chip', text: s.usedPct + '% pemasukan terpakai' }),
        s.budgetWarnings ? el('span', { class: 'chip', text: '⚠️ ' + s.budgetWarnings + ' kategori hampir habis' }) : null,
      ]),
    ]));

    function vs(cur, prev, goodWhenDown) {
      if (!prev) return el('span', { class: 'pill', style: 'background:var(--surface-2);color:var(--fg-2)', text: 'bulan lalu: —' });
      var pct = Math.round((cur - prev) / prev * 100);
      var good = goodWhenDown ? pct <= 0 : pct >= 0;
      return el('span', { class: 'pill ' + (good ? 'good' : 'bad'), text: (pct >= 0 ? '▲ ' : '▼ ') + Math.abs(pct) + '% vs bln lalu' });
    }
    wrap.appendChild(el('div', { class: 'duo' }, [
      el('section', { class: 'card stat in' }, [el('div', { class: 'icon', text: '↓' }), el('div', { class: 'label', text: 'Pemasukan' }),
        el('div', { class: 'value num', text: rp(s.income) }), vs(s.income, s.prevIncome, false)]),
      el('section', { class: 'card stat out' }, [el('div', { class: 'icon', text: '↑' }), el('div', { class: 'label', text: 'Pengeluaran' }),
        el('div', { class: 'value num', text: rp(s.expense) }), vs(s.expense, s.prevExpense, true)]),
    ]));

    wrap.appendChild(donutCard());
    if (d.pockets.length) wrap.appendChild(pocketsSection());

    var tsec = el('section', { class: 'card' }, [el('h2', {}, ['Transaksi terakhir', el('button', { class: 'link', text: 'Lihat semua ›', on: { click: function () { go('transaksi', { cat: null }); } } })])]);
    if (!d.recent.length) tsec.appendChild(el('p', { class: 'empty', text: 'Belum ada transaksi bulan ini.' }));
    d.recent.forEach(function (t) { tsec.appendChild(txRow(t)); });
    wrap.appendChild(tsec);

    // Tagihan, Kas Besar, target, dan anggaran tepat di atas arus kas 6 bulan.
    if (d.bills) wrap.appendChild(billsCard());
    if (d.reserve && d.people.length) wrap.appendChild(kasCard());
    if (!d.reserve) wrap.appendChild(targetCard()); // dengan Kas Besar, target tampil sebagai pos di kartu Kas Besar
    var bsec = el('section', { class: 'card' }, [el('h2', {}, ['Anggaran', el('button', { class: 'link', text: 'Semua ›', on: { click: function () { go('anggaran'); } } })])]);
    if (d.budget.status === 'active') {
      d.budget.items.slice().sort(function (a, b) { return b.pct - a.pct; }).slice(0, 4).forEach(function (it) { bsec.appendChild(budgetRow(it)); });
    } else bsec.appendChild(el('p', { class: 'note', text: budgetNote() }));
    wrap.appendChild(bsec);

    wrap.appendChild(cashflowCard());
    v.appendChild(wrap);
    requestAnimationFrame(fitPocketAmounts);
  }

  function budgetNote() {
    var b = state.data.budget;
    if (b.status === 'collecting') return '📊 Mengumpulkan data: ' + Math.min(b.dataDays, 30) + '/30 hari. Usulan anggaran AI dikirim otomatis setelahnya.';
    if (b.status === 'proposal') return 'Ada usulan anggaran yang belum disetujui. Buka menu Anggaran untuk menerimanya.';
    return 'Belum ada anggaran disetujui bulan ini. Usulan AI dikirim ke Telegram tiap tanggal 1.';
  }

  function donutCard() {
    var rows = state.data.donut, total = state.data.summary.expense;
    var card = el('section', { class: 'card' }, [el('h2', {}, ['Ke mana uang bulan ini', el('small', { style: 'color:var(--fg-2)', text: monthLabel(state.month) })])]);
    if (!rows.length || !total) { card.appendChild(el('p', { class: 'empty', text: 'Belum ada pengeluaran.' })); return card; }
    var NS = 'http://www.w3.org/2000/svg', R = 70, C = 2 * Math.PI * R, GAP = rows.length > 1 ? 3 : 0;
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 200 200'); svg.setAttribute('class', 'donut'); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Komposisi pengeluaran');
    var g = document.createElementNS(NS, 'g'); g.setAttribute('transform', 'rotate(-90 100 100)'); svg.appendChild(g);
    var offset = 0, segs = [];
    rows.forEach(function (r) {
      var len = r.amount / total * C, vis = Math.max(0.5, len - GAP);
      var ci = document.createElementNS(NS, 'circle');
      ci.setAttribute('cx', 100); ci.setAttribute('cy', 100); ci.setAttribute('r', R); ci.setAttribute('class', 'seg');
      ci.setAttribute('stroke', catColor(r.category, r.slot)); ci.setAttribute('stroke-width', 26);
      ci.setAttribute('stroke-dasharray', vis + ' ' + (C - vis)); ci.setAttribute('stroke-dashoffset', -offset);
      ci.addEventListener('click', function () { pick(r.category); });
      g.appendChild(ci); segs.push({ c: r.category, el: ci }); offset += len;
    });
    var t1 = document.createElementNS(NS, 'text'); t1.setAttribute('x', 100); t1.setAttribute('y', 96); t1.setAttribute('font-size', 12); t1.setAttribute('font-weight', 600); t1.setAttribute('opacity', '.7');
    var t2 = document.createElementNS(NS, 'text'); t2.setAttribute('x', 100); t2.setAttribute('y', 118); t2.setAttribute('font-size', 18); t2.setAttribute('font-weight', 800);
    svg.appendChild(t1); svg.appendChild(t2);
    var top3 = rows.slice(0, 3).reduce(function (a, r) { return a + r.amount; }, 0);
    var insight = el('div', { class: 'insight' }, [
      'Terbesar: ', el('b', { text: rows[0].category }), ' (' + Math.round(rows[0].amount / total * 100) + '%). ',
      rows.length > 3 ? '3 kategori teratas menghabiskan ' : '', rows.length > 3 ? el('b', { text: Math.round(top3 / total * 100) + '%' }) : null,
      rows.length > 3 ? ' pengeluaran. ' : '', 'Ketuk potongan atau baris untuk rinciannya.',
    ]);
    var list = el('div', { class: 'legend-list' }), legRows = {};
    rows.forEach(function (r) {
      var b = el('button', { class: 'leg', on: { click: function () { pick(r.category); } } }, [
        el('i', { style: 'background:' + catColor(r.category, r.slot) }),
        el('span', { text: (r.emoji || '•') + ' ' + r.category }),
        el('span', { class: 'num', text: short(r.amount) + ' · ' + Math.round(r.amount / total * 100) + '%' }),
      ]);
      legRows[r.category] = b; list.appendChild(b);
    });
    var detail = el('div', { class: 'detail', hidden: true }), current = null;
    function pick(c) {
      current = current === c ? null : c;
      segs.forEach(function (sg) { sg.el.setAttribute('stroke-width', current && sg.c === current ? 34 : 26); sg.el.style.opacity = current && sg.c !== current ? '.35' : '1'; });
      Object.keys(legRows).forEach(function (k) { legRows[k].classList.toggle('sel', k === current); });
      if (!current) { t1.textContent = 'Pengeluaran'; t2.textContent = short(total); detail.hidden = true; return; }
      var r = rows.filter(function (x) { return x.category === c; })[0];
      t1.textContent = c.length > 14 ? c.slice(0, 13) + '…' : c; t2.textContent = short(r.amount);
      detail.replaceChildren(
        el('span', { class: 'num', text: rp(r.amount) + ' · ' + r.count + ' transaksi' + (r.budget ? ' · ' + Math.round(r.amount / r.budget * 100) + '% dari anggaran' : '') }),
        el('button', { class: 'link', text: 'Lihat transaksi ›', on: { click: function () { go('transaksi', { cat: c }); } } }));
      detail.hidden = false;
    }
    pick(null);
    card.appendChild(el('div', { class: 'donut-wrap' }, [svg, insight]));
    card.appendChild(list); card.appendChild(detail);
    return card;
  }

  /** Nominal kartu kantong: "Rp" kecil + angka; huruf mengecil bila angkanya panjang (sampai puluhan juta). */
  function pocketAmount(n) {
    var digits = rp(Math.abs(n)).replace('Rp ', '');
    var cls = 'saldo num' + (digits.length >= 11 ? ' xlong' : digits.length >= 9 ? ' long' : '');
    return el('div', { class: cls, 'aria-hidden': 'true' }, [el('span', { class: 'cur', text: (n < 0 ? '−' : '') + 'Rp' }), digits]);
  }

  /**
   * Baris tombol yang bisa digeser: sisi yang masih ada lanjutannya diberi bayangan pudar + tombol ‹ ›
   * (bisa diklik, untuk laptop). Tombol yang aktif otomatis digeser agar terlihat.
   */
  function hscroll(row) {
    row.classList.add('hs-row');
    var prev = el('button', { class: 'hs-btn prev', 'aria-label': 'Geser ke kiri', tabindex: '-1', text: '‹' });
    var next = el('button', { class: 'hs-btn next', 'aria-label': 'Geser ke kanan', tabindex: '-1', text: '›' });
    var box = el('div', { class: 'hs' }, [row, prev, next]);
    function update() {
      var max = row.scrollWidth - row.clientWidth;
      box.classList.toggle('more-left', row.scrollLeft > 2);
      box.classList.toggle('more-right', row.scrollLeft < max - 2);
    }
    function step(dir) { row.scrollBy({ left: dir * Math.max(120, row.clientWidth * 0.7), behavior: 'smooth' }); }
    prev.addEventListener('click', function () { step(-1); });
    next.addEventListener('click', function () { step(1); });
    row.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    requestAnimationFrame(function () {
      var on = row.querySelector('[aria-pressed="true"]');
      if (on && (on.offsetLeft + on.offsetWidth > row.clientWidth || on.offsetLeft < row.scrollLeft)) {
        row.scrollTo({ left: Math.max(0, on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2), behavior: 'instant' });
      }
      update();
    });
    return box;
  }

  /** Kecilkan huruf nominal kartu kantong sampai muat (layar sempit / angka puluhan juta). */
  function fitPocketAmounts() {
    document.querySelectorAll('.pocket .saldo').forEach(function (e) {
      e.style.fontSize = '';
      var size = parseFloat(getComputedStyle(e).fontSize);
      while (e.scrollWidth > e.clientWidth + 1 && size > 12) { size -= 1; e.style.fontSize = size + 'px'; }
    });
  }
  window.addEventListener('resize', function () { if (document.querySelector('.pocket')) fitPocketAmounts(); });

  function pocketsSection() {
    var d = state.data;
    var sec = el('section', { 'aria-label': 'Kantong' }, [el('h2', { style: 'font-size:15px;margin:0 0 10px;display:flex;justify-content:space-between' }, ['👛 Kantong', el('small', { style: 'color:var(--primary);font-size:12px', text: 'Ketuk untuk detail' })])]);
    var row = el('div', { class: 'pockets' + (d.pockets.length === 1 ? ' single' : '') });
    d.pockets.forEach(function (p) {
      var info = d.settings.Kantong.filter(function (k) { return k.name === p.name; })[0] || {};
      var moved = p.ke + (p.keKas || 0);
      row.appendChild(el('button', { class: 'pocket ' + pocketClass(p.name), 'aria-label': 'Kantong ' + p.name + ', sisa ' + rp(p.sisa), on: { click: function () { openPocket(p); } } }, [
        el('div', { class: 'who' }, [el('span', { class: 'avatar', text: info.emoji || p.name.charAt(0) }), p.name]),
        pocketAmount(p.sisa),
        el('div', { class: 'flow num' }, [
          el('span', { text: '↓ ' + short(p.masuk + p.dari + (p.dariKas || 0)) }),
          el('span', { text: '↑ ' + short(p.belanja) }),
          moved ? el('span', { text: '🔁 ' + short(moved) }) : null,
        ]),
        el('div', { class: 'tap', text: 'Rincian ›' }),
      ]));
    });
    // Kantong acara: yang terbuka selalu tampil (walau periodenya sudah lewat); yang sudah ditutup tampil abu-abu di bulan penutupannya.
    (d.events || []).forEach(function (ev) {
      var done = ev.status === 'Selesai';
      var past = !done && localToday() > ev.end;
      row.appendChild(el('button', { class: 'pocket event' + (done ? ' done' : ''), 'aria-label': 'Kantong acara ' + ev.name + ', sisa ' + rp(ev.balance), on: { click: function () { openEvent(ev); } } }, [
        el('div', { class: 'who' }, [el('span', { class: 'avatar', text: ev.emoji || '🧳' }), ev.name]),
        pocketAmount(done ? 0 : ev.balance),
        el('div', { class: 'flow num' }, [el('span', { text: '📅 ' + eventPeriod(ev) }), el('span', { text: ev.people.join(' & ') })]),
        el('div', { class: 'tap', text: done ? '✅ Selesai · ' + (ev.closing || 'ditutup') : (past ? '⏳ Periode lewat · belum ditutup' : (ev.family ? 'Uang keluarga' : 'Uang kantor')) + ' · Rincian ›' }),
      ]));
    });
    if (row.children.length === 1) row.classList.add('single'); else row.classList.remove('single');
    sec.appendChild(row);
    return sec;
  }

  // ---------- Kantong acara ----------
  function eventPeriod(ev) {
    var a = ev.start.split('-'), b = ev.end.split('-');
    return a[1] === b[1] ? (+a[2]) + '–' + (+b[2]) + ' ' + MONTHS[+b[1] - 1] : (+a[2]) + ' ' + MONTHS[+a[1] - 1] + '–' + (+b[2]) + ' ' + MONTHS[+b[1] - 1];
  }
  /** Konfirmasi: dialog Telegram di Mini App, confirm() biasa di browser. */
  function askConfirm(text, onYes) {
    if (tg && inTelegram && tg.showConfirm) { tg.showConfirm(text, function (ok) { if (ok) onYes(); }); return; }
    if (window.confirm(text)) onYes();
  }
  function eventEmoji(name) {
    var ev = (state.data.events || []).filter(function (e) { return e.name === name; })[0];
    return (ev && ev.emoji) || '🧳';
  }

  function openEvent(ev) {
    var listBox = el('div', { class: 'pocket-txs' }, [el('div', { class: 'skeleton' }, [el('div', { style: 'height:60px' })])]);
    var close = sheet([
      el('h3', { text: (ev.emoji || '🧳') + ' ' + ev.name }),
      el('p', { class: 'muted', text: eventPeriod(ev) + ' · untuk ' + ev.people.join(' & ') + ' · ' + (ev.family ? 'uang keluarga' : 'uang kantor (tidak dihitung pengeluaran keluarga)') }),
      el('div', { class: 'kv num' }, [
        el('span', { text: 'Dana masuk' }), el('span', { class: 'num', text: rp(ev.dana) }),
        el('span', { text: 'Terpakai' }), el('span', { class: 'num', text: '−' + rp(ev.pakai) }),
        ev.kembali ? el('span', { text: 'Dikembalikan' }) : null, ev.kembali ? el('span', { class: 'num', text: '−' + rp(ev.kembali) }) : null,
        el('span', { class: 'total', text: 'Sisa' }), el('span', { class: 'num total' + (ev.balance < 0 ? ' neg' : ''), text: rp(ev.balance) }),
      ]),
      ev.status === 'Selesai' ? el('p', { class: 'note', style: 'margin:-6px 0 12px', text: '✅ Ditutup ' + (ev.closedAt ? dayLabel(ev.closedAt) : '') + (ev.closing ? ' — ' + ev.closing : '') }) : null,
      ev.status !== 'Selesai' ? el('div', { class: 'actions' }, [
        el('button', { class: 'btn primary', text: '⬇️ Isi dana', on: { click: function () { close(); openEventFund(ev); } } }),
        el('button', { class: 'btn ghost', text: '⚙️ Atur', on: { click: function () { close(); openEventEdit(ev); } } }),
      ]) : null,
      ev.status !== 'Selesai' ? el('button', { class: 'btn ghost', style: 'width:100%;margin-top:10px', text: '✅ Tutup kantong', on: { click: function () { close(); openEventClose(ev); } } }) : null,
      listBox,
    ]);
    function fill() {
      var rows = (state.txs || []).filter(function (t) { return t.acara === ev.name; });
      listBox.replaceChildren(el('h4', { class: 'sheet-sub' }, ['Transaksi ' + monthLabel(state.month, true), el('small', { text: rows.length + ' catatan' })]));
      if (!rows.length) listBox.appendChild(el('p', { class: 'empty', text: 'Belum ada transaksi di kantong ini.' }));
      rows.forEach(function (t) { var r = txRow(t); r.addEventListener('click', close, true); listBox.appendChild(r); });
    }
    if (state.txs) fill(); else loadTxs().then(fill).catch(function (e) { listBox.replaceChildren(el('p', { class: 'empty', text: e.message })); });
  }

  /** Tutup kantong: pilih ke mana sisa (plus) atau dari mana kekurangan (minus). */
  function openEventClose(ev) {
    var plus = ev.balance > 0, minus = ev.balance < 0;
    var opts = el('div', { class: 'close-opts' });
    var close = sheet([
      el('h3', { text: '✅ Tutup ' + ev.name }),
      el('p', { class: 'muted', text: plus ? 'Sisa ' + rp(ev.balance) + '. Pilih ke mana sisanya dilimpahkan.'
        : minus ? 'Kurang ' + rp(-ev.balance) + '. Kalau kantor akan mengganti, jangan tutup dulu — catat penggantiannya lewat Isi dana. Kalau tidak, pilih kantong yang menanggung.'
        : 'Pas, tidak ada sisa.' }),
      el('div', { class: 'kv num' }, [
        el('span', { text: 'Dana masuk' }), el('span', { class: 'num', text: rp(ev.dana) }),
        el('span', { text: 'Terpakai' }), el('span', { class: 'num', text: '−' + rp(ev.pakai) }),
        el('span', { class: 'total', text: plus ? 'Sisa' : minus ? 'Kurang' : 'Sisa' }), el('span', { class: 'num total' + (minus ? ' neg' : ''), text: rp(Math.abs(ev.balance)) }),
      ]),
      opts,
      el('p', { class: 'note', style: 'margin-top:10px', text: 'Setelah ditutup, pengeluaran berikutnya kembali tercatat biasa. Kartu tetap tampil abu-abu sampai akhir bulan.' }),
      el('button', { class: 'btn ghost', style: 'width:100%;margin-top:10px', text: 'Batal', on: { click: function () { close(); } } }),
    ]);
    (ev.closeOptions || []).forEach(function (o) {
      var b = el('button', { class: 'btn ' + (o.action === 'k' || o.action === 'z' ? 'primary' : 'ghost'), style: 'width:100%;margin-bottom:8px', text: o.label });
      b.addEventListener('click', function () {
        askConfirm(o.label.replace(/^\S+\s/, '') + ' — tutup ' + ev.name + '?', function () {
          saving(b, api('events.close', { id: ev.id, action: o.action, person: o.person }), ev.name + ' ditutup', close);
        });
      });
      opts.appendChild(b);
    });
  }

  function openEventFund(ev) {
    var amt = el('input', { inputmode: 'numeric', placeholder: 'contoh: 3000000' });
    var date = el('input', { type: 'date', value: state.data.isCurrent ? localToday() : state.month + '-01' });
    var note = el('input', { placeholder: ev.family ? 'opsional' : 'mis. uang dinas dari kantor', maxlength: '100' });
    var btn = el('button', { class: 'btn primary', text: 'Simpan' });
    var close = sheet([
      el('h3', { text: '⬇️ Isi ' + ev.name }),
      el('p', { class: 'muted', text: ev.family ? 'Uang keluarga: dipindah dari kantong ' + state.data.me + '.' : 'Uang kantor: tidak dihitung sebagai pemasukan keluarga.' }),
      field('acara-nominal', 'Nominal', amt), field('acara-catatan', 'Catatan', note), field('acara-tanggal', 'Tanggal', date),
      el('div', { class: 'actions' }, [el('button', { class: 'btn ghost', text: 'Batal', on: { click: function () { close(); } } }), btn]),
    ]);
    btn.addEventListener('click', function () {
      if (!amt.value.trim()) { amt.focus(); return; }
      saving(btn, api('events.fund', { id: ev.id, amount: amt.value, date: date.value, note: note.value.trim() }), 'Dana masuk', close);
    });
  }

  /** Buat (ev = null) atau atur kantong acara. */
  function openEventEdit(ev) {
    var people = state.data.people;
    var whoOpts = people.map(function (n) { return { value: n, text: n + ' saja' }; }).concat(people.length > 1 ? [{ value: '*', text: 'Keduanya' }] : []);
    var curWho = ev ? (ev.people.length > 1 ? '*' : ev.people[0]) : (people.indexOf(state.data.me) >= 0 ? state.data.me : people[0]);
    var name = el('input', { value: ev ? ev.name : '', placeholder: 'mis. Dinas Jakarta', maxlength: '40', disabled: !!ev });
    var emoji = el('input', { value: ev ? ev.emoji : '🧳', maxlength: '4' });
    var start = el('input', { type: 'date', value: ev ? ev.start : localToday() });
    var end = el('input', { type: 'date', value: ev ? ev.end : localToday() });
    var who = select(whoOpts, curWho);
    var money = select([{ value: '0', text: '💼 Uang kantor' }, { value: '1', text: '👨‍👩‍👧 Uang keluarga' }], ev && ev.family ? '1' : '0');
    var moneyNote = el('p', { class: 'note', style: 'margin:-6px 0 12px' });
    function explain() { moneyNote.textContent = money.value === '1' ? 'Belanja tetap dihitung pengeluaran keluarga, tapi tidak mengurangi kantong pribadi.' : 'Dana & belanja di luar keuangan keluarga (tidak masuk pengeluaran, anggaran, sisa bulan).'; }
    money.addEventListener('change', explain);
    if (!ev) name.addEventListener('input', function () { money.value = /dinas|kantor/i.test(name.value) ? '0' : '1'; explain(); });
    explain();
    var btn = el('button', { class: 'btn primary', text: ev ? 'Simpan' : 'Buat' });
    var del = ev && !ev.count ? el('button', { class: 'btn danger', style: 'width:100%;margin-top:10px', text: '🗑 Hapus kantong acara' }) : null;
    var close = sheet([
      el('h3', { text: ev ? '⚙️ Atur ' + ev.name : '🧳 Kantong acara baru' }),
      el('p', { class: 'muted', text: 'Selama periode ini, pengeluaran orang yang dipilih otomatis diambil dari kantong acara.' }),
      el('div', { style: 'display:grid;grid-template-columns:64px 1fr;gap:8px' }, [field('acara-emoji', 'Emoji', emoji), field('acara-nama', 'Nama', name)]),
      el('div', { class: 'row-2' }, [field('acara-mulai', 'Mulai', start), field('acara-selesai', 'Selesai', end)]),
      field('acara-untuk', 'Pengeluaran siapa', who), field('acara-uang', 'Sumber dana', money), moneyNote,
      el('div', { class: 'actions' }, [el('button', { class: 'btn ghost', text: 'Batal', on: { click: function () { close(); } } }), btn]),
      del,
    ]);
    btn.addEventListener('click', function () {
      if (!ev && !name.value.trim()) { name.focus(); return; }
      if (start.value > end.value) { toast('Tanggal mulai harus sebelum selesai'); return; }
      var body = { emoji: emoji.value.trim(), start: start.value, end: end.value, people: who.value === '*' ? people.slice() : [who.value], family: money.value === '1' };
      saving(btn, ev ? api('events.update', Object.assign({ id: ev.id }, body)) : api('events.save', Object.assign({ name: name.value.trim() }, body)), 'Tersimpan', close);
    });
    if (del) del.addEventListener('click', function () { saving(del, api('events.delete', { id: ev.id }), 'Dihapus', close); });
  }

  function eventSettings() {
    var list = state.data.events || [];
    var sec = el('section', { class: 'card' }, [el('h2', {}, ['Kantong acara', el('small', { style: 'color:var(--fg-2)', text: list.length + ' acara' })]),
      el('p', { class: 'note', style: 'margin-bottom:8px', text: 'Kantong sementara untuk dinas atau liburan. Bisa juga dibuat di bot: /acara Dinas Jakarta 10-15 Des' })]);
    list.forEach(function (ev) {
      sec.appendChild(el('div', { class: 'bill-row' }, [
        el('span', { class: 'bill-ico', text: ev.emoji || '🧳' }),
        el('span', { class: 'bill-t' }, [el('b', { text: ev.name }), el('small', { text: eventPeriod(ev) + ' · ' + ev.people.join(' & ') + ' · ' + (ev.status === 'Aktif' ? 'sisa ' + rp(ev.balance) : ev.status) })]),
        el('button', { class: 'btn ghost small', text: 'Atur', on: { click: function () { openEventEdit(ev); } } }),
      ]));
    });
    if (!list.length) sec.appendChild(el('p', { class: 'empty', text: 'Belum ada kantong acara.' }));
    var frag = el('div', { style: 'display:grid;gap:12px' }, [sec, el('button', { class: 'btn primary', text: '+ Buat kantong acara', on: { click: function () { openEventEdit(null); } } })]);
    return frag;
  }


  function billsCard() {
    var list = state.data.bills || [];
    var card = el('section', { class: 'card bills-card', 'aria-label': 'Tagihan bulan ini' }, [el('h2', {}, ['📑 Tagihan bulan ini',
      el('button', { class: 'link', text: list.length ? 'Atur ›' : 'Tambah ›', on: { click: function () { state.section = 'Tagihan'; go('pengaturan'); } } })])]);
    if (!list.length) {
      card.appendChild(el('p', { class: 'note', text: 'Belum ada tagihan rutin. Tambahkan angsuran, listrik, sekolah, internet: bot mengingatkan 2 hari sebelum jatuh tempo.' }));
      return card;
    }
    var unpaid = list.filter(function (b) { return !b.paid; });
    var left = unpaid.reduce(function (a, b) { return a + (b.amount || 0); }, 0);
    card.appendChild(el('div', { class: 'meta num', style: 'margin:-4px 0 6px', text: unpaid.length ? unpaid.length + ' belum dibayar' + (left ? ' · ' + rp(left) : '') : '🎉 Semua lunas' }));
    list.forEach(function (b) {
      var icon = b.state === 'paid' ? '✅' : b.state === 'late' ? '🔴' : '⏳';
      var sub = b.state === 'paid' ? 'Lunas · ' + rp(b.paidAmount) : (b.state === 'late' ? 'Lewat ' : 'Jatuh tempo ') + dayLabel(b.due) + ' · ' + (b.amount ? rp(b.amount) : 'nominal menyesuaikan');
      card.appendChild(el('div', { class: 'bill-row ' + b.state }, [
        el('span', { class: 'bill-ico', text: b.emoji || '📑' }),
        el('span', { class: 'bill-t' }, [el('b', { text: icon + ' ' + b.name }), el('small', { text: sub })]),
        b.paid ? null : el('button', { class: 'btn ghost small', text: 'Bayar', on: { click: function () { openPayBill(b); } } }),
      ]));
    });
    return card;
  }

  function openPayBill(b) {
    var amt = el('input', { inputmode: 'numeric', value: b.amount ? String(b.amount) : '', placeholder: 'contoh: 450000' });
    var btn = el('button', { class: 'btn primary', text: 'Tandai lunas' });
    var close = sheet([
      el('h3', { text: (b.emoji ? b.emoji + ' ' : '📑 ') + b.name }),
      el('p', { class: 'muted', text: 'Dicatat sebagai pengeluaran ' + b.category + ' hari ini, atas nama ' + state.data.me + '.' }),
      field('bayar-nominal', 'Nominal dibayar', amt),
      el('div', { class: 'actions' }, [el('button', { class: 'btn ghost', text: 'Batal', on: { click: function () { close(); } } }), btn]),
    ]);
    btn.addEventListener('click', function () {
      if (!amt.value.trim()) { amt.focus(); return; }
      saving(btn, api('bills.pay', { id: b.id, month: state.month, amount: amt.value }), b.name + ' lunas', close);
    });
  }

  function kasCard() {
    var k = state.data.reserve;
    var pots = k.pots || [];
    var card = el('section', { class: 'card kas-card', 'aria-label': 'Kas Besar' }, [
      el('h2', {}, [(k.emoji || '🏦') + ' Kas Besar', el('button', { class: 'link', text: 'Atur pos ›', on: { click: function () { state.section = 'Target'; go('pengaturan'); } } })]),
      el('div', { class: 'kas-balance num', text: rp(k.balance) }),
      el('div', { class: 'meta num', text: monthLabel(state.month) + ' · setor ' + short(k.monthIn) + ' · ambil ' + short(k.monthOut) }),
    ]);
    if (pots.length > 1 || (pots[0] && pots[0].balance)) {
      var pl = el('div', { class: 'pot-list' });
      pots.forEach(function (p) {
        var pct = p.target ? Math.min(100, Math.max(0, p.pct)) : null;
        pl.appendChild(el('div', { class: 'pot' + (p.balance < 0 ? ' minus' : '') }, [
          el('div', { class: 'pot-head' }, [
            el('span', { text: (p.emoji || '•') + ' ' + p.name }),
            el('span', { class: 'num', text: rp(p.balance) + (p.target ? ' / ' + short(p.target) : '') }),
          ]),
          p.target ? el('div', { class: 'track' }, [el('i', { style: 'width:' + pct + '%;background:' + (pct >= 100 ? 'var(--income)' : 'var(--primary)') })]) : null,
        ]));
      });
      card.appendChild(pl);
    }
    card.appendChild(el('div', { class: 'actions kas-actions', style: 'margin-top:12px' }, [
      el('button', { class: 'btn primary', text: '⬇️ Setor', on: { click: function () { openKas('in'); } } }),
      el('button', { class: 'btn ghost', text: '⬆️ Ambil', on: { click: function () { openKas('out'); } } }),
      pots.length > 1 ? el('button', { class: 'btn ghost', text: '↔ Pindah pos', on: { click: function () { openMovePot(); } } }) : null,
    ]));
    if (!k.recent.length && !k.start) {
      card.appendChild(el('p', { class: 'note', style: 'margin-top:10px', text: 'Sisa tiap bulan dipindah ke sini. Isi saldo awal rekening tabungan di Pengaturan › Kantong.' }));
      return card;
    }
    var list = el('div', { class: 'kas-list' });
    k.recent.slice(0, 5).forEach(function (r) {
      var isPos = r.dir === 'pos';
      list.appendChild(el('div', { class: 'kas-row' }, [
        el('span', { class: 'kas-dir ' + r.dir, text: isPos ? '↔' : r.dir === 'in' ? '+' : '−' }),
        el('span', { class: 'kas-t' }, [
          el('span', { class: 'line' }, [el('b', { text: isPos ? 'Pindah pos' : r.dir === 'in' ? 'Setor' : 'Ambil' }), isPos ? null : whoBadge(r.person)]),
          el('small', { text: dayLabel(r.date) + ' · ' + (isPos ? String(r.pos).replace('>', '→') : r.pos) + (r.note ? ' · ' + r.note : '') }),
        ]),
        el('span', { class: 'num amt ' + (isPos ? 'pos' : r.dir === 'in' ? 'in' : 'out'), text: (isPos ? '' : r.dir === 'in' ? '+' : '−') + short(r.amount) }),
      ]));
    });
    card.appendChild(list);
    return card;
  }

  function openKas(dir) {
    var d = state.data, isIn = dir === 'in';
    var who = select(d.people, d.people.indexOf(d.me) >= 0 ? d.me : d.people[0]);
    var amt = el('input', { inputmode: 'numeric', placeholder: 'contoh: 500000' });
    var date = el('input', { type: 'date', value: d.isCurrent ? localToday() : state.month + '-01' });
    var reason = el('input', { placeholder: isIn ? 'opsional, mis. sisa Oktober' : 'wajib, mis. bayar sekolah', maxlength: '100' });
    var pots = d.reserve.pots || [{ name: 'Umum', balance: d.reserve.balance }];
    var pot = select(pots.map(function (p) { return { value: p.name, text: (p.emoji ? p.emoji + ' ' : '') + p.name + ' · ' + rp(p.balance) }; }), 'Umum');
    var btn = el('button', { class: 'btn primary', text: 'Simpan' });
    var close = sheet([
      el('h3', { text: isIn ? '⬇️ Setor ke Kas Besar' : '⬆️ Ambil dari Kas Besar' }),
      el('p', { class: 'muted', text: isIn ? 'Uang keluar dari kantong, masuk ke rekening tabungan.' : 'Saldo Kas Besar ' + rp(d.reserve.balance) + '. Uang masuk ke kantong yang dipilih.' }),
      field('kas-orang', isIn ? 'Dari kantong' : 'Ke kantong', who),
      pots.length > 1 ? field('kas-pos', isIn ? 'Masuk ke pos' : 'Ambil dari pos', pot) : null,
      field('kas-nominal', 'Nominal', amt),
      field('kas-alasan', isIn ? 'Keterangan' : 'Alasan mengambil', reason), field('kas-tanggal', 'Tanggal', date),
      el('div', { class: 'actions' }, [el('button', { class: 'btn ghost', text: 'Batal', on: { click: function () { close(); } } }), btn]),
    ]);
    btn.addEventListener('click', function () {
      if (!amt.value.trim()) { amt.focus(); return; }
      if (!isIn && !reason.value.trim()) { reason.focus(); toast('Tulis alasan mengambil dulu'); return; }
      saving(btn, api('moveMoney', { from: isIn ? who.value : KAS, to: isIn ? KAS : who.value, amount: amt.value, date: date.value, note: reason.value.trim(), pos: pot.value }), 'Tersimpan', close);
    });
  }

  function openMovePot() {
    var pots = state.data.reserve.pots;
    var opts = pots.map(function (p) { return { value: p.name, text: (p.emoji ? p.emoji + ' ' : '') + p.name + ' · ' + rp(p.balance) }; });
    var from = select(opts, 'Umum');
    var to = select(opts, (pots[1] || pots[0]).name);
    var amt = el('input', { inputmode: 'numeric', placeholder: 'contoh: 1000000' });
    var btn = el('button', { class: 'btn primary', text: 'Pindahkan' });
    var close = sheet([
      el('h3', { text: '↔ Pindah pos' }),
      el('p', { class: 'muted', text: 'Uang tetap di rekening tabungan; hanya pembagian posnya yang berubah.' }),
      field('pos-dari', 'Dari pos', from), field('pos-ke', 'Ke pos', to), field('pos-nominal', 'Nominal', amt),
      el('div', { class: 'actions' }, [el('button', { class: 'btn ghost', text: 'Batal', on: { click: function () { close(); } } }), btn]),
    ]);
    btn.addEventListener('click', function () {
      if (!amt.value.trim()) { amt.focus(); return; }
      if (from.value === to.value) { toast('Pilih dua pos yang berbeda'); return; }
      saving(btn, api('reserve.movePos', { from: from.value, to: to.value, amount: amt.value }), 'Pos dipindah', close);
    });
  }

  function targetCard() {
    var t = state.data.targets;
    var card = el('section', { class: 'card target-card' }, [el('h2', {}, ['🎯 Target tabungan', el('button', { class: 'link', text: t.all.length ? 'Atur ›' : 'Tambah ›', on: { click: function () { state.section = 'Target'; go('pengaturan'); } } })])]);
    if (!t.targets.length) { card.appendChild(el('p', { class: 'note', text: (t.mode === 'reserve' ? 'Belum ada target. Saldo Kas Besar mengisi target satu per satu.' : 'Belum ada target. Tabungan dihitung dari sisa tiap bulan, lalu mengisi target satu per satu.') })); return card; }
    var filling = t.targets.filter(function (x) { return x.status === 'filling'; })[0];
    if (filling) {
      card.appendChild(el('div', { class: 'tname' }, [el('span', { text: (filling.emoji ? filling.emoji + ' ' : '') + filling.name }), el('span', { class: 'num', text: filling.pct + '%' })]));
      card.appendChild(el('div', { class: 'track', style: 'margin-top:8px' }, [el('i', { style: 'width:' + filling.pct + '%;background:var(--income)' })]));
      card.appendChild(el('div', { class: 'meta num', text: short(filling.filled) + ' / ' + short(filling.amount) + (filling.eta ? ' · perkiraan ' + monthLabel(filling.eta) : ' · belum bisa diperkirakan') }));
    } else card.appendChild(el('p', { class: 'note', text: '🎉 Semua target tercapai!' }));
    card.appendChild(el('div', { class: 'meta num', text: 'Terkumpul ' + rp(t.collected) + (t.mode === 'reserve' ? ' (saldo Kas Besar)' : '') + (t.deficit ? ' · defisit ' + rp(t.deficit) : '') + (t.mode === 'reserve' ? '' : ' · bulan ini ' + signed(t.current.sisa) + ' (berjalan)') }));
    var list = el('div', { class: 'target-list' });
    t.targets.forEach(function (x) {
      list.appendChild(el('div', { class: 'tl' }, [el('span', { text: x.emoji || '•' }), el('span', { text: x.name }),
        el('span', { class: 'badge ' + (x.status === 'done' ? 'done' : x.status === 'filling' ? 'fill' : ''), text: x.status === 'done' ? '✅ Tercapai' : x.status === 'filling' ? 'Diisi' : 'Menunggu' })]));
    });
    card.appendChild(list);
    return card;
  }

  function cashflowCard() {
    var all = state.data.cashflow;
    var max = Math.max.apply(null, all.map(function (h) { return Math.max(h.income, h.expense, 1); }));
    var note = el('div', { class: 'chart-note num' });
    function show(h) { note.textContent = monthLabel(h.month) + ': masuk ' + rp(h.income) + ' · keluar ' + rp(h.expense) + ' · sisa ' + rp(h.sisa); }
    var chart = el('div', { class: 'chart' });
    all.forEach(function (h, i) {
      var col = el('button', { class: 'col' + (i === all.length - 1 ? ' sel' : ''), 'aria-label': monthLabel(h.month), on: { click: function () {
        chart.querySelectorAll('.col').forEach(function (c) { c.classList.remove('sel'); }); col.classList.add('sel'); show(h);
      } } }, [
        el('div', { class: 'bars' }, [el('i', { class: 'in', style: 'height:' + Math.max(2, h.income / max * 120) + 'px' }), el('i', { class: 'out', style: 'height:' + Math.max(2, h.expense / max * 120) + 'px' })]),
        el('span', { text: MONTHS[+h.month.split('-')[1] - 1] }),
        el('em', { class: h.sisa >= 0 ? 'plus' : 'minus', text: (h.sisa >= 0 ? '+' : '') + short(h.sisa) }),
      ]);
      chart.appendChild(col);
    });
    show(all[all.length - 1]);
    return el('section', { class: 'card' }, [
      el('h2', {}, ['Arus kas 6 bulan', el('div', { class: 'legend' }, [el('span', {}, [el('i', { style: 'background:var(--income)' }), 'Masuk']), el('span', {}, [el('i', { style: 'background:var(--expense)' }), 'Keluar'])])]),
      chart, note,
    ]);
  }

  function budgetRow(it) {
    var pct = it.pct, color = pct >= 100 ? 'var(--danger)' : pct >= 80 ? 'var(--warn)' : 'var(--primary)';
    return el('button', { class: 'budget-row', 'aria-label': it.category + ' ' + pct + ' persen', on: { click: function () { go('transaksi', { cat: it.category }); } } }, [
      el('div', { class: 'budget-head' }, [el('b', { text: (it.emoji || '•') + ' ' + it.category }), el('span', { class: 'num', text: short(it.spent) + ' / ' + short(it.budget) + ' · ' + pct + '%' })]),
      el('div', { class: 'track' }, [el('i', { style: 'width:' + Math.min(100, pct) + '%;background:' + color })]),
    ]);
  }

  function txRow(t) {
    var cls = t.type === T_INC || t.type === T_EV_IN ? 'in' : t.type === T_MOVE ? 'move' : 'out';
    var sign = cls === 'in' ? '+' : cls === 'out' ? '−' : '';
    var kas = t.type === T_MOVE && (t.to === KAS || t.user === KAS);
    var title = kas ? (t.to === KAS ? 'Setor Kas Besar' : 'Ambil Kas Besar') : (t.merchant || t.category);
    var sub = kas ? (t.note || KAS) : t.type === T_MOVE ? '→ ' + t.to + (t.note ? ' · ' + t.note : '') : t.category;
    if (t.acara) sub = '🧳 ' + t.acara + ' · ' + (t.type === T_EV_IN ? 'dana masuk' : sub);
    return el('button', { class: 'tx', on: { click: function () { openTx(t); } } }, [
      el('span', { class: 'ico ' + cls, text: kas ? '🏦' : t.type === T_EV_IN ? eventEmoji(t.acara) : emojiOf(t.category, t.type) }),
      el('span', { class: 't' }, [
        el('span', { class: 'line' }, [el('b', { text: title }), whoBadge(t.user === KAS ? t.to : t.user)]),
        el('small', { text: sub + ' · ' + dayLabel(t.date) })]),
      el('span', { class: 'amt num ' + cls, text: sign + rp(t.amount).replace('Rp ', 'Rp') }),
    ]);
  }

  // ---------- Transaksi ----------
  function renderTx(v) {
    var wrap = el('div', { style: 'display:grid;gap:12px' });
    var input = el('input', { class: 'search', id: 'cari', type: 'search', placeholder: 'Cari toko, catatan, kategori…', value: state.q });
    input.addEventListener('input', function () { state.q = input.value; draw(); });
    wrap.appendChild(input);
    var chips = el('div', { class: 'filters', role: 'group', 'aria-label': 'Filter' });
    var opts = ['Semua', T_EXP, T_INC].concat(state.data.people.length > 1 ? [T_MOVE] : []).concat(state.data.people);
    if (state.cat) chips.appendChild(el('button', { 'aria-pressed': 'true', text: '🏷 ' + state.cat + ' ✕', on: { click: function () { state.cat = null; render(); } } }));
    opts.forEach(function (o) {
      chips.appendChild(el('button', { 'aria-pressed': String(!state.cat && state.filter === o), text: o, on: { click: function () { state.filter = o; state.cat = null; render(); } } }));
    });
    wrap.appendChild(hscroll(chips));
    var list = el('section', { class: 'card' }, [el('div', { class: 'skeleton' }, [el('div', { style: 'height:60px' })])]);
    wrap.appendChild(list);
    v.appendChild(wrap);
    function draw() {
      var q = state.q.toLowerCase(), f = state.filter;
      var rows = state.txs.filter(function (t) {
        if (state.cat && t.category !== state.cat) return false;
        if (f === T_EXP || f === T_INC || f === T_MOVE) { if (t.type !== f) return false; }
        else if (f !== 'Semua' && t.user !== f && t.to !== f) return false;
        return !q || (t.merchant + ' ' + t.category + ' ' + t.note + ' ' + t.source).toLowerCase().indexOf(q) >= 0;
      });
      var out = rows.reduce(function (a, t) { return a + (t.type === T_EXP ? t.amount : 0); }, 0);
      list.replaceChildren(el('h2', {}, [rows.length + ' transaksi', el('small', { class: 'num', style: 'color:var(--fg-2)', text: out ? 'Keluar ' + rp(out) : '' })]));
      if (!rows.length) list.appendChild(el('p', { class: 'empty', text: 'Tidak ada transaksi yang cocok.' }));
      rows.forEach(function (t) { list.appendChild(txRow(t)); });
    }
    if (state.txs) draw(); else loadTxs().then(draw).catch(function (e) { list.replaceChildren(el('p', { class: 'empty', text: e.message })); });
  }

  // ---------- Anggaran ----------
  function renderBudget(v) {
    var b = state.data.budget;
    var sec = el('section', { class: 'card' });
    if (b.status === 'collecting' || b.status === 'none') { sec.appendChild(el('p', { class: 'note', text: budgetNote() })); v.appendChild(sec); return; }
    var total = b.items.reduce(function (a, x) { return a + x.budget; }, 0), spent = b.items.reduce(function (a, x) { return a + x.spent; }, 0);
    sec.appendChild(el('h2', {}, [b.status === 'proposal' ? 'Usulan ' + monthLabel(state.month) : monthLabel(state.month, true), el('small', { class: 'num', style: 'color:var(--fg-2)', text: short(spent) + ' / ' + short(total) })]));
    if (b.status === 'proposal') {
      sec.appendChild(el('p', { class: 'note', style: 'margin-bottom:8px', text: 'Usulan AI belum disetujui. Setelah diterima, bot memberi peringatan saat kategori mencapai 80% dan 100%.' }));
      sec.appendChild(el('button', { class: 'btn primary', style: 'width:100%;margin-bottom:8px', text: '✅ Terima usulan', on: { click: function (e) {
        e.target.disabled = true;
        api('budget.approve', { month: state.month }).then(function () { haptic('success'); toast('Anggaran disetujui'); return refresh(); }).catch(function (err) { e.target.disabled = false; toast(err.message); });
      } } }));
    }
    b.items.forEach(function (it) {
      var row = budgetRow(it);
      sec.appendChild(row);
      if (it.reason) sec.appendChild(el('p', { class: 'note', style: 'margin:-2px 0 6px', text: '💡 ' + it.reason }));
    });
    v.appendChild(sec);
  }

  // ---------- Pengaturan ----------
  function renderSettings(v) {
    var wrap = el('div', { style: 'display:grid;gap:12px' });
    var secs = ['Pengeluaran', 'Pemasukan', 'Sumber'].concat(state.data.people.length > 1 ? ['Kantong'] : []).concat(['Tagihan', 'Target', 'Acara']);
    var labels = { Sumber: 'Sumber dana', Target: state.data.reserve ? 'Pos tabungan' : 'Target', Acara: 'Kantong acara' };
    wrap.appendChild(hscroll(el('div', { class: 'sections', role: 'group', 'aria-label': 'Bagian' }, secs.map(function (k) {
      return el('button', { 'aria-pressed': String(state.section === k), text: labels[k] || k, on: { click: function () { state.section = k; render(); } } });
    }))));
    if (state.section === 'Kantong') wrap.appendChild(pocketSettings());
    else if (state.section === 'Target') wrap.appendChild(targetSettings());
    else if (state.section === 'Tagihan') wrap.appendChild(billSettings());
    else if (state.section === 'Acara') wrap.appendChild(eventSettings());
    else wrap.appendChild(categorySettings(state.section));
    if (!inTelegram && !window.APP_API) {
      wrap.appendChild(el('section', { class: 'card' }, [
        el('p', { class: 'note', style: 'margin-bottom:10px', text: 'Masuk di browser sebagai ' + state.data.me + '. Ganti sandi lewat /sandi di chat pribadi bot.' }),
        el('button', { class: 'btn ghost', style: 'width:100%', text: '🚪 Keluar dari perangkat ini', on: { click: function () { setToken(null); showLogin(); } } }),
      ]));
    }
    v.appendChild(wrap);
  }

  function categorySettings(kind) {
    var frag = el('div', { style: 'display:grid;gap:12px' });
    var sec = el('section', { class: 'card' });
    var fb = kind === 'Sumber' ? null : fallback(kind === 'Pemasukan' ? T_INC : T_EXP);
    state.data.settings[kind].forEach(function (s) {
      var locked = s.name === fb;
      var row;
      var sw = el('button', { class: 'switch', role: 'switch', 'aria-checked': String(s.active), 'aria-label': (s.active ? 'Nonaktifkan ' : 'Aktifkan ') + s.name, on: { click: function () {
        if (locked) { toast('"' + s.name + '" kategori cadangan, tidak bisa dihapus'); return; }
        // Langsung berubah di layar; simpan di belakang. Gagal → kembalikan.
        var next = !s.active;
        var show = function (on) { s.active = on; sw.setAttribute('aria-checked', String(on)); sw.setAttribute('aria-label', (on ? 'Nonaktifkan ' : 'Aktifkan ') + s.name); row.classList.toggle('off', !on); };
        show(next);
        sw.disabled = true;
        api('settings.setActive', { kind: kind, name: s.name, active: next })
          .then(function () { sw.disabled = false; state.txs = null; toast(next ? 'Diaktifkan: ' + s.name : 'Dihapus dari pilihan: ' + s.name); })
          .catch(function (e) { sw.disabled = false; show(!next); toast(e.message); });
      } } });
      var nameBtn = el('button', { style: 'background:none;border:0;padding:0;text-align:left;min-width:0', on: { click: function () { openRename(kind, s); } } }, [
        el('b', { text: s.name }), el('small', { text: s.hint ? s.hint : (locked ? 'Cadangan · ketuk untuk ganti nama' : 'Ketuk untuk ganti nama') }),
      ]);
      row = el('div', { class: 'set-row' + (s.active ? '' : ' off') }, [el('span', { class: 'em', text: s.emoji || (kind === 'Sumber' ? '💳' : '•') }), nameBtn, sw]);
      sec.appendChild(row);
    });
    frag.appendChild(sec);
    frag.appendChild(el('button', { class: 'btn primary', text: '+ Tambah ' + (kind === 'Sumber' ? 'sumber dana' : 'kategori ' + kind.toLowerCase()), on: { click: function () { openAdd(kind); } } }));
    frag.appendChild(el('p', { class: 'note', text: 'Ganti nama ikut memperbarui catatan lama. Kategori yang dimatikan tidak ditawarkan lagi, tapi catatan lamanya tetap ada.' }));
    return frag;
  }

  function pocketSettings() {
    var sec = el('section', { class: 'card' }, [el('p', { class: 'note', style: 'margin-bottom:10px', text: 'Nama rekening dipakai AI untuk mengenali transfer antar kantong dari foto bukti transfer. Pisahkan dengan koma, boleh potongan nama atau 4 digit akhir rekening.' })]);
    state.data.settings.Kantong.forEach(function (k, i) {
      var emoji = el('input', { id: 'kantong-emoji-' + i, value: k.emoji || '', maxlength: '4', placeholder: '🙂' });
      var acc = el('input', { id: 'kantong-rek-' + i, value: k.accounts || '', placeholder: k.reserve ? 'contoh: tabungan, 5566' : 'contoh: Siti Rahma, 9876' });
      if (k.reserve) {
        var startIn = el('input', { id: 'kas-saldo-awal', inputmode: 'numeric', value: state.data.reserve && state.data.reserve.start ? String(state.data.reserve.start) : '', placeholder: 'contoh: 2500000' });
        sec.appendChild(el('div', { class: 'field' }, [el('label', { for: 'kas-saldo-awal', text: '🏦 Saldo awal Kas Besar (saldo rekening tabungan saat mulai dicatat)' }), startIn]));
        sec.appendChild(el('button', { class: 'btn ghost', style: 'width:100%;margin-bottom:12px', text: 'Simpan saldo awal', on: { click: function (e) {
          e.target.disabled = true;
          api('reserve.setStart', { amount: startIn.value.trim() }).then(function () { haptic('success'); toast('Tersimpan'); return refresh(); }).catch(function (err) { e.target.disabled = false; toast(err.message); });
        } } }));
      }
      sec.appendChild(el('div', { class: 'field' }, [el('label', { for: 'kantong-rek-' + i, text: k.reserve ? k.name + ' — nama/nomor rekening tabungan' : 'Kantong ' + k.name }),
        el('div', { style: 'display:grid;grid-template-columns:64px 1fr;gap:8px' }, [emoji, acc])]));
      sec.appendChild(el('button', { class: 'btn ghost', style: 'width:100%;margin-bottom:12px', text: 'Simpan kantong ' + k.name, on: { click: function (e) {
        e.target.disabled = true;
        api('settings.pocket', { name: k.name, emoji: emoji.value.trim(), accounts: acc.value.trim() }).then(function () { haptic('success'); toast('Tersimpan'); return refresh(); }).catch(function (err) { e.target.disabled = false; toast(err.message); });
      } } }));
    });
    return sec;
  }

  function billSettings() {
    var d = state.data;
    var cats = d.settings.Pengeluaran.filter(function (c) { return c.active; }).map(function (c) { return c.name; });
    var draft = (d.settings.bills || []).map(function (x) { return Object.assign({}, x); });
    var frag = el('div', { style: 'display:grid;gap:12px' });
    var sec = el('section', { class: 'card' });
    function draw() {
      sec.replaceChildren(el('h2', {}, ['Tagihan rutin', el('small', { style: 'color:var(--fg-2)', text: draft.length + ' tagihan' })]));
      sec.appendChild(el('p', { class: 'note', style: 'margin-bottom:8px', text: 'Bot mengingatkan jam 07.00, 2 hari sebelum dan pada hari jatuh tempo. Kosongkan nominal bila berubah-ubah (mis. listrik).' }));
      draft.forEach(function (b, i) {
        var n = i + 1;
        var catList = cats.indexOf(b.category) >= 0 || !b.category ? cats : cats.concat([b.category]);
        var catSel = select(catList, b.category || (cats.indexOf('Tagihan') >= 0 ? 'Tagihan' : cats[0]));
        b.category = catSel.value;
        catSel.setAttribute('aria-label', 'Kategori tagihan ' + n); catSel.className = 'b-cat';
        catSel.addEventListener('change', function () { b.category = catSel.value; });
        var who = select([''].concat(d.people).map(function (p) { return { value: p, text: p || '— siapa saja —' }; }), b.pocket || '');
        who.setAttribute('aria-label', 'Biasa dibayar oleh, tagihan ' + n); who.className = 'b-who';
        who.addEventListener('change', function () { b.pocket = who.value; });
        sec.appendChild(el('div', { class: 'brow' }, [
          el('input', { value: b.emoji || '', maxlength: '4', placeholder: '📑', 'aria-label': 'Emoji tagihan ' + n, on: { input: function (e) { b.emoji = e.target.value; } } }),
          el('input', { value: b.name || '', class: 'b-name', placeholder: 'Angsuran motor', 'aria-label': 'Nama tagihan ' + n, on: { input: function (e) { b.name = e.target.value; } } }),
          el('label', { class: 'b-cap b-amt' }, ['Nominal', el('input', { value: b.amount ? String(b.amount) : '', inputmode: 'numeric', class: 'b-amt-in', placeholder: 'kosong = berubah', 'aria-label': 'Nominal tagihan ' + n, on: { input: function (e) { b.amount = e.target.value; } } })]),
          el('label', { class: 'b-cap b-day' }, ['Tgl', el('input', { value: b.day ? String(b.day) : '', inputmode: 'numeric', class: 'b-day-in', placeholder: '1–31', 'aria-label': 'Tanggal jatuh tempo tagihan ' + n, on: { input: function (e) { b.day = e.target.value; } } })]),
          catSel, who,
          el('div', { class: 'tools' }, [
            el('button', { class: 'switch', role: 'switch', 'aria-checked': String(b.active !== false), 'aria-label': 'Aktif', on: { click: function () { b.active = b.active === false; draw(); } } }),
            el('button', { class: 'icon-btn', 'aria-label': 'Hapus tagihan', text: '🗑', on: { click: function () { draft.splice(i, 1); draw(); } } }),
          ]),
        ]));
      });
      sec.appendChild(el('button', { class: 'btn ghost', style: 'width:100%;margin-top:8px', text: '+ Tambah tagihan', on: { click: function () { draft.push({ name: '', emoji: '', amount: '', day: '', category: '', pocket: '', active: true }); draw(); } } }));
    }
    draw();
    frag.appendChild(sec);
    frag.appendChild(el('button', { class: 'btn primary', text: 'Simpan tagihan', on: { click: function (e) {
      e.target.disabled = true;
      api('bills.save', { bills: draft.filter(function (b) { return String(b.name || '').trim(); }) })
        .then(function () { haptic('success'); toast('Tagihan tersimpan'); return refresh(); })
        .catch(function (err) { e.target.disabled = false; toast(err.message); });
    } } }));
    return frag;
  }

  function targetSettings() {
    var t = state.data.targets;
    var potMode = !!state.data.reserve;
    var draft = t.all.map(function (x) { return { name: x.name, from: x.name, emoji: x.emoji, amount: x.amount, active: x.active }; });
    var frag = el('div', { style: 'display:grid;gap:12px' });
    var sec = el('section', { class: 'card' });
    var start = el('input', { id: 'mulai-menabung', type: 'month', value: t.start || state.data.month });
    function draw() {
      sec.replaceChildren(el('h2', {}, [potMode ? 'Pos tabungan Kas Besar' : 'Target (diisi berurutan)', el('small', { style: 'color:var(--fg-2)', text: draft.length + (potMode ? ' pos' : ' target') })]));
      if (potMode) sec.appendChild(el('p', { class: 'note', style: 'margin-bottom:8px', text: 'Pos "Umum" selalu ada (saldo awal & setoran tanpa pos). Nominal = target, boleh kosong. Ganti nama ikut memperbarui catatan lama.' }));
      if (!draft.length) sec.appendChild(el('p', { class: 'empty', text: potMode ? 'Belum ada pos. Tambahkan di bawah, mis. Dana Darurat, Sekolah, Lebaran.' : 'Belum ada target. Tambahkan di bawah.' }));
      draft.forEach(function (d, i) {
        var em = el('input', { value: d.emoji, maxlength: '4', 'aria-label': 'Emoji target ' + (i + 1), placeholder: '🎯', on: { input: function (e) { d.emoji = e.target.value; } } });
        var nm = el('input', { value: d.name, 'aria-label': 'Nama target ' + (i + 1), placeholder: 'Dana Darurat', on: { input: function (e) { d.name = e.target.value; } } });
        var am = el('input', { value: d.amount ? String(d.amount) : '', inputmode: 'numeric', 'aria-label': 'Nominal target ' + (i + 1), placeholder: potMode ? 'target (opsional)' : '10000000', on: { input: function (e) { d.amount = e.target.value; } } });
        sec.appendChild(el('div', { class: 'trow' }, [em, nm, am, el('div', { class: 'tools' }, [
          el('span', { class: 'note', style: 'margin-right:auto', text: (potMode ? 'Pos ' : 'Urutan ') + (i + 1) }),
          el('button', { class: 'icon-btn', 'aria-label': 'Naikkan', text: '↑', disabled: i === 0, on: { click: function () { draft.splice(i - 1, 0, draft.splice(i, 1)[0]); draw(); } } }),
          el('button', { class: 'icon-btn', 'aria-label': 'Turunkan', text: '↓', disabled: i === draft.length - 1, on: { click: function () { draft.splice(i + 1, 0, draft.splice(i, 1)[0]); draw(); } } }),
          el('button', { class: 'switch', role: 'switch', 'aria-checked': String(d.active !== false), 'aria-label': 'Aktif', on: { click: function () { d.active = d.active === false; draw(); } } }),
          el('button', { class: 'icon-btn', 'aria-label': 'Hapus target', text: '🗑', on: { click: function () { draft.splice(i, 1); draw(); } } }),
        ])]));
      });
      sec.appendChild(el('button', { class: 'btn ghost', style: 'width:100%;margin-top:8px', text: potMode ? '+ Tambah pos' : '+ Tambah target', on: { click: function () { draft.push({ name: '', emoji: '', amount: '', active: true }); draw(); } } }));
    }
    draw();
    frag.appendChild(sec);
    if (!potMode) frag.appendChild(el('section', { class: 'card' }, [
      el('div', { class: 'field' }, [el('label', { for: 'mulai-menabung', text: 'Mulai menabung (bulan pertama yang dihitung)' }), start]),
      el('p', { class: 'note', text: 'Tabungan = jumlah sisa (pemasukan − pengeluaran) bulan-bulan yang sudah selesai sejak bulan ini. Bulan minus ikut mengurangi.' }),
    ]));
    frag.appendChild(el('button', { class: 'btn primary', text: potMode ? 'Simpan pos' : 'Simpan target', on: { click: function (e) {
      e.target.disabled = true;
      var list = draft.filter(function (d) { return String(d.name || '').trim(); });
      api('targets.save', { targets: list })
        .then(function () { return !potMode && start.value && start.value !== t.start ? api('targets.setStart', { month: start.value }) : null; })
        .then(function () { haptic('success'); toast(potMode ? 'Pos tersimpan' : 'Target tersimpan'); return refresh(); })
        .catch(function (err) { e.target.disabled = false; toast(err.message); });
    } } }));
    return frag;
  }

  // ---------- Lembar (sheet) ----------
  function sheet(children) {
    var layer = document.getElementById('layer');
    var scrim = el('div', { class: 'scrim', on: { click: function (e) { if (e.target === scrim) close(); } } });
    scrim.appendChild(el('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' }, [el('div', { class: 'grab' })].concat(children)));
    layer.replaceChildren(scrim);
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    if (tg && tg.BackButton) { tg.BackButton.show(); tg.BackButton.onClick(close); }
    function close() {
      layer.replaceChildren(); document.removeEventListener('keydown', onKey);
      if (tg && tg.BackButton) { tg.BackButton.offClick(close); tg.BackButton.hide(); }
    }
    return close;
  }
  function field(id, label, input) { input.id = id; return el('div', { class: 'field' }, [el('label', { for: id, text: label }), input]); }
  function select(options, value) {
    return el('select', {}, options.map(function (o) { var v = typeof o === 'string' ? o : o.value; return el('option', { value: v, text: typeof o === 'string' ? o : o.text, selected: v === value }); }));
  }
  function saving(btn, promise, okMsg, close) {
    btn.disabled = true;
    return promise.then(function () { haptic('success'); toast(okMsg); close(); return refresh(); })
      .catch(function (err) { btn.disabled = false; haptic('error'); toast(err.message); });
  }

  function openPocket(p) {
    var listBox = el('div', { class: 'pocket-txs' }, [el('div', { class: 'skeleton' }, [el('div', { style: 'height:60px' })])]);
    var others = state.data.people.filter(function (n) { return n !== p.name; });
    var close = sheet([
      el('h3', { text: 'Kantong ' + p.name }),
      el('p', { class: 'muted', text: monthLabel(state.month, true) + ' · dihitung dari nol tiap tanggal 1' }),
      el('div', { class: 'kv num' }, [
        el('span', { text: 'Pemasukan' }), el('span', { class: 'num', text: rp(p.masuk) }),
        el('span', { text: 'Dari kantong lain' }), el('span', { class: 'num', text: rp(p.dari) }),
        el('span', { text: 'Ke kantong lain' }), el('span', { class: 'num', text: '−' + rp(p.ke) }),
        p.dariKas ? el('span', { text: 'Ambil dari Kas Besar' }) : null, p.dariKas ? el('span', { class: 'num', text: rp(p.dariKas) }) : null,
        p.keKas ? el('span', { text: 'Setor ke Kas Besar' }) : null, p.keKas ? el('span', { class: 'num', text: '−' + rp(p.keKas) }) : null,
        el('span', { text: 'Belanja' }), el('span', { class: 'num', text: '−' + rp(p.belanja) }),
        el('span', { class: 'total', text: 'Sisa' }), el('span', { class: 'num total', text: rp(p.sisa) }),
      ]),
      el('div', { class: 'actions' }, [
        others.length ? el('button', { class: 'btn primary', text: '🔁 Pindah ke ' + others[0], on: { click: function () { close(); openMove(p.name); } } }) : null,
        el('button', { class: 'btn ghost', text: '⬇️ Setor Kas Besar', on: { click: function () { close(); openKas('in'); } } }),
      ]),
      listBox,
    ]);
    function fill() {
      var rows = (state.txs || []).filter(function (t) { return t.user === p.name || t.to === p.name; });
      listBox.replaceChildren(el('h4', { class: 'sheet-sub' }, ['Transaksi ' + monthLabel(state.month, true), el('small', { text: rows.length + ' catatan' })]));
      if (!rows.length) listBox.appendChild(el('p', { class: 'empty', text: 'Belum ada transaksi.' }));
      rows.forEach(function (t) { var r = txRow(t); r.addEventListener('click', close, true); listBox.appendChild(r); });
    }
    if (state.txs) fill(); else loadTxs().then(fill).catch(function (e) { listBox.replaceChildren(el('p', { class: 'empty', text: e.message })); });
  }

  function openMove(from) {
    var people = state.data.people;
    var toSel = select(people.filter(function (n) { return n !== from; }));
    var amt = el('input', { inputmode: 'numeric', placeholder: 'contoh: 500000' });
    var date = el('input', { type: 'date', value: state.data.isCurrent ? localToday() : state.month + '-01' });
    var btn = el('button', { class: 'btn primary', text: 'Simpan' });
    var close = sheet([
      el('h3', { text: 'Pindah kantong' }),
      el('p', { class: 'muted', text: 'Dari ' + from + ' · tidak mengubah total keluarga' }),
      field('pindah-ke', 'Ke kantong', toSel), field('pindah-nominal', 'Nominal', amt), field('pindah-tanggal', 'Tanggal', date),
      el('div', { class: 'actions' }, [el('button', { class: 'btn ghost', text: 'Batal', on: { click: function () { close(); } } }), btn]),
    ]);
    btn.addEventListener('click', function () {
      if (!amt.value.trim()) { amt.focus(); return; }
      saving(btn, api('moveMoney', { from: from, to: toSel.value, amount: amt.value, date: date.value }), 'Tersimpan', close);
    });
  }

  function openTx(t) {
    var people = state.data.people;
    var types = [T_EXP, T_INC].concat(people.length > 1 ? [T_MOVE] : []);
    if (t.type === T_EV_IN || t.type === T_EV_OUT) types = [t.type]; // transaksi kantong acara uang kantor: jenis tetap
    var typeSel = select(types, t.type);
    var catBox = el('div'), toBox = el('div');
    var catSel, toSel;
    function drawType() {
      var ty = typeSel.value;
      catBox.replaceChildren(); toBox.replaceChildren();
      if (ty === T_MOVE) {
        toSel = select(people.concat([KAS]), t.type === T_MOVE ? t.to : people.filter(function (n) { return n !== personSel.value; })[0]);
        toBox.appendChild(field('edit-ke', 'Ke kantong', toSel));
        catSel = null;
      } else {
        var all = state.data.settings[ty === T_INC ? 'Pemasukan' : 'Pengeluaran'];
        var cur = ty === t.type ? t.category : fallback(ty);
        // Kategori yang sudah dinonaktifkan tetap ditampilkan untuk catatan lamanya.
        var list = all.filter(function (s) { return s.active || s.name === cur; });
        if (!list.some(function (s) { return s.name === cur; })) list = list.concat([{ name: cur, emoji: '' }]);
        catSel = select(list.map(function (s) { return { value: s.name, text: (s.emoji ? s.emoji + ' ' : '') + s.name }; }), cur);
        catBox.appendChild(field('edit-kategori', 'Kategori', catSel));
      }
      var lbl = document.querySelector('label[for="edit-kantong"]');
      if (lbl) lbl.textContent = ty === T_MOVE ? 'Dari kantong' : 'Kantong';
    }
    var personSel = select(people.concat(t.user === KAS || t.type === T_MOVE ? [KAS] : []).concat(people.indexOf(t.user) >= 0 || t.user === KAS ? [] : [t.user]), t.user);
    typeSel.addEventListener('change', drawType);
    var amt = el('input', { inputmode: 'numeric', value: String(t.amount) });
    var date = el('input', { type: 'date', value: t.date });
    var merchant = el('input', { value: t.merchant || '' });
    var note = el('input', { value: t.note || '' });
    var save = el('button', { class: 'btn primary', text: 'Simpan' });
    var del = el('button', { class: 'btn danger', text: 'Hapus' });
    drawType();
    var close = sheet([
      el('h3', { text: t.merchant || t.category }),
      el('p', { class: 'muted', text: dayLabel(t.date) + ' · ' + t.source }),
      field('edit-jenis', 'Jenis', typeSel), catBox,
      el('div', { class: 'row-2' }, [field('edit-nominal', 'Nominal (Rp)', amt), field('edit-tanggal', 'Tanggal', date)]),
      field('edit-kantong', typeSel.value === T_MOVE ? 'Dari kantong' : 'Kantong', personSel), toBox,
      field('edit-toko', 'Toko / penerima', merchant), field('edit-catatan', 'Catatan', note),
      el('div', { class: 'actions' }, [del, save]),
    ]);
    save.addEventListener('click', function () {
      var patch = { type: typeSel.value, amount: amt.value, date: date.value, merchant: merchant.value, note: note.value };
      if (personSel.value !== t.user) patch.person = personSel.value;
      if (catSel && (typeSel.value !== t.type || catSel.value !== t.category)) patch.category = catSel.value;
      if (toSel && typeSel.value === T_MOVE) patch.to = toSel.value;
      saving(save, api('updateTx', { id: t.id, patch: patch }), 'Tersimpan', close);
    });
    var armed = false;
    del.addEventListener('click', function () {
      if (!armed) { armed = true; del.textContent = 'Yakin hapus?'; return; }
      saving(del, api('deleteTx', { id: t.id }), 'Dihapus', close);
    });
  }

  function openRename(kind, s) {
    var input = el('input', { value: s.name });
    var btn = el('button', { class: 'btn primary', text: 'Simpan' });
    var close = sheet([
      el('h3', { text: 'Ganti nama' }),
      el('p', { class: 'muted', text: 'Catatan lama dengan nama "' + s.name + '" ikut diganti.' }),
      field('nama-baru', 'Nama baru', input),
      el('div', { class: 'actions' }, [el('button', { class: 'btn ghost', text: 'Batal', on: { click: function () { close(); } } }), btn]),
    ]);
    btn.addEventListener('click', function () {
      var n = input.value.trim(); if (!n || n === s.name) { close(); return; }
      saving(btn, api('settings.rename', { kind: kind, name: s.name, newName: n }), '"' + s.name + '" → "' + n + '"', close);
    });
  }

  function openAdd(kind) {
    var name = el('input', { placeholder: 'contoh: Pendidikan' });
    var emoji = el('input', { placeholder: 'contoh: 🎓', maxlength: '4' });
    var hint = el('input', { placeholder: 'contoh: SPP, les, buku sekolah' });
    var btn = el('button', { class: 'btn primary', text: 'Tambah' });
    var close = sheet([
      el('h3', { text: 'Tambah ' + (kind === 'Sumber' ? 'sumber dana' : 'kategori ' + kind.toLowerCase()) }),
      el('p', { class: 'muted', text: 'Petunjuk membantu AI memilih kategori yang tepat.' }),
      field('nama-kategori', 'Nama', name),
      kind === 'Sumber' ? null : field('emoji-kategori', 'Emoji', emoji),
      field('petunjuk-kategori', 'Petunjuk untuk AI', hint),
      el('div', { class: 'actions' }, [el('button', { class: 'btn ghost', text: 'Batal', on: { click: function () { close(); } } }), btn]),
    ]);
    btn.addEventListener('click', function () {
      if (!name.value.trim()) { name.focus(); return; }
      saving(btn, api('settings.add', { kind: kind, name: name.value.trim(), emoji: emoji.value.trim(), hint: hint.value.trim() }), 'Ditambahkan: ' + name.value.trim(), close);
    });
  }

  // ---------- Mulai ----------
  // Selalu tema terang (di Telegram maupun browser), apa pun tema Telegram/HP.
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', 'light');
    try {
      if (tg && inTelegram) {
        tg.setHeaderColor('#f5f5f7'); tg.setBackgroundColor('#f5f5f7');
        if (tg.setBottomBarColor) tg.setBottomBarColor('#ffffff');
      }
    } catch (e) { /* Telegram versi lama */ }
  }

  /** Halaman masuk untuk browser biasa. Menutupi aplikasi sampai login berhasil. */
  function showLogin(message) {
    state.data = null; state.txs = null; loadSeq++;
    document.getElementById('layer').replaceChildren();
    document.getElementById('app').hidden = true;
    document.querySelector('nav.tabs').hidden = true;
    var old = document.getElementById('login'); if (old) old.remove();
    var user = el('input', { id: 'login-user', name: 'username', autocomplete: 'username', autocapitalize: 'words', required: true, placeholder: 'mis. Baba' });
    var pass = el('input', { id: 'login-pass', name: 'password', type: 'password', autocomplete: 'current-password', required: true });
    var err = el('p', { class: 'login-error', role: 'alert', hidden: !message, text: message || '' });
    var btn = el('button', { class: 'btn primary', type: 'submit', text: 'Masuk' });
    var form = el('form', { class: 'login card', id: 'login' }, [
      el('div', { style: 'font-size:40px;text-align:center', text: '📊' }),
      el('h1', { text: 'Dompet Keluarga' }),
      el('p', { class: 'muted', text: 'Masuk dengan user & sandi. Sandi dibuat lewat /sandi di chat pribadi bot.' }),
      field('login-user', 'User', user), field('login-pass', 'Sandi', pass), err, btn,
    ]);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      btn.disabled = true; err.hidden = true;
      api('login', { user: user.value, password: pass.value }).then(function (d) {
        setToken(d.token); form.remove();
        document.getElementById('app').hidden = false;
        document.querySelector('nav.tabs').hidden = false;
        state.tab = 'beranda'; load(null);
      }).catch(function (x) {
        btn.disabled = false; err.textContent = x.message; err.hidden = false; pass.select();
      });
    });
    document.body.appendChild(form);
    (user.value ? pass : user).focus();
  }

  function start() {
    applyTheme();
    if (tg && inTelegram) { tg.ready(); tg.expand(); tg.onEvent && tg.onEvent('themeChanged', applyTheme); }
    if (!window.APP_API && !inTelegram && !getToken()) return showLogin();
    load(null);
  }
  start();
})();
