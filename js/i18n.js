// Languages: English and Danish (Dansk).
// t('English text') gives the text in the chosen language. The English text is the key, so a text
// that has no Danish version yet just stays English (and is listed in `missing`, for testing).
// The language is saved on this device. Changing it reloads the app.
import { DA, DATA_DA } from './i18n-da.js';

const KEY = 'holdon.lang';
export const LANGS = { en: 'English', da: 'Dansk' };

export function lang() {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'en' || v === 'da') return v;
  } catch { /* ignore */ }
  const nav = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
  return /^da\b/i.test(nav) ? 'da' : 'en';
}

export function setLang(l) {
  try { localStorage.setItem(KEY, l === 'da' ? 'da' : 'en'); } catch { /* ignore */ }
}

/** The language's date format, for toLocaleDateString. */
export const locale = () => (lang() === 'da' ? 'da-DK' : 'en-GB');

export const missing = new Set();

function fill(s, vars) {
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
}

/** Translate a text. vars fill in {name} spots: t('Hi, {name}', { name }) */
export function t(en, vars) {
  if (lang() === 'da') {
    const da = DA[en];
    if (da != null) return fill(da, vars);
    missing.add(en);
  }
  return fill(en, vars);
}

/** One or many: tn(3, '{n} day', '{n} days') → "3 days" / "3 dage" */
export function tn(n, one, many, vars = {}) {
  return t(n === 1 ? one : many, { n, ...vars });
}

/**
 * Names that are saved in your data (the ready-made exercises, habits and wheel options are saved in
 * English) are shown in your language. Names you typed yourself are shown just as you typed them.
 */
export function tData(name) {
  if (lang() === 'da' && DATA_DA[name] != null) return DATA_DA[name];
  return name;
}

/** All the ways a saved name can be written (for "you already have that one"). */
export function sameName(a, b) {
  const canon = (s) => {
    const low = String(s).trim().toLowerCase();
    const key = Object.keys(DATA_DA).find((k) => DATA_DA[k].toLowerCase() === low);
    return (key || low).toLowerCase();
  };
  return canon(a) === canon(b);
}

/** Translate the fixed texts in the page: data-i18n (text), data-i18n-html, data-i18n-aria, data-i18n-placeholder. */
export function translatePage(root = document) {
  document.documentElement.lang = lang();
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    if (!el.dataset.en) el.dataset.en = el.textContent.trim();
    el.textContent = t(el.dataset.en);
  });
  root.querySelectorAll('[data-i18n-html]').forEach((el) => {
    if (!el.dataset.en) el.dataset.en = el.innerHTML.trim();
    el.innerHTML = t(el.dataset.en);
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.dataset.i18nAria));
  });
}
