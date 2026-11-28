// Vercel Edge Function: POST JSON laporan (dari bot) → gambar PNG 1600x1200.
// Header wajib: x-report-secret = Environment Variable REPORT_SECRET di Vercel.
import { ImageResponse } from '@vercel/og';
import { reportElement } from './_report-element.js';
import { yearElement } from './_report-year.js';

export const config = { runtime: 'edge' };

const FONT_BASE = 'https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.0.20/files/plus-jakarta-sans-latin-';
let fontsPromise = null;
function loadFonts() {
  if (!fontsPromise) {
    fontsPromise = Promise.all([400, 600, 700, 800].map((w) =>
      fetch(`${FONT_BASE}${w}-normal.woff`).then((r) => {
        if (!r.ok) throw new Error('font ' + w);
        return r.arrayBuffer();
      }).then((data) => ({ name: 'Jakarta', data, weight: w, style: 'normal' }))));
    fontsPromise.catch(() => { fontsPromise = null; });
  }
  return fontsPromise;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export default async function handler(req) {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const secret = process.env.REPORT_SECRET;
  if (!secret || req.headers.get('x-report-secret') !== secret) return new Response('unauthorized', { status: 401 });
  let data;
  try {
    data = await req.json();
  } catch (e) {
    return new Response('bad json', { status: 400 });
  }
  if (data.target && data.target.eta) {
    const [y, m] = String(data.target.eta).split('-');
    data.target.etaLabel = `${MONTHS[Number(m) - 1]} ${y}`;
  }
  const fonts = await loadFonts();
  const element = data.kind === 'year' ? yearElement(data) : reportElement(data);
  return new ImageResponse(element, { width: 1600, height: 1200, fonts, emoji: 'twemoji' });
}
