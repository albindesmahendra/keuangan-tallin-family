// Susunan gambar laporan TAHUNAN (1600x1200, tema terang) untuk Satori / @vercel/og.
// Hanya flexbox dan warna literal.
import { rp, short } from './_report-element.js';

const C = {
  bg: '#f3f6fb', surface: '#ffffff', surface2: '#eef3fa', line: '#e2e8f1',
  fg: '#0f1b2d', fg2: '#4a5872', fg3: '#8492a8', primary: '#1f6fe5',
  income: '#12a05c', incomeSoft: '#e2f6ec', expense: '#e07812', expenseSoft: '#fff1e2', danger: '#d93f3f',
};
const SLOTS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948', '#0b8fa8'];
const GRAY = '#9aa3b2';
const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function h(type, style, children) {
  const props = { style: Object.assign({ display: 'flex' }, style || {}) };
  if (children !== undefined) props.children = children;
  return { type, props };
}
const text = (t, style) => h('div', style, String(t));
const card = (style, children) => h('div', Object.assign({ flexDirection: 'column', background: C.surface, border: `2px solid ${C.line}`, borderRadius: 28, padding: '24px 28px', gap: 10 }, style), children);
const row = (l, r, style) => h('div', Object.assign({ justifyContent: 'space-between', alignItems: 'center' }, style), [l, r]);
const monthName = (key) => MONTHS_LONG[Number(String(key).slice(5, 7)) - 1];
function slotColor(c) { return /^lain/i.test(c.category) || c.slot < 0 || c.slot > 8 ? GRAY : SLOTS[c.slot]; }

export function yearElement(d) {
  const stat = (label, value, color, soft, icon) => card({ flex: 1, gap: 6 }, [
    h('div', { alignItems: 'center', gap: 12 }, [
      text(icon, { width: 40, height: 40, borderRadius: 12, background: soft, color, alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 800 }),
      text(label, { fontSize: 22, fontWeight: 800, color: C.fg }),
    ]),
    text(rp(value), { fontSize: 40, fontWeight: 800, color: C.fg, letterSpacing: -1 }),
  ]);
  const hero = h('div', { flex: 1, flexDirection: 'column', gap: 6, borderRadius: 28, padding: '24px 28px', color: '#fff', background: 'linear-gradient(140deg, #1f6fe5, #4aa3ff)' }, [
    text('Sisa setahun', { fontSize: 22, fontWeight: 600, opacity: 0.9 }),
    text(rp(d.sisa), { fontSize: 44, fontWeight: 800, letterSpacing: -1 }),
    text(d.usedPct === null ? 'Belum ada pemasukan' : `${d.usedPct}% pemasukan terpakai`, { fontSize: 18, fontWeight: 600, opacity: 0.9 }),
  ]);

  const max = Math.max(1, ...d.months.map((m) => Math.max(m.income, m.expense)));
  const H = 520;
  const bars = h('div', { alignItems: 'flex-end', justifyContent: 'space-between', height: H + 40, gap: 6 }, d.months.map((m) => h('div', { flexDirection: 'column', alignItems: 'center', gap: 8, flex: 1 }, [
    h('div', { alignItems: 'flex-end', gap: 4, height: H }, [
      h('div', { width: 18, height: Math.max(3, (m.income / max) * H), borderRadius: 6, background: C.income }),
      h('div', { width: 18, height: Math.max(3, (m.expense / max) * H), borderRadius: 6, background: d.maxMonth && d.maxMonth.month === m.month ? C.danger : C.expense }),
    ]),
    text(m.label, { fontSize: 17, fontWeight: d.maxMonth && d.maxMonth.month === m.month ? 800 : 600, color: d.maxMonth && d.maxMonth.month === m.month ? C.danger : C.fg2 }),
  ])));
  const legend = h('div', { gap: 18, fontSize: 17, color: C.fg2, alignItems: 'center' }, [
    h('div', { alignItems: 'center', gap: 6 }, [h('div', { width: 14, height: 14, borderRadius: 4, background: C.income }), text('Masuk', {})]),
    h('div', { alignItems: 'center', gap: 6 }, [h('div', { width: 14, height: 14, borderRadius: 4, background: C.expense }), text('Keluar', {})]),
  ]);
  const highlight = (label, title, value, color) => h('div', { flex: 1, flexDirection: 'column', gap: 4, background: C.surface2, borderRadius: 18, padding: '14px 18px' }, [
    text(label, { fontSize: 17, color: C.fg2 }),
    text(title, { fontSize: 22, fontWeight: 800, color: color || C.fg }),
    text(value, { fontSize: 17, color: C.fg2 }),
  ]);
  const chart = card({ flex: 1, minWidth: 0, gap: 14 }, [
    row(text('Arus kas 12 bulan', { fontSize: 26, fontWeight: 800, color: C.fg }), legend),
    bars,
    h('div', { gap: 14 }, [
      highlight('📈 Paling boros', d.maxMonth ? monthName(d.maxMonth.month) : '—', d.maxMonth ? rp(d.maxMonth.expense) : 'belum ada data', C.danger),
      highlight('📉 Paling hemat', d.minMonth ? monthName(d.minMonth.month) : '—', d.minMonth ? rp(d.minMonth.expense) : 'belum ada data', C.income),
      highlight('🧮 Rata-rata keluar', `Rp ${short(d.avgExpense)}/bln`, `${d.activeMonths} bulan tercatat`),
    ]),
  ]);

  const topMax = Math.max(1, ...(d.topCats || []).map((c) => c.amount));
  const cats = card({ gap: 30, flex: 1 }, [
    text('Kategori terbesar', { fontSize: 24, fontWeight: 800, color: C.fg }),
    ...(d.topCats.length ? d.topCats.map((c) => h('div', { flexDirection: 'column', gap: 6 }, [
      row(text(`${c.emoji || '•'} ${c.category}`, { fontSize: 19, color: C.fg }), text(`${short(c.amount)} · ${c.pct}%`, { fontSize: 19, fontWeight: 700, color: C.fg2 })),
      h('div', { height: 10, borderRadius: 99, background: C.surface2 }, [h('div', { width: `${Math.max(2, (c.amount / topMax) * 100)}%`, height: 10, borderRadius: 99, background: slotColor(c) })]),
    ])) : [text('Belum ada pengeluaran.', { fontSize: 19, color: C.fg2 })]),
  ]);
  const growth = d.reserve.end - d.reserve.start;
  const kas = card({ gap: 8 }, [
    text('🏦 Kas Besar', { fontSize: 24, fontWeight: 800, color: C.fg }),
    row(text('Awal tahun', { fontSize: 19, color: C.fg2 }), text(rp(d.reserve.start), { fontSize: 19, fontWeight: 700, color: C.fg })),
    row(text('Akhir tahun', { fontSize: 19, color: C.fg2 }), text(rp(d.reserve.end), { fontSize: 19, fontWeight: 700, color: C.fg })),
    row(text('Pertumbuhan', { fontSize: 21, fontWeight: 800, color: C.fg }), text((growth >= 0 ? '+' : '') + rp(growth), { fontSize: 21, fontWeight: 800, color: growth >= 0 ? C.income : C.danger }),
      { borderTop: `2px solid ${C.line}`, paddingTop: 8 }),
    d.targetsDone && d.targetsDone.length
      ? text('🎯 Tercapai: ' + d.targetsDone.map((t) => `${t.emoji || ''} ${t.name}`.trim()).join(', '), { fontSize: 17, color: C.fg2 })
      : null,
  ].filter(Boolean));

  return h('div', { width: 1600, height: 1200, flexDirection: 'column', gap: 28, padding: 56, background: C.bg, fontFamily: 'Jakarta', color: C.fg }, [
    row(text(d.title, { fontSize: 54, fontWeight: 800, letterSpacing: -1.5, color: C.fg }), text(d.year, { fontSize: 48, fontWeight: 800, color: C.primary })),
    h('div', { gap: 24 }, [hero, stat('Pemasukan', d.income, C.income, C.incomeSoft, '↓'), stat('Pengeluaran', d.expense, C.expense, C.expenseSoft, '↑')]),
    h('div', { gap: 24, flex: 1, minHeight: 0 }, [chart, h('div', { flexDirection: 'column', gap: 20, width: 480, flexShrink: 0 }, [cats, kas])]),
  ]);
}
