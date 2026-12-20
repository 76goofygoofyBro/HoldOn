// Small helpers used by every screen.
import { t, locale } from './i18n.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Makes text safe to put in HTML (people's own habit and exercise names). */
export function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
}

export const DAY = 24 * 60 * 60 * 1000;

/** 2 d 4 h 12 min 5 s */
export function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (d > 0) return t('{d} d {h} h {m} min', { d, h, m });
  if (h > 0) return t('{h} h {m} min {s} s', { h, m, s });
  if (m > 0) return t('{m} min {s} s', { m, s });
  return t('{s} s', { s });
}

export function formatDate(time) {
  return new Date(time).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Round progress ring. pct = 0..1 */
export function ring(pct, { size = 72, stroke = 8, color = 'var(--green)', big = '', small = '', cls = '' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.min(1, Math.max(0, pct || 0));
  return `
    <div class="ring ${cls}" style="width:${size}px;height:${size}px" role="img" aria-label="${Math.round(p * 100)}%">
      <svg width="${size}" height="${size}">
        <circle class="ring-bg" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"/>
        <circle class="ring-fg" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}"
          stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}"/>
      </svg>
      <div class="ring-label"><b>${big}</b><small>${small}</small></div>
    </div>`;
}

export function toast(message, ms = 3200) {
  const box = document.getElementById('toasts');
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = message;
  box.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

/**
 * Pop-up box. buttons: [{ label, value, cls }]. Returns the value of the button pressed
 * (or null when closed). The body may hold inputs; their values come back in `inputs`.
 */
export function modal({ title = '', body = '', buttons = [{ label: t('OK'), value: true, cls: 'green' }] }) {
  const dlg = document.getElementById('modal');
  if (dlg.open) dlg.close();
  dlg.innerHTML = `
    <form method="dialog">
      ${title ? `<h3>${title}</h3>` : ''}
      <div class="body">${body}</div>
      <div class="buttons">
        ${buttons.map((b, i) => `<button class="btn ${b.cls || 'ghost'}" value="${i}">${b.label}</button>`).reverse().join('')}
      </div>
    </form>`;
  return new Promise((resolve) => {
    let pressed = null;
    dlg.querySelectorAll('button').forEach((btn) => {
      if (btn.type === 'button') return; // buttons that only change something inside the box
      btn.addEventListener('click', () => {
        // buttons inside the body can carry data-pick="..." (used by the menu)
        pressed = btn.dataset.pick ? { value: btn.dataset.pick } : buttons[Number(btn.value)];
      });
    });
    dlg.addEventListener('close', function onClose() {
      dlg.removeEventListener('close', onClose);
      const inputs = {};
      dlg.querySelectorAll('input[name]').forEach((i) => { inputs[i.name] = i.value; });
      resolve(pressed ? { value: pressed.value, inputs } : null);
    });
    dlg.showModal();
    const first = dlg.querySelector('input');
    if (first) first.focus();
  });
}

export async function confirmBox(title, text, yesLabel = t('Yes'), yesCls = 'red') {
  const r = await modal({
    title,
    body: `<p>${text}</p>`,
    buttons: [{ label: t('Cancel'), value: false }, { label: yesLabel, value: true, cls: yesCls }],
  });
  return !!(r && r.value);
}
