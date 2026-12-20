// Weight graph (optional, off until you turn it on in Settings).
// Only you see it. No goals, no calories, no warnings: it just shows the line.
// Weights are saved in kg; lb is only for showing and typing.
import { update, uid } from './store.js';
import { esc, toast, formatDate } from './ui.js';
import { kgToLb, lbToKg, LIMITS } from './profile.js';
import { dayKey } from './streak.js';
import { t, locale } from './i18n.js';

const MAX_ENTRIES = 1000;
const W = 340;   // the drawing's own size (it scales to the card)
const H = 170;
const PAD = { l: 38, r: 16, t: 22, b: 26 };
const LINE = 'var(--purple)';

const round1 = (n) => Math.round(n * 10) / 10;
const shown = (kg, units) => round1(units === 'imperial' ? kgToLb(kg) : kg);
// for reading: 70.9 in English, 70,9 in Danish (the input box always uses the number itself)
const nice = (v) => v.toLocaleString(locale(), { maximumFractionDigits: 1 });
const unitName = (units) => (units === 'imperial' ? 'lb' : 'kg');
const shortDate = (time) => new Date(time).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });

function niceStep(range) {
  const raw = range / 3;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

/** The line drawing. points: [{ at, v }] sorted by time, v in the shown units. */
export function chartSvg(points, units) {
  if (!points.length) return '';
  const vals = points.map((p) => p.v);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (hi - lo < 2) { const mid = (hi + lo) / 2; lo = mid - 1; hi = mid + 1; }
  const step = niceStep(hi - lo);
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  const t0 = points[0].at;
  const t1 = points[points.length - 1].at;
  const x = (time) => (t1 === t0 ? (PAD.l + W - PAD.r) / 2 : PAD.l + ((time - t0) / (t1 - t0)) * (W - PAD.l - PAD.r));
  const y = (v) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);

  const grid = [];
  for (let v = lo; v <= hi + step / 2; v += step) {
    const yy = y(v).toFixed(1);
    grid.push(`<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${yy}" y2="${yy}" class="wg-grid"/>`
      + `<text x="${PAD.l - 6}" y="${yy}" class="wg-axis" text-anchor="end" dominant-baseline="middle">${round1(v)}</text>`);
  }
  const xy = points.map((p) => [x(p.at), y(p.v)]);
  const path = xy.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join(' ');
  const last = xy[xy.length - 1];
  const lastLabelY = last[1] - 10 < PAD.t - 6 ? last[1] + 18 : last[1] - 10;
  return `
    <svg class="wg-svg" viewBox="0 0 ${W} ${H}" role="img"
      aria-label="${esc(t('Weight from {a} to {b}, latest {w}', { a: shortDate(t0), b: shortDate(t1), w: `${nice(points[points.length - 1].v)} ${unitName(units)}` }))}">
      ${grid.join('')}
      <line class="wg-cross" x1="0" x2="0" y1="${PAD.t - 6}" y2="${H - PAD.b}" visibility="hidden"/>
      ${points.length > 1 ? `<path d="${path}" fill="none" stroke="${LINE}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` : ''}
      ${xy.map(([a, b], i) => `<circle class="wg-dot" data-i="${i}" cx="${a.toFixed(1)}" cy="${b.toFixed(1)}" r="4" fill="${LINE}"/>`).join('')}
      <text x="${Math.min(last[0], W - PAD.r).toFixed(1)}" y="${lastLabelY.toFixed(1)}" class="wg-last" text-anchor="${points.length > 1 ? 'end' : 'middle'}">${nice(points[points.length - 1].v)} ${unitName(units)}</text>
      <text x="${PAD.l}" y="${H - 6}" class="wg-axis">${esc(shortDate(t0))}</text>
      ${t1 !== t0 ? `<text x="${W - PAD.r}" y="${H - 6}" class="wg-axis" text-anchor="end">${esc(shortDate(t1))}</text>` : ''}
    </svg>`;
}

/** The card for Home. Shown only when the weight graph is on. */
export function weightCard(s) {
  const units = s.profile.units;
  const list = [...(s.weights || [])].sort((a, b) => a.at - b.at);
  const points = list.map((e) => ({ at: e.at, v: shown(e.kg, units) }));
  const recent = [...list].reverse().slice(0, 5);
  const todays = list.find((e) => dayKey(e.at) === dayKey(Date.now()));
  const prefill = todays ? shown(todays.kg, units) : (list.length ? '' : (s.profile.weightKg != null ? shown(s.profile.weightKg, units) : ''));
  return `
    <div class="card purple" data-weight-card>
      <div class="section-head"><h3>${t('📈 Weight')}</h3><span class="muted small-text">${t('only you see this')}</span></div>
      ${points.length ? `
        <div class="wg-wrap">
          ${chartSvg(points, units)}
          <div class="wg-tip" hidden></div>
        </div>
        ${points.length === 1 ? `<p class="muted small-text">${t('Add your weight on another day to see a line.')}</p>` : ''}`
      : `<p class="muted">${t('Write your weight now and then, and you will see a simple line here.')}</p>`}
      <form class="row" data-form="weight">
        <span class="unit-input"><input type="number" name="w" min="0" step="0.1" inputmode="decimal" required
          value="${prefill}" placeholder="${esc(t("Today's weight"))}" aria-label="${esc(t("Today's weight in {unit}", { unit: unitName(units) }))}"><span>${unitName(units)}</span></span>
        <button class="btn purple">${todays ? t('Update') : t('Save')}</button>
      </form>
      ${recent.length ? `
        <ul class="log" aria-label="${esc(t('Your saved weights'))}">
          ${recent.map((e) => `<li><span>${formatDate(e.at)}</span><span><b>${nice(shown(e.kg, units))}</b> ${unitName(units)}
            <button class="icon-btn" data-wdel="${e.id}" aria-label="${esc(t('Delete this weight'))}">✕</button></span></li>`).join('')}
        </ul>` : ''}
      <p class="muted small-text">${t("Your weight goes up and down a little every day. That's normal. There are no goals here, just the line.")}</p>
    </div>`;
}

/** Hook up the card's buttons and the tap / hover on the line. */
export function wireWeightCard(root, s) {
  const card = root.querySelector('[data-weight-card]');
  if (!card) return;
  const units = s.profile.units;
  const list = [...(s.weights || [])].sort((a, b) => a.at - b.at);

  card.querySelector('[data-form="weight"]').addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = Number(String(e.target.elements.w.value).replace(',', '.'));
    if (!Number.isFinite(raw) || raw <= 0) { toast(t('Type your weight as a number.')); return; }
    const kg = round1(units === 'imperial' ? lbToKg(raw) : raw);
    if (kg < LIMITS.kgMin || kg > LIMITS.kgMax) {
      toast(units === 'imperial' ? t('The weight must be from 55 to 660 lb.') : t('The weight must be from 25 to 300 kg.'));
      return;
    }
    const today = dayKey(Date.now());
    let replaced = false;
    update((st) => {
      if (!Array.isArray(st.weights)) st.weights = [];
      const old = st.weights.find((x) => dayKey(x.at) === today);
      if (old) { old.kg = kg; old.at = Date.now(); replaced = true; }
      else st.weights.push({ id: uid(), at: Date.now(), kg });
      if (st.weights.length > MAX_ENTRIES) st.weights = st.weights.sort((a, b) => a.at - b.at).slice(-MAX_ENTRIES);
      st.profile.weightKg = kg; // Settings shows your newest weight too
    });
    toast(replaced ? t("Updated today's weight.") : t('Saved.'));
  });

  card.querySelectorAll('[data-wdel]').forEach((b) => b.addEventListener('click', () => {
    update((st) => { st.weights = (st.weights || []).filter((x) => x.id !== b.dataset.wdel); });
  }));

  // tap or hover: a thin line and the date + weight of the nearest day
  const svg = card.querySelector('.wg-svg');
  const tip = card.querySelector('.wg-tip');
  if (!svg || !tip || !list.length) return;
  const cross = svg.querySelector('.wg-cross');
  const dots = [...svg.querySelectorAll('.wg-dot')];
  const show = (ev) => {
    const r = svg.getBoundingClientRect();
    const vx = ((ev.clientX - r.left) / r.width) * W;
    let best = 0;
    dots.forEach((d, i) => { if (Math.abs(d.cx.baseVal.value - vx) < Math.abs(dots[best].cx.baseVal.value - vx)) best = i; });
    const d = dots[best];
    const px = d.cx.baseVal.value;
    cross.setAttribute('x1', px); cross.setAttribute('x2', px);
    cross.setAttribute('visibility', 'visible');
    dots.forEach((x, i) => x.setAttribute('r', i === best ? 6 : 4));
    const e = list[best];
    tip.textContent = `${formatDate(e.at)}: ${nice(shown(e.kg, units))} ${unitName(units)}`;
    tip.hidden = false;
    const left = Math.min(Math.max((px / W) * 100, 18), 82);
    tip.style.left = `${left}%`;
  };
  const hide = () => {
    cross.setAttribute('visibility', 'hidden');
    dots.forEach((x) => x.setAttribute('r', 4));
    tip.hidden = true;
  };
  svg.addEventListener('pointermove', show);
  svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') hide(); });
}
