// NBook — allowlist HTML sanitizer for every piece of rich text that is rendered as HTML:
// chapter content (Firestore, backups, snapshots), AI output, exports, Gutenberg texts.
// Classic script, exposed as window.NBookSanitize = { html, text }.
//
// Parsing happens in an inert document (DOMParser), so <img onerror>, <svg onload> etc. never
// run during sanitizing — unlike assigning innerHTML to a detached element of the live page,
// where image error handlers DO fire. Anything not explicitly allowed below is removed.
(function () {
  // Elements kept (with their allowed attributes).
  const ALLOWED = new Set([
    'P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'INS', 'SUB', 'SUP', 'SMALL',
    'SPAN', 'DIV', 'FONT', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'CODE',
    'UL', 'OL', 'LI', 'A', 'IMG', 'FIGURE', 'FIGCAPTION', 'HR', 'MARK',
  ]);
  // Elements removed together with everything inside them.
  const DROP = new Set([
    'SCRIPT', 'STYLE', 'IFRAME', 'FRAME', 'FRAMESET', 'OBJECT', 'EMBED', 'APPLET', 'NOSCRIPT',
    'TEMPLATE', 'SVG', 'MATH', 'LINK', 'META', 'BASE', 'FORM', 'INPUT', 'TEXTAREA', 'SELECT',
    'OPTION', 'BUTTON', 'TITLE', 'HEAD', 'AUDIO', 'VIDEO', 'SOURCE', 'TRACK', 'CANVAS', 'PORTAL',
  ]);
  // Any other element is unwrapped: its children are kept, the tag itself is dropped.

  const CSS_PROPS = new Set([
    'color', 'background-color', 'font-size', 'font-family', 'font-weight', 'font-style',
    'text-decoration', 'text-decoration-line', 'text-align', 'line-height', 'text-indent',
    'margin-left', 'margin-right', 'margin-top', 'margin-bottom', 'padding-left',
    'width', 'max-width', 'height', 'float', 'vertical-align',
  ]);
  const BAD_CSS_VALUE = /url\s*\(|expression\s*\(|javascript:|@import|\\|<|>|behavior\s*:|-moz-binding/i;

  function cleanStyle(value) {
    const out = [];
    String(value).split(';').forEach((decl) => {
      const i = decl.indexOf(':');
      if (i < 1) return;
      const prop = decl.slice(0, i).trim().toLowerCase();
      const val = decl.slice(i + 1).trim();
      if (!CSS_PROPS.has(prop) || !val || val.length > 200 || BAD_CSS_VALUE.test(val)) return;
      out.push(prop + ': ' + val);
    });
    return out.join('; ');
  }

  function safeUrl(value, kind) {
    const v = String(value || '').trim();
    if (!v) return null;
    if (kind === 'img') {
      if (/^https:\/\//i.test(v)) return v;
      if (/^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(v)) return v;
      return null;
    }
    if (/^(https?:\/\/|mailto:)/i.test(v) || v.startsWith('#')) return v;
    return null;
  }

  function cleanAttributes(el) {
    const tag = el.tagName;
    Array.from(el.attributes).forEach((attr) => {
      const name = attr.name.toLowerCase();
      const value = attr.value;
      let keep = null;
      if (name === 'class') {
        const cls = value.split(/\s+/).filter((c) => /^[A-Za-z][\w-]{0,40}$/.test(c));
        keep = cls.length ? cls.join(' ') : null;
      } else if (name === 'style') {
        keep = cleanStyle(value) || null;
      } else if (name === 'title' || name === 'lang' || (name === 'dir' && /^(ltr|rtl|auto)$/i.test(value))) {
        keep = value.slice(0, 300);
      } else if (name === 'align' && /^(left|right|center|justify)$/i.test(value)) {
        keep = value;
      } else if (tag === 'A' && name === 'href') {
        keep = safeUrl(value, 'link');
      } else if (tag === 'IMG' && name === 'src') {
        keep = safeUrl(value, 'img');
      } else if (tag === 'IMG' && (name === 'alt' || ((name === 'width' || name === 'height') && /^\d{1,4}(px|%)?$/.test(value)))) {
        keep = value.slice(0, 300);
      } else if (tag === 'FONT' && (name === 'face' || name === 'color' || name === 'size')) {
        keep = /^[\w\s,'"#().-]{1,80}$/.test(value) ? value : null;
      } else if ((tag === 'FIGURE' || tag === 'FIGCAPTION') && name === 'contenteditable' && /^(true|false)$/.test(value)) {
        keep = value;
      } else if (tag === 'FIGURE' && name === 'data-storage-path' && /^users\/[\w./-]{1,300}$/.test(value)) {
        keep = value;
      } else if (tag === 'FIGURE' && name === 'data-img-id' && /^[\w-]{1,64}$/.test(value)) {
        keep = value;
      } else if ((tag === 'OL' || tag === 'LI') && (name === 'start' || name === 'value') && /^\d{1,5}$/.test(value)) {
        keep = value;
      }
      if (keep === null) el.removeAttribute(attr.name);
      else if (keep !== value) el.setAttribute(attr.name, keep);
    });
    if (tag === 'A' && el.hasAttribute('href') && !el.getAttribute('href').startsWith('#')) {
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener noreferrer');
    }
    if (tag === 'IMG' && !el.hasAttribute('src')) el.remove();
  }

  function walk(node) {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === 3) return; // text
      if (child.nodeType !== 1) { child.remove(); return; } // comments, PIs, etc.
      const tag = child.tagName.toUpperCase();
      if (DROP.has(tag)) { child.remove(); return; }
      walk(child);
      if (!ALLOWED.has(tag)) {
        while (child.firstChild) node.insertBefore(child.firstChild, child);
        child.remove();
        return;
      }
      cleanAttributes(child);
    });
  }

  function html(input) {
    if (input === null || input === undefined) return '';
    const doc = new DOMParser().parseFromString('<!DOCTYPE html><body>' + String(input), 'text/html');
    walk(doc.body);
    return doc.body.innerHTML;
  }

  function text(input) {
    return String(input === null || input === undefined ? '' : input)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  window.NBookSanitize = { html, text };
})();
