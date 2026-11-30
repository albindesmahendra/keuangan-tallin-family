// Susunan gambar laporan (1600x1200, tema terang) untuk Satori / @vercel/og.
// Hanya flexbox dan warna literal (Satori tidak mendukung CSS variable/grid).

const C = {
  bg: '#f3f6fb', surface: '#ffffff', surface2: '#eef3fa', line: '#e2e8f1',
  fg: '#0f1b2d', fg2: '#4a5872', fg3: '#8492a8', primary: '#1f6fe5',
  income: '#12a05c', incomeSoft: '#e2f6ec', expense: '#e07812', expenseSoft: '#fff1e2',
  danger: '#d93f3f', dangerSoft: '#fde8e8',
};
// 9 warna kategori (urutan baris di Pengaturan) + abu-abu untuk cadangan/sisanya.
const SLOTS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948', '#0b8fa8'];
const GRAY = '#9aa3b2';
const POCKET_BG = {
  green: 'linear-gradient(140deg, #0e9150, #3ccb86)',
  pink: 'linear-gradient(140deg, #e2487f, #ff8fb1)',
  gray: 'linear-gradient(140deg, #6b7a90, #98a6b9)',
};

export function rp(n) {
  const s = Math.round(Math.abs(n || 0)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (n < 0 ? '−Rp ' : 'Rp ') + s;
}
export function short(n) {
  const a = Math.abs(n || 0), sign = n < 0 ? '−' : '';
  if (a >= 1e6) return sign + String(Math.round(a / 1e5) / 10).replace('.', ',') + 'jt';
  if (a >= 1e3) return sign + Math.round(a / 1e3) + 'rb';
  return sign + Math.round(a);
}
function slotColor(item) {
  if (/^lain/i.test(item.category) || item.slot < 0 || item.slot > 8) return GRAY;
  return SLOTS[item.slot];
}

function h(type, style, children, extra) {
  const props = Object.assign({ style: Object.assign({ display: 'flex' }, style || {}) }, extra || {});
  if (children !== undefined) props.children = children;
  return { type, props };
}
const card = (style, children) => h('div', Object.assign({ flexDirection: 'column', background: C.surface, border: `2px solid ${C.line}`, borderRadius: 28, padding: '22px 26px', gap: 8 }, style), children);
const text = (t, style) => h('div', style, String(t));
const row = (left, right, style) => h('div', Object.assign({ justifyContent: 'space-between', alignItems: 'center' }, style), [left, right]);

function pill(t, good) {
  return text(t, { alignSelf: 'flex-start', fontSize: 17, fontWeight: 700, borderRadius: 99, padding: '4px 12px', background: good ? C.incomeSoft : C.dangerSoft, color: good ? C.income : C.danger });
}
function vs(cur, prev, label, goodWhenDown) {
  if (!prev) return pill('bulan lalu: —', true);
  const pct = Math.round(((cur - prev) / prev) * 100);
  const good = goodWhenDown ? pct <= 0 : pct >= 0;
  return pill(`${pct >= 0 ? '↑' : '↓'} ${Math.abs(pct)}% vs ${label}`, good);
}

function donut(items, total) {
  // total = pengeluaran sebenarnya (boleh 0); pembagi untuk potongan tidak boleh 0.
  const div = total || 1;
  const R = 70, CIRC = 2 * Math.PI * R, GAP = items.length > 1 ? 3 : 0;
  let off = 0;
  const circles = items.map((it) => {
    const len = (it.amount / div) * CIRC, vis = Math.max(0.5, len - GAP);
    const el = { type: 'circle', props: { cx: 100, cy: 100, r: R, fill: 'none', stroke: slotColor(it), strokeWidth: 30, strokeDasharray: `${vis} ${CIRC - vis}`, strokeDashoffset: -off, transform: 'rotate(-90 100 100)' } };
    off += len;
    return el;
  });
  if (!items.length) circles.push({ type: 'circle', props: { cx: 100, cy: 100, r: R, fill: 'none', stroke: C.line, strokeWidth: 30 } });
  return h('div', { position: 'relative', width: 240, height: 240, flexShrink: 0 }, [
    { type: 'svg', props: { width: 240, height: 240, viewBox: '0 0 200 200', children: circles } },
    h('div', { position: 'absolute', top: 0, left: 0, width: 240, height: 240, flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }, [
      text('Pengeluaran', { fontSize: 16, fontWeight: 600, color: C.fg2 }),
      text(short(total), { fontSize: 30, fontWeight: 800, color: C.fg }),
    ]),
  ]);
}

export function reportElement(d) {
  const s = d.summary;
  const total = s.expense || 0;
  const used = s.usedPct === null || s.usedPct === undefined ? null : Math.min(100, s.usedPct);
  const prevShort = (d.prevLabel || '').slice(0, 3);

  const hero = h('div', { flexDirection: 'column', gap: 8, background: 'linear-gradient(135deg, #1f6fe5, #4f9cff)', borderRadius: 28, padding: '28px 30px 26px', color: '#fff' }, [
    text(d.isCurrent ? 'Sisa bulan ini (berjalan)' : 'Sisa bulan ini', { fontSize: 22, opacity: 0.92 }),
    text(rp(s.sisa), { fontSize: 52, fontWeight: 800, letterSpacing: -1 }),
    used === null ? null : h('div', { height: 14, borderRadius: 99, background: 'rgba(255,255,255,0.28)', marginTop: 6 }, [h('div', { width: `${used}%`, height: 14, borderRadius: 99, background: '#fff' })]),
    h('div', { gap: 10, flexWrap: 'wrap', marginTop: 4 }, [
      text(used === null ? 'Belum ada pemasukan tercatat' : `${s.usedPct}% pemasukan terpakai`, { background: 'rgba(255,255,255,0.2)', borderRadius: 99, padding: '6px 16px', fontSize: 18, fontWeight: 700 }),
      s.overBudget ? text(`⚠️ ${s.overBudget} kategori lewat anggaran`, { background: 'rgba(255,255,255,0.2)', borderRadius: 99, padding: '6px 16px', fontSize: 18, fontWeight: 700 }) : null,
    ].filter(Boolean)),
  ].filter(Boolean));

  const stat = (label, arrow, soft, color, value, badge) => card({ flex: 1, minWidth: 0, padding: '20px 18px', gap: 6 }, [
    h('div', { alignItems: 'center', gap: 10 }, [
      text(arrow, { width: 44, height: 44, borderRadius: 14, background: soft, color, fontSize: 22, fontWeight: 800, alignItems: 'center', justifyContent: 'center' }),
      text(label, { fontSize: 19, fontWeight: 800, color: C.fg }),
    ]),
    text(rp(value), { fontSize: 24, fontWeight: 800, color: C.fg }),
    badge,
  ]);

  const mini = (title, rows) => card({ padding: '22px 26px', gap: 8 }, [text(title, { fontSize: 21, fontWeight: 800, color: C.fg })].concat(rows));
  const mrow = (left, right, color) => row(text(left, { fontSize: 18, color: C.fg, flex: 1 }), text(right, { fontSize: 18, fontWeight: 700, color: color || C.fg }));

  const changes = (d.changes || []).length
    ? d.changes.map((c) => mrow(`${c.diff > 0 ? '↑' : '↓'}  ${c.emoji || ''} ${c.category}`, `${c.diff > 0 ? '+' : '−'}${short(Math.abs(c.diff))}`, c.diff > 0 ? C.danger : C.income))
    : [text('Tidak ada perubahan berarti.', { fontSize: 18, color: C.fg2 })];
  const hb = d.habits || {};
  const habits = [
    mrow('Rata-rata per hari', 'Rp ' + short(hb.avgPerDay || 0)),
    mrow('Paling boros' + (hb.busiest ? ' · ' + hb.busiest.label : ''), hb.busiest ? 'Rp ' + short(hb.busiest.amount) : '—'),
    mrow('Hari tanpa belanja', `${hb.noSpendDays || 0} hari`),
  ];

  const col1 = h('div', { flexDirection: 'column', gap: 20, width: 440, flexShrink: 0 }, [
    hero,
    h('div', { gap: 16 }, [
      stat('Pemasukan', '↓', C.incomeSoft, C.income, s.income, vs(s.income, s.prevIncome, prevShort, false)),
      stat('Pengeluaran', '↑', C.expenseSoft, C.expense, s.expense, vs(s.expense, s.prevExpense, prevShort, true)),
    ]),
    mini(`📊 Dibanding ${d.prevLabel}`, changes),
    mini('📆 Kebiasaan harian', habits),
  ]);

  const items = d.donut || [];
  const top3 = items.slice(0, 3).reduce((a, x) => a + x.amount, 0);
  const legend = items.map((it, i) => h('div', { alignItems: 'center', gap: 14, padding: '9px 0', borderTop: i ? `2px solid ${C.line}` : 'none', fontSize: 21 }, [
    h('div', { width: 18, height: 18, borderRadius: 6, background: slotColor(it), flexShrink: 0 }),
    text(`${it.emoji || ''} ${it.category}`, { flex: 1, color: C.fg }),
    text(`${short(it.amount)} · ${total ? Math.round((it.amount / total) * 100) : 0}%`, { color: C.fg2 }),
  ]));
  if (d.donutRest) legend.push(text(`+ kategori lain ${short(d.donutRest)}`, { fontSize: 19, color: C.fg3, paddingTop: 8 }));
  const col2 = card({ flex: 1, minWidth: 0, gap: 10, padding: '26px 30px' }, [
    row(text('Ke mana uang bulan ini', { fontSize: 26, fontWeight: 800, color: C.fg }), text(`${d.txCount || 0} transaksi`, { fontSize: 18, fontWeight: 600, color: C.fg3 })),
    h('div', { alignItems: 'center', gap: 28 }, [
      donut(items, total),
      items.length
        ? h('div', { flexDirection: 'column', fontSize: 21, color: C.fg2, gap: 4, flex: 1, minWidth: 0 }, [
          text('Terbesar:', {}),
          text(items[0].category, { fontWeight: 800, color: C.fg }),
          text(`${total ? Math.round((items[0].amount / total) * 100) : 0}%`, {}),
          items.length > 3 ? text('3 kategori teratas:', { marginTop: 6 }) : null,
          items.length > 3 ? text(`${Math.round((top3 / total) * 100)}%`, { fontWeight: 800, color: C.fg }) : null,
        ].filter(Boolean))
        : text('Belum ada pengeluaran.', { fontSize: 21, color: C.fg2 }),
    ]),
    h('div', { flexDirection: 'column', marginTop: 6 }, legend),
  ]);

  const pocketCard = (p) => card({ padding: '22px 26px', gap: 4 }, [
    h('div', { flexDirection: 'column', gap: 4, background: POCKET_BG[p.color] || POCKET_BG.gray, color: '#fff', borderRadius: 20, padding: '12px 18px', margin: '-8px -10px 4px' }, [
      h('div', { alignItems: 'center', gap: 12 }, [
        text(p.emoji || (p.name || '?').charAt(0), { width: 44, height: 44, borderRadius: 22, background: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 800 }),
        text(p.name, { fontSize: 22, fontWeight: 700 }),
      ]),
      text(rp(p.sisa), { fontSize: 32, fontWeight: 800 }),
    ]),
    row(text('Pemasukan', { fontSize: 18, color: C.fg }), text(rp(p.masuk), { fontSize: 18, fontWeight: 700, color: C.fg }), { padding: '0 4px' }),
    (p.dari || !(p.keKas || p.dariKas)) && row(text(`Dari ${p.partner || 'kantong lain'}`, { fontSize: 18, color: C.fg }), text(rp(p.dari), { fontSize: 18, fontWeight: 700, color: C.fg }), { padding: '0 4px' }),
    (p.ke || !(p.keKas || p.dariKas)) && row(text(`Ke ${p.partner || 'kantong lain'}`, { fontSize: 18, color: C.fg }), text((p.ke ? '−' : '') + rp(p.ke), { fontSize: 18, fontWeight: 700, color: C.fg }), { padding: '0 4px' }),
    p.dariKas ? row(text('Dari Kas Besar', { fontSize: 18, color: C.fg }), text(rp(p.dariKas), { fontSize: 18, fontWeight: 700, color: C.fg }), { padding: '0 4px' }) : null,
    p.keKas ? row(text('Setor Kas Besar', { fontSize: 18, color: C.fg }), text('−' + rp(p.keKas), { fontSize: 18, fontWeight: 700, color: C.fg }), { padding: '0 4px' }) : null,
    row(text('Belanja', { fontSize: 18, color: C.fg }), text((p.belanja ? '−' : '') + rp(p.belanja), { fontSize: 18, fontWeight: 700, color: C.fg }), { padding: '0 4px' }),
    row(text('Sisa', { fontSize: 20, fontWeight: 800, color: C.fg }), text(rp(p.sisa), { fontSize: 20, fontWeight: 800, color: C.fg }), { borderTop: `2px solid ${C.line}`, marginTop: 2, paddingTop: 8, paddingLeft: 4, paddingRight: 4 }),
  ].filter(Boolean));

  const t = d.target;
  const kb = d.reserve;
  const showKas = kb && (kb.balance || kb.monthIn || kb.monthOut || kb.start);
  const kasPart = showKas ? [
    row(text(`${kb.emoji || '🏦'} Kas Besar`, { fontSize: 21, fontWeight: 800, color: C.fg }), text(rp(kb.balance), { fontSize: 24, fontWeight: 800, color: kb.balance < 0 ? C.danger : C.fg })),
    text(`Bulan ini: setor ${short(kb.monthIn)} · ambil ${short(kb.monthOut)}`, { fontSize: 16, color: C.fg2 }),
    (kb.pots || []).filter((p) => p.balance).length > 1
      ? text('Pos: ' + kb.pots.filter((p) => p.balance).sort((a, b) => b.balance - a.balance).slice(0, 3).map((p) => `${p.name} ${short(p.balance)}`).join(' · '), { fontSize: 16, color: C.fg2 })
      : null,
    h('div', { height: 2, background: C.line, margin: '4px 0' }),
  ].filter(Boolean) : [];
  const targetCard = card({ padding: '22px 26px', gap: 8 }, kasPart.concat([
    row(text('🎯 Target tabungan', { fontSize: 21, fontWeight: 800, color: C.fg }), text(d.potMode ? 'per pos' : 'diisi berurutan', { fontSize: 17, color: C.fg3 })),
    t
      ? h('div', { flexDirection: 'column', gap: 8 }, [
        row(text(`${t.emoji || ''} ${t.name}`, { fontSize: 18, color: C.fg }), text(`${t.pct}%`, { fontSize: 18, fontWeight: 700, color: C.fg })),
        h('div', { height: 12, borderRadius: 99, background: C.surface2 }, [h('div', { width: `${Math.max(1, t.pct)}%`, height: 12, borderRadius: 99, background: C.income })]),
        text(`Rp ${short(t.filled)} / ${short(t.amount)}${t.eta ? ' · perkiraan ' + t.etaLabel : ''}`, { fontSize: 16, color: C.fg2 }),
      ])
      : text(d.hasTargets ? '🎉 Semua target tercapai' : 'Belum ada target', { fontSize: 18, color: C.fg2 }),
  ]));
  const col3 = h('div', { flexDirection: 'column', gap: 20, width: 450, flexShrink: 0 }, (d.pockets || []).map(pocketCard).concat([targetCard]));

  return h('div', { width: 1600, height: 1200, flexDirection: 'column', gap: 32, padding: 56, background: C.bg, fontFamily: 'Jakarta', color: C.fg }, [
    row(text(d.title, { fontSize: 64, fontWeight: 800, letterSpacing: -1.5, color: C.fg }), text(d.monthLabel, { fontSize: 40, fontWeight: 800, color: C.primary })),
    h('div', { gap: 32, flex: 1 }, [col1, col2, col3]),
  ]);
}
