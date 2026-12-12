// NBook book I/O — DOCX and EPUB export/import plus basic writing checks, with no dependencies.
// ZIP writing uses stored (uncompressed) entries; reading inflates with the browser's built-in
// DecompressionStream('deflate-raw'). Everything works on the sanitized chapter HTML the editor
// already stores, so imported documents pass through NBookSanitize before they reach a chapter.
(function () {
  'use strict';
  const te = new TextEncoder();
  const td = new TextDecoder('utf-8');

  // ── ZIP ──
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  function zip(files, type) {
    const parts = []; const central = []; let offset = 0;
    const d = new Date(); const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of files) {
      const name = te.encode(f.name);
      const data = typeof f.data === 'string' ? te.encode(f.data) : f.data;
      const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(lh.buffer, name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(ch.buffer, name);
      offset += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((s, p) => s + (p.byteLength !== undefined ? p.byteLength : p.length), 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.buffer], { type: type || 'application/zip' });
  }

  async function inflateRaw(u8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('unsupported');
    const ds = new DecompressionStream('deflate-raw');
    const out = new Response(new Blob([u8]).stream().pipeThrough(ds));
    return new Uint8Array(await out.arrayBuffer());
  }

  const MAX_UNZIP = 80 * 1024 * 1024;
  async function unzip(buf) {
    const u8 = new Uint8Array(buf); const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('not-zip');
    const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
    const files = new Map(); let total = 0;
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('bad-zip');
      const method = dv.getUint16(p + 10, true); const comp = dv.getUint32(p + 20, true); const size = dv.getUint32(p + 24, true);
      const nl = dv.getUint16(p + 28, true); const el = dv.getUint16(p + 30, true); const cl = dv.getUint16(p + 32, true);
      const lo = dv.getUint32(p + 42, true);
      const name = td.decode(u8.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + el + cl;
      if (name.endsWith('/')) continue;
      total += size; if (total > MAX_UNZIP) throw new Error('too-big');
      const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
      const raw = u8.subarray(start, start + comp);
      if (method === 0) files.set(name, raw);
      else if (method === 8) files.set(name, await inflateRaw(raw));
    }
    return files;
  }

  // ── helpers ──
  const xmlEsc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const MM_TWIP = 56.6929; const MM_EMU = 36000;
  function b64ToU8(b64) { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function u8ToB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function mimeOf(name) { const e = name.split('.').pop().toLowerCase(); return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }[e] || ''; }

  // Fetches an <img> source as bytes re-encoded to PNG/JPEG (formats every Word and EPUB reader
  // accepts) plus its pixel size. Returns null when the image can't be read (e.g. no CORS).
  async function loadImage(src) {
    try {
      let blob;
      if (src.startsWith('data:')) { const m = /^data:([^;,]+);base64,(.*)$/.exec(src); if (!m) return null; blob = new Blob([b64ToU8(m[2])], { type: m[1] }); }
      else { const r = await fetch(src, { mode: 'cors' }); if (!r.ok) return null; blob = await r.blob(); }
      const bmp = await createImageBitmap(blob);
      const png = blob.type === 'image/png' || blob.type === 'image/gif';
      let data; let type = blob.type;
      if (blob.type === 'image/jpeg' || blob.type === 'image/png') data = new Uint8Array(await blob.arrayBuffer());
      else {
        const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
        c.getContext('2d').drawImage(bmp, 0, 0);
        type = png ? 'image/png' : 'image/jpeg';
        const out = await new Promise((res) => c.toBlob(res, type, 0.9));
        data = new Uint8Array(await out.arrayBuffer());
      }
      return { data, type, ext: type === 'image/png' ? 'png' : 'jpg', w: bmp.width, h: bmp.height };
    } catch (e) { return null; }
  }

  function parseHtml(html) { const d = document.implementation.createHTMLDocument(''); d.body.innerHTML = html || ''; return d.body; }

  // ── Book structure ──
  const FRONT = ['Зориулал', 'Өмнөх үг', 'Оршил', 'Танилцуулга', 'Талархал'];
  const BACK = ['Төгсгөлийн үг', 'Дэд үг', 'Дүгнэлт', 'Хавсралт', 'Ном зүй', 'Тайлбар', 'Зохиогчийн тухай'];
  function chapterKind(title) {
    const t = String(title || '').trim();
    if (FRONT.some((s) => t.startsWith(s))) return 'front';
    if (BACK.some((s) => t.startsWith(s))) return 'back';
    return 'body';
  }
  // Display heading for every chapter: regular chapters are numbered, front/back matter isn't.
  function numberedChapters(chapters) {
    let n = 0;
    return chapters.map((ch) => {
      const kind = chapterKind(ch.title);
      if (kind === 'body') n++;
      return { ...ch, kind, heading: kind === 'body' ? n + '. ' + (ch.title || 'Бүлэг') : (ch.title || '') };
    });
  }

  // ══ DOCX EXPORT ══
  const FONT_MAP = { 'Noto Serif': 'Times New Roman', 'Noto Sans': 'Arial', Georgia: 'Georgia', Courier: 'Courier New' };

  async function toDocx(book) {
    const s = book.setup || {}; const pageW = s.w || 210; const pageH = s.h || 297;
    const m = { t: s.marginTop || 25, b: s.marginBottom || 25, l: s.marginLeft || 25, r: s.marginRight || 25 };
    const maxEmu = Math.round((pageW - m.l - m.r) * MM_EMU);
    const font = FONT_MAP[book.font] || 'Times New Roman';
    const sizeHalf = Math.round((book.fontSize || 12) * 2);
    const media = []; const rels = []; let relN = 10; let picN = 1;
    const nums = []; // one numbering instance per list so each ordered list restarts at 1
    const chs = numberedChapters(book.chapters);

    function runProps(f) {
      let p = '';
      // CT_RPr element order matters to Word: b, i, strike, color, highlight, u, vertAlign.
      if (f.b) p += '<w:b/>'; if (f.i) p += '<w:i/>'; if (f.s) p += '<w:strike/>';
      if (f.color) p += '<w:color w:val="' + f.color + '"/>';
      if (f.mark) p += '<w:highlight w:val="yellow"/>';
      if (f.u) p += '<w:u w:val="single"/>';
      if (f.sup) p += '<w:vertAlign w:val="superscript"/>'; else if (f.sub) p += '<w:vertAlign w:val="subscript"/>';
      return p ? '<w:rPr>' + p + '</w:rPr>' : '';
    }
    function textRun(t, f) {
      return t.split('\t').map((seg, i) => (i ? '<w:r>' + runProps(f) + '<w:tab/></w:r>' : '') + (seg ? '<w:r>' + runProps(f) + '<w:t xml:space="preserve">' + xmlEsc(seg) + '</w:t></w:r>' : '')).join('');
    }
    function cssColor(v) {
      const m1 = /^#([0-9a-f]{6})$/i.exec(v || ''); if (m1) return m1[1].toUpperCase();
      const m2 = /rgb\((\d+),\s*(\d+),\s*(\d+)/.exec(v || ''); if (m2) return [m2[1], m2[2], m2[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('').toUpperCase();
      return null;
    }
    async function imageRun(img) {
      const im = await loadImage(img.getAttribute('src') || '');
      if (!im) return img.getAttribute('alt') ? textRun('[' + img.getAttribute('alt') + ']', { i: true }) : '';
      let cx = Math.round(im.w * 9525); let cy = Math.round(im.h * 9525);
      if (cx > maxEmu) { cy = Math.round(cy * maxEmu / cx); cx = maxEmu; }
      const id = 'rId' + (relN++); const fname = 'image' + picN + '.' + im.ext; const n = picN++;
      media.push({ name: 'word/media/' + fname, data: im.data });
      rels.push('<Relationship Id="' + id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + fname + '"/>');
      return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + n + '" name="Зураг ' + n + '"/>'
        + '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        + '<pic:nvPicPr><pic:cNvPr id="' + n + '" name="' + fname + '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + id + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
        + '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
    }
    async function inlines(node, f) {
      let out = '';
      for (const c of Array.from(node.childNodes)) {
        if (c.nodeType === 3) { const t = c.nodeValue.replace(/\s+/g, ' '); if (t) out += textRun(t, f); continue; }
        if (c.nodeType !== 1) continue;
        const tag = c.tagName; const g = { ...f };
        if (tag === 'BR') { out += '<w:r><w:br/></w:r>'; continue; }
        if (tag === 'IMG') { out += await imageRun(c); continue; }
        if (tag === 'B' || tag === 'STRONG') g.b = true;
        if (tag === 'I' || tag === 'EM') g.i = true;
        if (tag === 'U') g.u = true;
        if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') g.s = true;
        if (tag === 'SUP') g.sup = true; if (tag === 'SUB') g.sub = true;
        if (tag === 'MARK') g.mark = true;
        const st = c.style || {};
        if (/bold|[6-9]00/.test(st.fontWeight || '')) g.b = true;
        if (st.fontStyle === 'italic') g.i = true;
        if (/underline/.test(st.textDecoration || st.textDecorationLine || '')) g.u = true;
        const col = cssColor(st.color || c.getAttribute('color')); if (col) g.color = col;
        if (st.backgroundColor && cssColor(st.backgroundColor)) g.mark = true;
        out += await inlines(c, g);
      }
      return out;
    }
    function pPr(el, extra) {
      let p = extra || '';
      const a = (el && (el.style && el.style.textAlign)) || (el && el.getAttribute && el.getAttribute('align')) || '';
      const jc = { center: 'center', right: 'right', justify: 'both', left: 'left' }[a];
      if (jc) p += '<w:jc w:val="' + jc + '"/>';
      return p ? '<w:pPr>' + p + '</w:pPr>' : '';
    }
    async function blocks(node) {
      let out = ''; let loose = '';
      const flush = () => { if (loose) { out += '<w:p>' + loose + '</w:p>'; loose = ''; } };
      for (const c of Array.from(node.childNodes)) {
        if (c.nodeType === 3) { const t = c.nodeValue.replace(/\s+/g, ' '); if (t.trim()) loose += textRun(t, {}); continue; }
        if (c.nodeType !== 1) continue;
        const tag = c.tagName;
        if (/^(B|STRONG|I|EM|U|S|SPAN|FONT|A|MARK|SUP|SUB|BR|IMG|STRIKE|DEL)$/.test(tag)) { loose += await inlines({ childNodes: [c] }, {}); continue; }
        flush();
        if (tag === 'P' || tag === 'DIV' && !c.querySelector('p,div,ul,ol,figure,h1,h2,h3,h4,blockquote')) out += '<w:p>' + pPr(c) + await inlines(c, {}) + '</w:p>';
        else if (/^H[1-6]$/.test(tag)) out += '<w:p>' + pPr(c, '<w:pStyle w:val="Heading' + Math.min(3, +tag[1] + 1) + '"/>') + await inlines(c, {}) + '</w:p>';
        else if (tag === 'BLOCKQUOTE') out += '<w:p>' + pPr(c, '<w:pStyle w:val="Quote"/>') + await inlines(c, {}) + '</w:p>';
        else if (tag === 'UL' || tag === 'OL') {
          const numId = nums.length + 1; nums.push(tag === 'OL' ? 2 : 1);
          for (const li of Array.from(c.children)) if (li.tagName === 'LI') out += '<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="' + numId + '"/></w:numPr></w:pPr>' + await inlines(li, {}) + '</w:p>';
        } else if (tag === 'FIGURE') {
          const img = c.querySelector('img'); const cap = c.querySelector('figcaption');
          if (img) out += '<w:p><w:pPr><w:jc w:val="center"/></w:pPr>' + await imageRun(img) + '</w:p>';
          if (cap && cap.textContent.trim()) out += '<w:p><w:pPr><w:pStyle w:val="Caption"/><w:jc w:val="center"/></w:pPr>' + textRun(cap.textContent.trim(), {}) + '</w:p>';
        } else if (tag === 'HR') out += '<w:p><w:pPr><w:jc w:val="center"/></w:pPr>' + textRun('* * *', {}) + '</w:p>';
        else out += await blocks(c);
      }
      flush();
      return out;
    }

    // Title page, table of contents (a real TOC field, pre-filled so it reads correctly even
    // before Word refreshes it), then every chapter starting on its own page.
    let body = '<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr>' + textRun(book.title || '', {}) + '</w:p>';
    if (book.author) body += '<w:p><w:pPr><w:pStyle w:val="Subtitle"/></w:pPr>' + textRun(book.author, {}) + '</w:p>';
    const tocEntries = chs.filter((c) => c.kind !== 'front' || true);
    body += '<w:p><w:pPr><w:pStyle w:val="TOCHeading"/><w:pageBreakBefore/></w:pPr>' + textRun('Агуулга', {}) + '</w:p>';
    body += '<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr><w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-1" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' + textRun(tocEntries[0] ? tocEntries[0].heading : '', {}) + '</w:p>';
    tocEntries.slice(1).forEach((c) => { body += '<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr>' + textRun(c.heading, {}) + '</w:p>'; });
    body += '<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>';
    for (const ch of chs) {
      body += '<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:pageBreakBefore/></w:pPr>' + textRun(ch.heading, {}) + '</w:p>';
      body += await blocks(parseHtml(ch.html));
    }
    const hdr = s.showHeader; const ftr = s.numbering && s.numbering !== 'none';
    const sect = '<w:sectPr>' + (hdr ? '<w:headerReference w:type="default" r:id="rIdHdr"/>' : '') + (ftr ? '<w:footerReference w:type="default" r:id="rIdFtr"/>' : '')
      + '<w:pgSz w:w="' + Math.round(pageW * MM_TWIP) + '" w:h="' + Math.round(pageH * MM_TWIP) + '"' + (pageW > pageH ? ' w:orient="landscape"' : '') + '/>'
      + '<w:pgMar w:top="' + Math.round(m.t * MM_TWIP) + '" w:right="' + Math.round(m.r * MM_TWIP) + '" w:bottom="' + Math.round(m.b * MM_TWIP) + '" w:left="' + Math.round(m.l * MM_TWIP) + '" w:header="567" w:footer="567" w:gutter="0"/>'
      + '<w:titlePg/></w:sectPr>';
    const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const doc = X + '<w:document ' + NS + '><w:body>' + body + sect + '</w:body></w:document>';
    const rFonts = '<w:rFonts w:ascii="' + font + '" w:hAnsi="' + font + '" w:cs="' + font + '" w:eastAsia="' + font + '"/>';
    const style = (id, name, ppr, rpr, extra) => '<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' + (extra || '') + '<w:qFormat/>' + (ppr ? '<w:pPr>' + ppr + '</w:pPr>' : '') + (rpr ? '<w:rPr>' + rpr + '</w:rPr>' : '') + '</w:style>';
    const lh = Math.round((book.lineHeight || 1.5) * 240);
    const styles = X + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>' + rFonts + '<w:sz w:val="' + sizeHalf + '"/><w:szCs w:val="' + sizeHalf + '"/><w:lang w:val="mn-MN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="' + lh + '" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
      + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:ind w:firstLine="425"/><w:jc w:val="both"/></w:pPr></w:style>'
      + style('Title', 'Title', '<w:spacing w:before="3600" w:after="240"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>', '<w:b/><w:sz w:val="56"/>')
      + style('Subtitle', 'Subtitle', '<w:ind w:firstLine="0"/><w:jc w:val="center"/>', '<w:color w:val="555555"/><w:sz w:val="30"/>')
      + style('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="480" w:after="360"/><w:ind w:firstLine="0"/><w:jc w:val="left"/><w:outlineLvl w:val="0"/>', '<w:b/><w:sz w:val="36"/>')
      + style('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="360" w:after="200"/><w:ind w:firstLine="0"/><w:jc w:val="left"/><w:outlineLvl w:val="1"/>', '<w:b/><w:sz w:val="30"/>')
      + style('Heading3', 'heading 3', '<w:keepNext/><w:spacing w:before="240" w:after="120"/><w:ind w:firstLine="0"/><w:jc w:val="left"/><w:outlineLvl w:val="2"/>', '<w:b/><w:sz w:val="26"/>')
      + style('TOCHeading', 'TOC Heading', '<w:spacing w:after="360"/><w:ind w:firstLine="0"/>', '<w:b/><w:sz w:val="36"/>')
      + style('TOC1', 'toc 1', '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="' + Math.round((pageW - m.l - m.r) * MM_TWIP) + '"/></w:tabs><w:spacing w:after="80"/><w:ind w:firstLine="0"/><w:jc w:val="left"/>', '')
      + style('Quote', 'Quote', '<w:ind w:left="567" w:right="567" w:firstLine="0"/>', '<w:i/>')
      + style('ListParagraph', 'List Paragraph', '<w:ind w:left="720" w:hanging="360"/><w:jc w:val="left"/>', '')
      + style('Caption', 'caption', '<w:ind w:firstLine="0"/>', '<w:i/><w:color w:val="666666"/><w:sz w:val="' + Math.max(16, sizeHalf - 4) + '"/>')
      + style('Header', 'header', '<w:ind w:firstLine="0"/><w:jc w:val="center"/>', '<w:color w:val="777777"/><w:sz w:val="' + Math.max(16, sizeHalf - 4) + '"/>')
      + style('Footer', 'footer', '<w:ind w:firstLine="0"/><w:jc w:val="' + (s.numbering === 'bottom-right' ? 'right' : 'center') + '"/>', '<w:sz w:val="' + Math.max(16, sizeHalf - 4) + '"/>')
      + '</w:styles>';
    const lvl = (fmt) => '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="' + fmt + '"/><w:lvlText w:val="' + (fmt === 'bullet' ? '•' : '%1.') + '"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>';
    const numbering = X + '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="1">' + lvl('bullet') + '</w:abstractNum><w:abstractNum w:abstractNumId="2">' + lvl('decimal') + '</w:abstractNum>'
      + nums.map((a, i) => '<w:num w:numId="' + (i + 1) + '"><w:abstractNumId w:val="' + a + '"/>' + (a === 2 ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : '') + '</w:num>').join('') + '</w:numbering>';
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const header = X + '<w:hdr ' + W + '><w:p><w:pPr><w:pStyle w:val="Header"/></w:pPr>' + textRun(book.title || '', {}) + '</w:p></w:hdr>';
    const footer = X + '<w:ftr ' + W + '><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr><w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>';
    const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
    const docRels = X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdSt" Type="' + R + 'styles" Target="styles.xml"/><Relationship Id="rIdNum" Type="' + R + 'numbering" Target="numbering.xml"/><Relationship Id="rIdSet" Type="' + R + 'settings" Target="settings.xml"/>'
      + (hdr ? '<Relationship Id="rIdHdr" Type="' + R + 'header" Target="header1.xml"/>' : '') + (ftr ? '<Relationship Id="rIdFtr" Type="' + R + 'footer" Target="footer1.xml"/>' : '') + rels.join('') + '</Relationships>';
    const settings = X + '<w:settings ' + W + '><w:defaultTabStop w:val="709"/><w:updateFields w:val="true"/><w:themeFontLang w:val="mn-MN"/></w:settings>';
    const ct = X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>'
      + (hdr ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : '') + (ftr ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : '')
      + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
    const rootRels = X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + R + 'officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>';
    const core = X + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + xmlEsc(book.title || '') + '</dc:title><dc:creator>' + xmlEsc(book.author || '') + '</dc:creator><dc:language>mn-MN</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString().slice(0, 19) + 'Z</dcterms:created></cp:coreProperties>';
    const files = [
      { name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rootRels }, { name: 'docProps/core.xml', data: core },
      { name: 'word/document.xml', data: doc }, { name: 'word/styles.xml', data: styles }, { name: 'word/numbering.xml', data: numbering },
      { name: 'word/settings.xml', data: settings }, { name: 'word/_rels/document.xml.rels', data: docRels },
    ];
    if (hdr) files.push({ name: 'word/header1.xml', data: header });
    if (ftr) files.push({ name: 'word/footer1.xml', data: footer });
    return zip(files.concat(media), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }

  // ══ DOCX IMPORT ══
  const WNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  async function fromDocx(buf, fallbackTitle) {
    const files = await unzip(buf);
    const docXml = files.get('word/document.xml'); if (!docXml) throw new Error('not-docx');
    const xml = (u8) => new DOMParser().parseFromString(td.decode(u8), 'application/xml');
    const doc = xml(docXml);
    const rel = new Map();
    const relXml = files.get('word/_rels/document.xml.rels');
    if (relXml) Array.from(xml(relXml).getElementsByTagName('Relationship')).forEach((r) => rel.set(r.getAttribute('Id'), r.getAttribute('Target')));
    const numFmt = new Map();
    const numXml = files.get('word/numbering.xml');
    if (numXml) {
      const nd = xml(numXml); const abs = new Map();
      Array.from(nd.getElementsByTagNameNS(WNS, 'abstractNum')).forEach((a) => { const l = a.getElementsByTagNameNS(WNS, 'numFmt')[0]; abs.set(a.getAttributeNS(WNS, 'abstractNumId'), l ? l.getAttributeNS(WNS, 'val') : 'bullet'); });
      Array.from(nd.getElementsByTagNameNS(WNS, 'num')).forEach((n) => { const a = n.getElementsByTagNameNS(WNS, 'abstractNumId')[0]; numFmt.set(n.getAttributeNS(WNS, 'numId'), abs.get(a && a.getAttributeNS(WNS, 'val')) || 'bullet'); });
    }
    const styleNames = new Map();
    const stXml = files.get('word/styles.xml');
    if (stXml) Array.from(xml(stXml).getElementsByTagNameNS(WNS, 'style')).forEach((s) => { const n = s.getElementsByTagNameNS(WNS, 'name')[0]; styleNames.set(s.getAttributeNS(WNS, 'styleId'), (n ? n.getAttributeNS(WNS, 'val') : '').toLowerCase()); });
    const child = (el, name) => Array.from(el.childNodes).find((c) => c.localName === name);
    const val = (el) => el && el.getAttributeNS(WNS, 'val');
    const on = (rp, name) => { const e = rp && child(rp, name); return !!e && !/^(0|false|none)$/.test(val(e) || ''); };
    const esc = (s) => s.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));

    function runsHtml(p) {
      let h = '';
      const walk = (node) => {
        for (const c of Array.from(node.childNodes)) {
          if (c.localName === 'r') {
            const rp = child(c, 'rPr'); let t = '';
            for (const x of Array.from(c.childNodes)) {
              if (x.localName === 't') t += esc(x.textContent);
              else if (x.localName === 'tab') t += '\t';
              else if (x.localName === 'br' || x.localName === 'cr') t += '<br>';
              else if (x.localName === 'drawing' || x.localName === 'pict') {
                const blip = x.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/main', 'blip')[0] || x.getElementsByTagName('v:imagedata')[0];
                const id = blip && (blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') || blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
                const target = id && rel.get(id);
                const path = target && ('word/' + target.replace(/^\.?\//, '')).replace(/word\/\.\.\//, '');
                const bytes = path && files.get(path); const mime = path && mimeOf(path);
                if (bytes && mime) t += '\u0000IMG' + 'data:' + mime + ';base64,' + u8ToB64(bytes) + '\u0000';
              }
            }
            if (!t) continue;
            if (rp) {
              if (on(rp, 'b')) t = '<strong>' + t + '</strong>';
              if (on(rp, 'i')) t = '<em>' + t + '</em>';
              if (on(rp, 'u')) t = '<u>' + t + '</u>';
              if (on(rp, 'strike')) t = '<s>' + t + '</s>';
              const va = val(child(rp, 'vertAlign')); if (va === 'superscript') t = '<sup>' + t + '</sup>'; if (va === 'subscript') t = '<sub>' + t + '</sub>';
            }
            h += t;
          } else if (c.localName === 'hyperlink' || c.localName === 'smartTag' || c.localName === 'ins' || c.localName === 'sdt' || c.localName === 'sdtContent' || c.localName === 'fldSimple') walk(c);
        }
      };
      walk(p);
      return h;
    }
    const chapters = []; let cur = null; let list = null; let listTag = '';
    const emit = (html) => { if (!cur) { cur = { title: '', html: '' }; chapters.push(cur); } cur.html += html; };
    const closeList = () => { if (list) { emit('<' + listTag + '>' + list + '</' + listTag + '>'); list = null; } };
    function handleP(p) {
      const pp = child(p, 'pPr');
      const sid = val(pp && child(pp, 'pStyle')) || '';
      const sname = styleNames.get(sid) || sid.toLowerCase();
      const lvlEl = pp && child(pp, 'outlineLvl');
      const heading = /^(heading ?1|title)$/.test(sname) || (lvlEl && val(lvlEl) === '0');
      const sub = /^heading ?[23]$/.test(sname);
      if (/^toc/.test(sname)) return;
      let inner = runsHtml(p);
      const imgs = [];
      inner = inner.replace(/\u0000IMG([^\u0000]+)\u0000/g, (m, src) => { imgs.push(src); return ''; });
      const text = inner.replace(/<[^>]+>/g, '').trim();
      if (heading && text) {
        closeList();
        if (/^title$/.test(sname) && !chapters.length && !cur) { emit(''); cur.bookTitle = text; return; }
        cur = { title: text.replace(/^\d{1,3}\.\s+/, '').slice(0, 300), html: '' }; chapters.push(cur); return;
      }
      if (sname === 'subtitle' && cur && cur.bookTitle && chapters.length === 1 && !cur.html) { cur.author = text; return; }
      const jc = val(pp && child(pp, 'jc'));
      const align = { center: 'center', right: 'right', both: 'justify', distribute: 'justify' }[jc];
      const numPr = pp && child(pp, 'numPr');
      if (numPr && text) {
        const fmt = numFmt.get(val(child(numPr, 'numId'))) || 'bullet';
        const tag = fmt === 'bullet' ? 'ul' : 'ol';
        if (list && tag !== listTag) closeList();
        if (!list) { list = ''; listTag = tag; }
        list += '<li>' + inner + '</li>';
        return;
      }
      closeList();
      if (sub && text) emit('<h3>' + inner + '</h3>');
      else if (text) emit('<p' + (align ? ' style="text-align:' + align + '"' : '') + '>' + inner.replace(/\t/g, ' ') + '</p>');
      imgs.forEach((src) => emit('<figure><img src="' + src + '" alt=""><figcaption></figcaption></figure>'));
    }
    const walkBody = (node) => {
      for (const c of Array.from(node.childNodes)) {
        if (c.localName === 'p') handleP(c);
        else if (c.localName === 'tbl') { closeList(); Array.from(c.getElementsByTagNameNS(WNS, 'p')).forEach(handleP); }
        else if (c.localName === 'sdt' || c.localName === 'sdtContent') walkBody(c);
      }
    };
    walkBody(doc.getElementsByTagNameNS(WNS, 'body')[0] || doc.documentElement);
    closeList();
    let title = '';
    const core = files.get('docProps/core.xml');
    if (core) { const t = xml(core).getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', 'title')[0]; title = t ? t.textContent.trim() : ''; }
    const lead = chapters[0] && chapters[0].bookTitle; if (lead && !title) title = lead;
    let author = '';
    const coreA = core && xml(core).getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', 'creator')[0]; if (coreA) author = coreA.textContent.trim();
    if (!author && chapters[0] && chapters[0].author) author = chapters[0].author;
    const out = chapters.filter((c) => c.title || c.html.replace(/<[^>]+>/g, '').trim() || /<img/.test(c.html))
      .map((c, i) => ({ title: c.title || (i === 0 ? (title || fallbackTitle || 'Бүлэг') : 'Бүлэг ' + (i + 1)), html: c.html || '<p></p>' }));
    return { title: title || fallbackTitle || '', author, chapters: out };
  }

  // ══ EPUB EXPORT ══
  async function toEpub(book) {
    const uid = 'urn:uuid:' + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36));
    const chs = numberedChapters(book.chapters);
    const media = []; let imgN = 1; const imgCache = new Map();
    const XH = (title, body) => '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="mn" lang="mn"><head><meta charset="utf-8"/><title>' + xmlEsc(title) + '</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>' + body + '</body></html>';
    async function chapterXhtml(html) {
      const root = parseHtml(html);
      for (const img of Array.from(root.querySelectorAll('img'))) {
        const src = img.getAttribute('src') || '';
        let name = imgCache.get(src);
        if (!name) {
          const im = await loadImage(src);
          if (!im) { const fig = img.closest('figure'); (fig || img).remove(); continue; }
          name = 'images/img' + (imgN++) + '.' + im.ext; imgCache.set(src, name);
          media.push({ name: 'OEBPS/' + name, data: im.data, type: im.type });
        }
        img.setAttribute('src', name); if (!img.hasAttribute('alt')) img.setAttribute('alt', '');
        img.removeAttribute('width'); img.removeAttribute('height');
      }
      root.querySelectorAll('[contenteditable]').forEach((e) => e.removeAttribute('contenteditable'));
      root.querySelectorAll('[data-storage-path],[data-img-id]').forEach((e) => { e.removeAttribute('data-storage-path'); e.removeAttribute('data-img-id'); });
      const ser = new XMLSerializer();
      return Array.from(root.childNodes).map((n) => ser.serializeToString(n)).join('').replace(/ xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/g, '');
    }
    const files = [{ name: 'mimetype', data: 'application/epub+zip' }];
    files.push({ name: 'META-INF/container.xml', data: '<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' });
    const css = 'body{font-family:serif;line-height:' + (book.lineHeight || 1.6) + ';margin:0 5%}h1{font-size:1.5em;margin:2em 0 1em;text-align:left;page-break-before:always}h1.title{text-align:center;font-size:2em;margin-top:30%}p{margin:0 0 .4em;text-indent:1.5em;text-align:justify}h1+p,h3+p,.author{text-indent:0}.author{text-align:center;color:#555}figure{margin:1em 0;text-align:center}img{max-width:100%;height:auto}figcaption{font-size:.85em;color:#666}blockquote{margin:1em 2em;font-style:italic}nav ol{list-style:none;padding:0}nav li{margin:.4em 0}';
    files.push({ name: 'OEBPS/style.css', data: css });
    files.push({ name: 'OEBPS/title.xhtml', data: XH(book.title || '', '<h1 class="title">' + xmlEsc(book.title || '') + '</h1>' + (book.author ? '<p class="author">' + xmlEsc(book.author) + '</p>' : '')) });
    const items = [];
    for (let i = 0; i < chs.length; i++) {
      const f = 'ch' + (i + 1) + '.xhtml';
      files.push({ name: 'OEBPS/' + f, data: XH(chs[i].heading, '<section epub:type="' + (chs[i].kind === 'body' ? 'chapter' : chs[i].kind === 'front' ? 'frontmatter' : 'backmatter') + '"><h1>' + xmlEsc(chs[i].heading) + '</h1>' + await chapterXhtml(chs[i].html) + '</section>') });
      items.push({ id: 'ch' + (i + 1), href: f, title: chs[i].heading });
    }
    const navList = items.map((it) => '<li><a href="' + it.href + '">' + xmlEsc(it.title) + '</a></li>').join('');
    files.push({ name: 'OEBPS/nav.xhtml', data: XH('Агуулга', '<nav epub:type="toc" id="toc"><h1>Агуулга</h1><ol>' + navList + '</ol></nav>') });
    files.push({ name: 'OEBPS/toc.ncx', data: '<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="' + uid + '"/></head><docTitle><text>' + xmlEsc(book.title || '') + '</text></docTitle><navMap>' + items.map((it, i) => '<navPoint id="np' + (i + 1) + '" playOrder="' + (i + 1) + '"><navLabel><text>' + xmlEsc(it.title) + '</text></navLabel><content src="' + it.href + '"/></navPoint>').join('') + '</navMap></ncx>' });
    const manifest = '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/><item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>'
      + items.map((it) => '<item id="' + it.id + '" href="' + it.href + '" media-type="application/xhtml+xml"/>').join('')
      + media.map((mf, i) => '<item id="img' + (i + 1) + '" href="' + mf.name.slice(6) + '" media-type="' + mf.type + '"/>').join('');
    const spine = '<itemref idref="title"/><itemref idref="nav"/>' + items.map((it) => '<itemref idref="' + it.id + '"/>').join('');
    files.push({ name: 'OEBPS/content.opf', data: '<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="mn"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">' + uid + '</dc:identifier><dc:title>' + xmlEsc(book.title || 'Ном') + '</dc:title>' + (book.author ? '<dc:creator>' + xmlEsc(book.author) + '</dc:creator>' : '') + '<dc:language>mn</dc:language><meta property="dcterms:modified">' + new Date().toISOString().slice(0, 19) + 'Z</meta></metadata><manifest>' + manifest + '</manifest><spine toc="ncx">' + spine + '</spine></package>' });
    return zip(files.concat(media.map((mf) => ({ name: mf.name, data: mf.data }))), 'application/epub+zip');
  }

  // ══ EPUB IMPORT ══
  async function fromEpub(buf, fallbackTitle) {
    const files = await unzip(buf);
    const cont = files.get('META-INF/container.xml'); if (!cont) throw new Error('not-epub');
    const parse = (u8, type) => new DOMParser().parseFromString(td.decode(u8), type || 'application/xml');
    const rf = parse(cont).getElementsByTagName('rootfile')[0]; const opfPath = rf && rf.getAttribute('full-path'); if (!opfPath || !files.get(opfPath)) throw new Error('not-epub');
    const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
    const opf = parse(files.get(opfPath));
    const dc = (n) => { const e = opf.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', n)[0]; return e ? e.textContent.trim() : ''; };
    const manifest = new Map(); let navHref = '';
    Array.from(opf.getElementsByTagName('item')).forEach((it) => { manifest.set(it.getAttribute('id'), it.getAttribute('href')); if (/\bnav\b/.test(it.getAttribute('properties') || '')) navHref = it.getAttribute('href'); });
    const resolve = (from, rel) => { const parts = (from.slice(0, from.lastIndexOf('/') + 1) + decodeURIComponent(rel.split('#')[0])).split('/'); const out = []; parts.forEach((p) => { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); }); return out.join('/'); };
    const chapters = [];
    for (const ref of Array.from(opf.getElementsByTagName('itemref'))) {
      const href = manifest.get(ref.getAttribute('idref')); if (!href || href === navHref) continue;
      const path = resolve(base, href); const bytes = files.get(path); if (!bytes) continue;
      let d = parse(bytes, 'application/xhtml+xml');
      if (d.getElementsByTagName('parsererror').length) d = parse(bytes, 'text/html');
      const body = d.getElementsByTagName('body')[0]; if (!body) continue;
      if (body.querySelector && body.querySelector('nav')) continue;
      Array.from(body.getElementsByTagName('img')).forEach((img) => {
        const p = resolve(path, img.getAttribute('src') || ''); const b = files.get(p); const mime = mimeOf(p);
        if (b && mime) img.setAttribute('src', 'data:' + mime + ';base64,' + u8ToB64(b)); else img.remove();
      });
      const h = body.querySelector('h1,h2,h3');
      const title = h ? h.textContent.trim() : '';
      if (h) h.remove();
      const html = new XMLSerializer().serializeToString(body).replace(/^<body[^>]*>|<\/body>$/g, '').replace(/ xmlns(:\w+)?="[^"]*"/g, '');
      const text = body.textContent.trim();
      if (!text && !/<img/i.test(html)) continue;
      // Title/cover page: no heading, or the book title itself, with almost no text.
      if (chapters.length === 0 && body.textContent.trim().length < 200 && (!title || title === dc('title'))) continue;
      chapters.push({ title: (title || 'Бүлэг ' + (chapters.length + 1)).replace(/^\d+\.\s*/, '').slice(0, 300), html });
    }
    return { title: dc('title') || fallbackTitle || '', author: dc('creator'), chapters };
  }

  // ══ WRITING CHECKS (rule based, no AI) ══
  const L = '\\p{L}';
  const RULES = [
    { id: 'repeat', label: 'Давхардсан үг', re: new RegExp('(?<![' + L + '])(' + L + '+)\\s+\\1(?![' + L + '])', 'giu') },
    { id: 'mixed', label: 'Латин, кирилл үсэг холилдсон үг', re: /(?<![\p{L}])(?=[\p{L}]*[A-Za-z])(?=[\p{L}]*[Ѐ-ӿ])[\p{L}]+/gu },
    { id: 'spaces', label: 'Илүү зай', re: /[^\S\n]{2,}/g },
    { id: 'beforePunct', label: 'Цэг таслалын өмнө зай', re: /[^\S\n]+[,.;:!?»)]/g },
    { id: 'afterPunct', label: 'Цэг таслалын дараа зай алга', re: /[,;:!?](?=[\p{L}])|\.(?=[А-ЯЁӨҮ][а-яёөү])/gu },
    { id: 'lowerStart', label: 'Өгүүлбэр жижиг үсгээр эхэлсэн', re: /[.!?][^\S\n]+(?=[\p{Ll}])/gu },
    { id: 'doublePunct', label: 'Давхар цэг таслал', re: /([,;:])\1+|\.{4,}|!{3,}|\?{3,}/g },
  ];
  function excerpt(text, i, len) { const a = Math.max(0, i - 30); const b = Math.min(text.length, i + len + 30); return (a > 0 ? '…' : '') + text.slice(a, b).replace(/\s+/g, ' ') + (b < text.length ? '…' : ''); }
  function checkText(text, opts) {
    const out = []; const max = (opts && opts.max) || 200;
    for (const r of RULES) {
      r.re.lastIndex = 0; let m;
      while ((m = r.re.exec(text)) && out.length < max) { out.push({ rule: r.id, label: r.label, match: m[0], index: m.index, excerpt: excerpt(text, m.index, m[0].length) }); if (m[0] === '') r.re.lastIndex++; }
    }
    // Long sentences and nearby repetition of the same content word.
    const sentRe = /[^.!?\n]+[.!?]*/g; let s;
    while ((s = sentRe.exec(text)) && out.length < max) {
      const words = s[0].match(/[\p{L}\d]+/gu) || [];
      if (words.length > 40) out.push({ rule: 'long', label: 'Урт өгүүлбэр (' + words.length + ' үг)', match: s[0].trim().slice(0, 40), index: s.index, excerpt: excerpt(text, s.index, Math.min(80, s[0].length)) });
    }
    const wre = /[\p{L}]{5,}/gu; const seen = new Map(); let w; let wi = 0;
    while ((w = wre.exec(text)) && out.length < max) {
      const k = w[0].toLowerCase().slice(0, 6); const prev = seen.get(k);
      if (prev !== undefined && wi - prev.at <= 25) { prev.n++; if (prev.n === 3) out.push({ rule: 'nearRepeat', label: 'Ойрхон давтагдсан үг', match: w[0], index: w.index, excerpt: excerpt(text, w.index, w[0].length) }); prev.at = wi; }
      else seen.set(k, { at: wi, n: 1 });
      wi++;
    }
    const opens = (text.match(/«/g) || []).length; const closes = (text.match(/»/g) || []).length;
    if (opens !== closes) out.push({ rule: 'quotes', label: 'Хашилт (« ») хаагдаагүй', match: '«', index: text.indexOf(opens > closes ? '«' : '»'), excerpt: '« ' + opens + ', » ' + closes });
    const po = (text.match(/\(/g) || []).length; const pc = (text.match(/\)/g) || []).length;
    if (po !== pc) out.push({ rule: 'parens', label: 'Хаалт хаагдаагүй', match: '(', index: text.indexOf(po > pc ? '(' : ')'), excerpt: '( ' + po + ', ) ' + pc });
    return out.sort((a, b) => a.index - b.index);
  }

  window.NBookIO = { zip, unzip, crc32, toDocx, fromDocx, toEpub, fromEpub, checkText, chapterKind, numberedChapters, FRONT, BACK };
})();
