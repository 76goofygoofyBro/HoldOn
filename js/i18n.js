// Languages: English, Danish (Dansk) and German (Deutsch).
// t('English text') gives the text in the chosen language. The English text is the key, so a text
// that has no translation yet just stays English (and is listed in `missing`, for testing).
// The language is saved on this device. Changing it reloads the app.
import { DA, DATA_DA } from './i18n-da.js';
import { DE, DATA_DE } from './i18n-de.js';

const KEY = 'holdon.lang';
export const LANGS = { en: 'English', da: 'Dansk', de: 'Deutsch' };
const TEXTS = { da: DA, de: DE };
const DATA = { da: DATA_DA, de: DATA_DE };
const LOCALES = { en: 'en-GB', da: 'da-DK', de: 'de-DE' };

export function lang() {
  try {
    const v = localStorage.getItem(KEY);
    if (v in LANGS) return v;
  } catch { /* ignore */ }
  const nav = ((navigator.languages && navigator.languages[0]) || navigator.language || 'en').toLowerCase();
  const two = nav.slice(0, 2);
  return two in LANGS ? two : 'en';
}

export function setLang(l) {
  try { localStorage.setItem(KEY, l in LANGS ? l : 'en'); } catch { /* ignore */ }
}

/** The language's date format, for toLocaleDateString. */
export const locale = () => LOCALES[lang()];

export const missing = new Set();

function fill(s, vars) {
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
}

/** Translate a text. vars fill in {name} spots: t('Hi, {name}', { name }) */
export function t(en, vars) {
  const texts = TEXTS[lang()];
  if (texts) {
    const tr = texts[en];
    if (tr != null) return fill(tr, vars);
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
  const data = DATA[lang()];
  if (data && data[name] != null) return data[name];
  return name;
}

/** A name inside a sentence ("without social media"). German keeps the capital letter of nouns. */
export function inSentence(name) {
  return lang() === 'de' ? String(name) : String(name).toLowerCase();
}

/** All the ways a saved name can be written, in every language (for "you already have that one"). */
export function sameName(a, b) {
  const canon = (s) => {
    const low = String(s).trim().toLowerCase();
    for (const data of Object.values(DATA)) {
      const key = Object.keys(data).find((k) => data[k].toLowerCase() === low);
      if (key) return key.toLowerCase();
    }
    return low;
  };
  return canon(a) === canon(b);
}

/** Translate the fixed texts in the page: data-i18n (text), data-i18n-html, data-i18n-aria. */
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
