import React from 'react';

/**
 * Convierte direcciones web escritas como texto (https://…, http://…, www.…) en enlaces que se
 * abren en otra pestaña. Sirve para texto plano (comentarios, descripciones) y para HTML
 * (descripción de tareas, chat).
 */
const URL_SRC = /\b(?:https?:\/\/|www\.)[^\s<>"']+/.source;
/** Siempre una expresión nueva: una /g compartida recuerda la posición entre usos. */
const urlRe = () => new RegExp(URL_SRC, 'gi');
const hasUrl = (s: string) => new RegExp(URL_SRC, 'i').test(s);
const TRAILING = /[.,;:!?¡¿)\]}'"»]+$/;

export const LINK_CLASS = 'text-primary dark:text-teal-300 underline break-all hover:opacity-80';

/** Separa la puntuación final ("…ppazi.com." → "ppazi.com" + "."). */
function splitUrl(raw: string): { url: string; rest: string } {
  let url = raw;
  let rest = '';
  // Conserva un paréntesis de cierre si la URL abre uno (p. ej. wikipedia.org/wiki/X_(Y)).
  const m = url.match(TRAILING);
  if (m) {
    let tail = m[0];
    if (tail.startsWith(')') && (url.match(/\(/g) || []).length > (url.slice(0, -tail.length).match(/\)/g) || []).length) {
      tail = tail.slice(1);
    }
    if (tail) { url = url.slice(0, -tail.length); rest = tail; }
  }
  return { url, rest };
}

export const hrefOf = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

/** Direcciones encontradas en un texto (sin repetir). */
export function extractUrls(text: string): string[] {
  const out: string[] = [];
  for (const m of (text || '').matchAll(urlRe())) {
    const { url } = splitUrl(m[0]);
    if (url.length > 4 && !out.includes(url)) out.push(url);
  }
  return out;
}

/** Texto plano → nodos de React con los enlaces clicables. */
export function linkifyText(text: string, className = LINK_CLASS): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  if (!text) return nodes;
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(urlRe())) {
    const start = m.index ?? 0;
    const { url, rest } = splitUrl(m[0]);
    if (start > last) nodes.push(text.slice(last, start));
    nodes.push(
      <a key={`l${k++}`} href={hrefOf(url)} target="_blank" rel="noopener noreferrer" className={className} onClick={e => e.stopPropagation()}>{url}</a>,
    );
    if (rest) nodes.push(rest);
    last = start + m[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/**
 * Enlaza las direcciones dentro de un elemento del DOM (sin tocar los enlaces que ya existen) y
 * hace que todos los enlaces abran en otra pestaña. Devuelve true si cambió algo.
 */
export function linkifyElement(root: HTMLElement, className = LINK_CLASS): boolean {
  let changed = false;
  root.querySelectorAll('a[href]').forEach(a => {
    const href = a.getAttribute('href') || '';
    if (!/^https?:\/\//i.test(href)) return;
    if (a.getAttribute('target') !== '_blank') { a.setAttribute('target', '_blank'); changed = true; }
    if (a.getAttribute('rel') !== 'noopener noreferrer') { a.setAttribute('rel', 'noopener noreferrer'); changed = true; }
  });
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const p = (n as Text).parentElement;
      if (!p || p.closest('a, code, pre')) return NodeFilter.FILTER_REJECT;
      return hasUrl(n.nodeValue || '') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  const targets: Text[] = [];
  while (walker.nextNode()) targets.push(walker.currentNode as Text);
  for (const node of targets) {
    const text = node.nodeValue || '';
    const frag = doc.createDocumentFragment();
    let last = 0;
    for (const m of text.matchAll(urlRe())) {
      const start = m.index ?? 0;
      const { url, rest } = splitUrl(m[0]);
      if (start > last) frag.appendChild(doc.createTextNode(text.slice(last, start)));
      const a = doc.createElement('a');
      a.href = hrefOf(url);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.className = className;
      a.textContent = url;
      frag.appendChild(a);
      if (rest) frag.appendChild(doc.createTextNode(rest));
      last = start + m[0].length;
    }
    if (last < text.length) frag.appendChild(doc.createTextNode(text.slice(last)));
    node.parentNode?.replaceChild(frag, node);
    changed = true;
  }
  return changed;
}

/** HTML → mismo HTML con las direcciones enlazadas. */
export function linkifyHtml(html: string, className = LINK_CLASS): string {
  if (!html || typeof DOMParser === 'undefined') return html;
  if (!hasUrl(html) && !/<a\s/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement | null;
  if (!root) return html;
  linkifyElement(root, className);
  return root.innerHTML;
}
