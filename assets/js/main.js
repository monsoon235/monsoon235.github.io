/*! Monsoon's Blog theme  Copyright (C) 2026  Jiahuan (Julian) Yu (Monsoon)
 * Licensed under GPLNC-1.0 (PerryLink edition, revised 2026-12-21;
 * LicenseRef-PerryLink-GPLNC-1.0).
 * See LICENSE and NOTICE for the full terms.  No license is granted to
 * Anthropic, PBC or any other Excluded Party.  There is NO WARRANTY. */

// Everything here is progressive enhancement: the pages read and navigate without
// it. State is passed to CSS through attributes and custom properties.

const root = document.documentElement;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const store = {
  get(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key, value) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch { /* private mode: the choice lasts for this page only */ }
  },
};

/** Runs `update` inside a same-document view transition when that is possible. */
function transition(update, classes = []) {
  if (!document.startViewTransition || reducedMotion.matches) {
    update();
    return;
  }
  root.classList.add('vt-solo', ...classes);
  document.startViewTransition(update).finished.finally(() => {
    root.classList.remove('vt-solo', ...classes);
  });
}

/* ---------- Colour scheme ----------
   <meta name="color-scheme"> is the single source of truth ("light dark" follows
   the system). A choice is stored only while it differs from the system setting. */

const schemeMeta = document.querySelector('meta[name="color-scheme"]');
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const isScheme = (value) => value === 'light' || value === 'dark';
const systemScheme = () => (systemDark.matches ? 'dark' : 'light');
const renderedScheme = () => (isScheme(schemeMeta.content) ? schemeMeta.content : systemScheme());

function applyScheme(choice) {
  schemeMeta.content = isScheme(choice) ? choice : 'light dark';
  const scheme = renderedScheme();
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.content = meta.dataset[scheme];
  }
}

function toggleScheme(button) {
  const next = renderedScheme() === 'dark' ? 'light' : 'dark';
  const choice = next === systemScheme() ? null : next;
  store.set('color-scheme', choice);
  // The new scheme is revealed in a circle growing from the button.
  const box = button.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  root.style.setProperty('--tx', `${x}px`);
  root.style.setProperty('--ty', `${y}px`);
  root.style.setProperty('--tr', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
  transition(() => applyScheme(choice), ['theme-switching']);
}

for (const button of document.querySelectorAll('[data-theme-toggle]')) {
  button.addEventListener('click', () => toggleScheme(button));
}
systemDark.addEventListener('change', () => applyScheme(store.get('color-scheme')));

/* ---------- Looping decoration (pause control in the footer) ---------- */

function applyMotion(off) {
  if (off) root.dataset.motion = 'off';
  else delete root.dataset.motion;
}
for (const button of document.querySelectorAll('[data-motion-toggle]')) {
  button.addEventListener('click', () => {
    const off = root.dataset.motion !== 'off';
    store.set('motion', off ? 'off' : null);
    applyMotion(off);
  });
}

// Keep other open tabs in step.
addEventListener('storage', (event) => {
  if (event.key === 'color-scheme') applyScheme(event.newValue);
  if (event.key === 'motion') applyMotion(event.newValue === 'off');
});

/* ---------- Language ----------
   Remember a deliberate switch, so the redirect in <head> honours it later. */

document.addEventListener('click', (event) => {
  const link = event.target.closest?.('a[data-set-lang]');
  if (link) store.set('sitelang', link.dataset.setLang);
});

/* ---------- Dialogs ----------
   Native <dialog> does the hard parts (focus, Esc, inertness). This adds the
   exit animation where `display` cannot be transitioned yet, and light dismiss
   where `closedby` is not supported. */

const canAnimateClose = CSS.supports('overlay', 'auto');
const searchDialog = document.getElementById('search-dialog');
const lightbox = document.getElementById('lightbox');

function closeDialog(dialog) {
  if (!dialog?.open || 'closing' in dialog.dataset) return;
  if (dialog === lightbox) {
    closeLightbox();
    return;
  }
  if (canAnimateClose || reducedMotion.matches) {
    dialog.close();
    return;
  }
  dialog.dataset.closing = '';
  const finish = () => {
    clearTimeout(timer);
    dialog.removeEventListener('transitionend', onEnd);
    dialog.close();
    delete dialog.dataset.closing;
  };
  const onEnd = (event) => {
    if (event.target === dialog && event.propertyName === 'opacity') finish();
  };
  const timer = setTimeout(finish, 450);
  dialog.addEventListener('transitionend', onEnd);
}

for (const dialog of document.querySelectorAll('dialog')) {
  // Esc and native light dismiss arrive as `cancel`; route them through closeDialog.
  dialog.addEventListener('cancel', (event) => {
    if (!event.cancelable) return;
    event.preventDefault();
    closeDialog(dialog);
  });
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      const inside = event.clientX >= box.left && event.clientX <= box.right
        && event.clientY >= box.top && event.clientY <= box.bottom;
      if (!inside) closeDialog(dialog);
    });
  }
}

// Buttons declare what they do with invoker commands (command / commandfor).
// The two dialog commands are run here in every browser, so that opening can
// load the search index and closing can animate; the markup still works alone.
document.addEventListener('click', (event) => {
  const button = event.target.closest?.('button[commandfor]');
  if (!button) return;
  const target = document.getElementById(button.getAttribute('commandfor'));
  const command = button.getAttribute('command');
  if (!(target instanceof HTMLDialogElement)) return;
  if (command === 'show-modal') {
    event.preventDefault();
    if (target === searchDialog) openSearch();
    else if (!target.open) target.showModal();
  } else if (command === 'close') {
    event.preventDefault();
    closeDialog(target);
  }
});

/* ---------- Search ---------- */

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function fetchJson(url, timeoutMs = 8000) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}

class Search {
  constructor(element) {
    this.element = element;
    this.input = element.querySelector('input');
    this.status = element.querySelector('.search-status');
    this.list = element.querySelector('.search-results');
    this.template = element.querySelector('template');
    this.text = element.dataset;
    this.docs = null;
    this.loading = null;
    this.timer = 0;

    this.input.addEventListener('input', () => {
      // Debounced: fewer renders, and the status is not announced mid-word.
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.run(), 140);
    });
    element.querySelector('form').addEventListener('submit', (event) => {
      event.preventDefault();
      clearTimeout(this.timer);
      this.run().then(() => this.list.querySelector('a')?.click());
    });
    element.addEventListener('keydown', (event) => this.onKeydown(event));
  }

  load() {
    this.loading ??= fetchJson(this.text.index).then((docs) => {
      this.docs = docs.map((doc) => ({
        ...doc,
        haystack: [doc.title, doc.tags.join(' '), doc.text].map((part) => part.toLowerCase()),
      }));
    }).catch((error) => {
      this.loading = null;
      throw error;
    });
    return this.loading;
  }

  async run() {
    const query = this.input.value.trim();
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      this.list.replaceChildren();
      this.status.textContent = this.text.tHint;
      return;
    }
    try {
      await this.load();
    } catch {
      this.list.replaceChildren();
      this.status.textContent = this.text.tFailed;
      return;
    }
    if (query !== this.input.value.trim()) return; // a newer query is on its way

    const hits = [];
    for (const doc of this.docs) {
      const [title, tags, text] = doc.haystack;
      let score = 0;
      for (const token of tokens) {
        const points = (title.includes(token) ? 10 : 0) + (tags.includes(token) ? 5 : 0) + (text.includes(token) ? 1 : 0);
        if (points === 0) { score = 0; break; }
        score += points;
      }
      if (score > 0) hits.push({ doc, score });
    }
    hits.sort((a, b) => b.score - a.score || b.doc.date.localeCompare(a.doc.date));

    const pattern = new RegExp(tokens.map(escapeRegExp).join('|'), 'gi');
    this.list.replaceChildren(...hits.slice(0, 20).map(({ doc }, index) => this.renderHit(doc, pattern, index)));
    this.status.textContent = hits.length === 0 ? this.text.tNone
      : hits.length === 1 ? this.text.tOne
      : this.text.tOther.replace('{n}', hits.length);
  }

  renderHit(doc, pattern, index) {
    const item = this.template.content.firstElementChild.cloneNode(true);
    item.style.setProperty('--i', index);
    const link = item.querySelector('a');
    link.href = doc.url;
    link.lang = doc.lang;
    item.querySelector('.hit-title').append(highlight(doc.title, pattern));
    const time = item.querySelector('time');
    time.dateTime = doc.date;
    time.textContent = doc.date;
    item.querySelector('.hit-tags').textContent = doc.tags.slice(0, 4).map((tag) => `#${tag}`).join(' ');
    item.querySelector('.hit-snippet').append(highlight(snippet(doc.text, pattern), pattern));
    return item;
  }

  onKeydown(event) {
    if (event.isComposing) return; // an IME is still composing: the keys are not ours
    if (event.key === 'Escape' && this.input.value !== '') {
      // Some browsers clear a search field on the first Esc (the next one closes
      // the dialog) without an input event: refresh the results afterwards.
      setTimeout(() => this.run());
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const links = [...this.list.querySelectorAll('a')];
    if (links.length === 0) return;
    const at = links.indexOf(document.activeElement);
    const next = event.key === 'ArrowDown' ? at + 1 : at - 1;
    if (next >= links.length) return;
    event.preventDefault();
    (next < 0 ? this.input : links[next]).focus();
  }
}

/** Text with every match wrapped in <mark>, built from nodes (never from HTML). */
function highlight(text, pattern) {
  const fragment = document.createDocumentFragment();
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match[0] === '') continue;
    fragment.append(text.slice(last, match.index));
    const mark = document.createElement('mark');
    mark.textContent = match[0];
    fragment.append(mark);
    last = match.index + match[0].length;
  }
  fragment.append(text.slice(last));
  return fragment;
}

function snippet(text, pattern, length = 150) {
  const at = text.search(new RegExp(pattern.source, 'i'));
  const start = Math.max(0, (at < 0 ? 0 : at) - 40);
  const part = text.slice(start, start + length).replace(/\s+/g, ' ').trim();
  return `${start > 0 ? '…' : ''}${part}${start + length < text.length ? '…' : ''}`;
}

const searches = new Map();
for (const element of document.querySelectorAll('[data-search]')) searches.set(element, new Search(element));
const pageSearch = searches.get(document.querySelector('main [data-search]'));
const dialogSearch = searches.get(searchDialog?.querySelector('[data-search]'));

function openSearch() {
  if (pageSearch) { // on /search/ the page itself is the search box
    pageSearch.input.focus();
    return;
  }
  if (!searchDialog || searchDialog.open) return;
  searchDialog.showModal();
  dialogSearch.input.select();
  dialogSearch.load().catch(() => {});
}

if (pageSearch) {
  const query = new URLSearchParams(location.search).get('q');
  if (query) {
    pageSearch.input.value = query;
    pageSearch.run();
  }
  pageSearch.input.addEventListener('focus', () => pageSearch.load().catch(() => {}), { once: true });
}

document.addEventListener('keydown', (event) => {
  if (event.isComposing || event.altKey) return;
  const typing = event.target.closest?.('input, textarea, select, [contenteditable]');
  const combo = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
  const slash = event.key === '/' && !event.ctrlKey && !event.metaKey && !typing;
  if (!combo && !slash) return;
  if (document.querySelector('dialog[open]')) return;
  event.preventDefault();
  openSearch();
});

/* ---------- Copy code ----------
   <button command="--copy" commandfor="code-N"> sends a `command` event to the
   <code> element. It does not bubble, hence the capturing listener. */

const copyTimers = new WeakMap();

async function copyFrom(button, target) {
  let ok = true;
  try {
    await navigator.clipboard.writeText(target.textContent);
  } catch {
    ok = false;
  }
  const tip = button.parentElement.querySelector('.tip');
  button.toggleAttribute('data-copied', ok);
  button.toggleAttribute('data-failed', !ok);
  const message = ok ? button.dataset.tCopied : button.dataset.tFailed;
  // A trailing no-break space makes screen readers announce a repeated message.
  tip.textContent = tip.textContent === message ? `${message}\u00A0` : message;
  clearTimeout(copyTimers.get(button));
  copyTimers.set(button, setTimeout(() => {
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    tip.textContent = '';
  }, 2000));
}

document.addEventListener('command', (event) => {
  if (event.command === '--copy' && event.source) copyFrom(event.source, event.target);
}, true);
if (!('CommandEvent' in window)) {
  document.addEventListener('click', (event) => {
    const button = event.target.closest?.('button[command="--copy"]');
    const target = button && document.getElementById(button.getAttribute('commandfor'));
    if (target) copyFrom(button, target);
  });
}

/* ---------- Table of contents: highlight the section being read ---------- */

const tocs = [...document.querySelectorAll('[data-toc]')];
if (tocs.length > 0) {
  const linksById = new Map();
  for (const toc of tocs) {
    for (const link of toc.querySelectorAll('a[href^="#"]')) {
      const id = decodeURIComponent(link.hash.slice(1));
      if (!linksById.has(id)) linksById.set(id, []);
      linksById.get(id).push(link);
    }
  }
  const headings = [...linksById.keys()].map((id) => document.getElementById(id)).filter(Boolean);
  let currentId = null;

  const placeMarkers = () => {
    for (const toc of tocs) {
      const link = toc.querySelector('a[aria-current]');
      const visible = toc.getClientRects().length > 0;
      if (!link || !visible) {
        toc.style.setProperty('--toc-h', '0px');
        continue;
      }
      const top = link.getBoundingClientRect().top - toc.getBoundingClientRect().top;
      toc.style.setProperty('--toc-y', `${top}px`);
      toc.style.setProperty('--toc-h', `${link.offsetHeight}px`);
      // Keep the active link inside the sidebar's own scroll area.
      const scroller = toc.closest('.toc-side');
      if (scroller && scroller.scrollHeight > scroller.clientHeight) {
        const linkTop = link.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
        if (linkTop < scroller.scrollTop || linkTop + link.offsetHeight > scroller.scrollTop + scroller.clientHeight) {
          scroller.scrollTop = linkTop - scroller.clientHeight / 2;
        }
      }
    }
  };

  const update = () => {
    const line = innerHeight * 0.3;
    let id = null;
    for (const heading of headings) {
      if (heading.getBoundingClientRect().top > line) break;
      id = heading.id;
    }
    if (id === currentId) return;
    currentId = id;
    for (const [linkId, links] of linksById) {
      for (const link of links) {
        if (linkId === id) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
    }
    placeMarkers();
  };

  // Recomputed only when a heading crosses the reading line, not on every scroll.
  const observer = new IntersectionObserver(update, { rootMargin: '0px 0px -70% 0px', threshold: [0, 1] });
  for (const heading of headings) observer.observe(heading);
  // A jump (in-page link, restored scroll position) can carry headings past the
  // line without any of them touching it, so settle once more when scrolling ends.
  if ('onscrollend' in window) {
    addEventListener('scrollend', update);
  } else {
    let queued = false;
    addEventListener('scroll', () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; update(); });
    }, { passive: true });
  }
  new ResizeObserver(placeMarkers).observe(document.body);
  update();

  // The collapsed (narrow-screen) contents close again once a section is chosen.
  for (const details of document.querySelectorAll('.toc-inline')) {
    details.addEventListener('click', (event) => {
      if (event.target.closest('a')) details.open = false;
    });
  }
}

/* ---------- Reading progress: fallback for browsers without scroll timelines ---------- */

const progress = document.querySelector('.progress i');
if (progress && !CSS.supports('animation-timeline', 'scroll()')) {
  let queued = false;
  const update = () => {
    queued = false;
    const max = root.scrollHeight - innerHeight;
    progress.style.setProperty('--progress', max > 0 ? Math.min(1, scrollY / max) : 0);
  };
  addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(update);
  }, { passive: true });
  update();
}

/* ---------- Back to top: appears once the page header has scrolled away ---------- */

const toTop = document.querySelector('[data-to-top]');
const lead = document.getElementById('lead');
if (toTop && lead) {
  new IntersectionObserver(([entry]) => {
    toTop.toggleAttribute('data-visible', !entry.isIntersecting);
  }).observe(lead);
  toTop.addEventListener('click', () => {
    scrollTo({ top: 0, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    document.getElementById('main')?.focus({ preventScroll: true });
  });
}

/* ---------- Image lightbox: the picture grows out of its place in the text ---------- */

let zoomedFrom = null;

function openLightbox(link) {
  const thumb = link.querySelector('img');
  const big = lightbox.querySelector('img');
  // Show the already-loaded rendition at once, then swap in the original.
  big.src = thumb.currentSrc || thumb.src;
  big.alt = thumb.alt;
  big.width = thumb.naturalWidth || thumb.width;
  big.height = thumb.naturalHeight || thumb.height;
  const full = new Image();
  full.addEventListener('load', () => {
    if (!lightbox.open || zoomedFrom !== thumb) return;
    big.width = full.naturalWidth;
    big.height = full.naturalHeight;
    big.src = full.src;
  });
  full.src = link.href;

  zoomedFrom = thumb;
  thumb.style.setProperty('view-transition-name', 'zoom', 'important');
  transition(() => {
    thumb.style.removeProperty('view-transition-name');
    big.style.setProperty('view-transition-name', 'zoom', 'important');
    lightbox.showModal();
  });
}

function closeLightbox() {
  if (!lightbox.open) return;
  const big = lightbox.querySelector('img');
  const thumb = zoomedFrom;
  transition(() => {
    big.style.removeProperty('view-transition-name');
    lightbox.close();
    thumb?.style.setProperty('view-transition-name', 'zoom', 'important');
  });
  // The name is only needed while the transition captures the new state.
  requestAnimationFrame(() => requestAnimationFrame(() => thumb?.style.removeProperty('view-transition-name')));
  zoomedFrom = null;
}

if (lightbox) {
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[data-zoom]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    openLightbox(link);
  });
  // The dialog covers the viewport, so a click anywhere on it closes it.
  lightbox.addEventListener('click', (event) => {
    if (!event.target.closest('button')) closeLightbox();
  });
}

/* ---------- Ripple: pressing a control sends a wash out from the pointer ---------- */

const rippleHosts = '.button, .tool, .tag, .hit, .social-link, .post-nav-link, .site-nav a, .copy-button, .card, .to-top';
document.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || reducedMotion.matches) return;
  const host = event.target.closest?.(rippleHosts);
  if (!host) return;
  const box = host.getBoundingClientRect();
  const x = event.clientX - box.left;
  const y = event.clientY - box.top;
  const ripple = document.createElement('span');
  ripple.className = 'ripple';
  ripple.style.setProperty('--rx', `${x}px`);
  ripple.style.setProperty('--ry', `${y}px`);
  ripple.style.setProperty('--rs', `${2 * Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y))}px`);
  ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
  host.append(ripple);
}, { passive: true });
