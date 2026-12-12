// NBook editor — print window, PDF/TXT/HTML/Word/EPUB export and import.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// Export
function doExport(fmt){
  closeM('m-export');
  if(typeof saveCurrentChapter==='function') saveCurrentChapter();
  const title = (typeof bookSettings!=='undefined') ? bookSettings.title : 'Миний ном';
  const author = (typeof bookSettings!=='undefined') ? bookSettings.author : 'Зохиолч';

  if(fmt === 'PDF'){
    exportAsPDF(title, author);
  } else if(fmt === 'DOCX'){
    exportAsDocx();
  } else if(fmt === 'EPUB'){
    exportAsEpub();
  } else if(fmt === 'TXT'){
    exportAsText(title, author, fmt);
  } else {
    exportAsHTML(title, author);
  }
}

function buildBookHTML(title, author){
  let html = '';
  chapters.forEach((ch, i)=>{
    html += '<div class="chapter">';
    html += '<h2>' + (i+1) + '. ' + esc(ch.title||'Бүлэг') + '</h2>';
    html += (safeHtml(ch.content) || '<p></p>');
    html += '</div>';
  });
  return html;
}

function cssStr(v){ return '"'+String(v||'').replace(/[\\"]/g,'\\$&').replace(/[\n\r]+/g,' ')+'"'; }
// Print-ready window with the SAME page size/margins/typography as the live editor. It is also
// the preview: the toolbar switches A4/A5/B5 live, then "Save as PDF" from the print dialog.
// Header/footer and page numbers use CSS @page margin boxes (Chrome/Edge 131+; other browsers
// print without them).
async function exportAsPDF(title, author){
  const printWin = window.open('', '_blank');
  if(!printWin){ toast('Шинэ цонх нээгдсэнгүй. Browser-ийн popup хоригийг энэ сайтад зөвшөөрөөд дахин оролдоно уу.'); return; }
  printWin.document.write('<p style="font-family:sans-serif;padding:40px">Бэлдэж байна…</p>');
  const book = await exportBookModel();
  const chs = window.NBookIO.numberedChapters(book.chapters);
  const dims = getPageDims();
  const fontMap = {'Noto Serif':"'Noto Serif', Georgia, serif",'Noto Sans':"'Noto Sans', Arial, sans-serif",'Georgia':"Georgia, 'Noto Serif', serif",'Courier':"'Courier New', monospace"};
  const fontFamily = (typeof editorPrefs!=='undefined') ? editorPrefs.fontFamily : 'Noto Serif';
  const fontCss = fontMap[fontFamily] || fontMap['Noto Serif'];
  const fontSize = (typeof editorPrefs!=='undefined' && editorPrefs.fontSize) ? editorPrefs.fontSize : 16;
  const lineHeight = pageSetup.lineHeight || 1.95;
  const paraGap = pageSetup.paraGap || '1em';
  const mt = pageSetup.marginTop, mb = pageSetup.marginBottom, ml = pageSetup.marginLeft, mr = pageSetup.marginRight;
  const numPos = pageSetup.numbering==='bottom-right' ? 'bottom-right' : 'bottom-center';
  const boxes = (pageSetup.showHeader ? '@top-center{content:'+cssStr(title)+';font:9pt sans-serif;color:#777}' : '')
    + (pageSetup.numbering!=='none' ? '@'+numPos+'{content:counter(page);font:10pt sans-serif;color:#444}' : '')
    + (pageSetup.showFooter && numPos!=='bottom-center' ? '@bottom-center{content:'+cssStr(author)+';font:9pt sans-serif;color:#777}' : '')
    + (pageSetup.showFooter && numPos==='bottom-center' ? '@bottom-left{content:'+cssStr(author)+';font:9pt sans-serif;color:#777}' : '');
  const pageRule = (w,h)=>'@page{size:'+w+'mm '+h+'mm;margin:'+mt+'mm '+mr+'mm '+mb+'mm '+ml+'mm;'+boxes+'}@page:first{@top-center{content:none}@bottom-center{content:none}@bottom-right{content:none}@bottom-left{content:none}}';
  const sizes = {current:[dims.w,dims.h],A4:[210,297],A5:[148,210],B5:[176,250]};
  const sizeRules = {}; Object.keys(sizes).forEach(k=>{ sizeRules[k]=pageRule(sizes[k][0],sizes[k][1]); });
  const toc = '<section class="toc"><h2>Агуулга</h2><ol>'+chs.map((c,i)=>'<li><a href="#ch'+i+'">'+esc(c.heading)+'</a></li>').join('')+'</ol></section>';
  const body = chs.map((c,i)=>'<section class="chapter" id="ch'+i+'"><h2>'+esc(c.heading)+'</h2>'+(c.html||'<p></p>')+'</section>').join('');
  printWin.document.open();
  printWin.document.write(`<!DOCTYPE html><html lang="mn"><head><meta charset="utf-8"><title>${esc(title)}</title>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;600&family=Noto+Serif:ital,wght@0,400;0,600;1,400&display=block">
    <style id="pg">${sizeRules.current}</style>
    <style>
      body { font-family: ${fontCss}; font-size: ${fontSize}pt; line-height: ${lineHeight}; color: #202622; margin: 0; }
      .cover { text-align: center; padding: 35vh 0 0; page-break-after: always; }
      .cover h1 { font-size: 28pt; margin-bottom: 16px; }
      .cover .author { font-size: 14pt; color: #555; }
      .toc h2, .chapter h2 { font-size: 16pt; margin: 0 0 20px; padding-bottom: 8px; }
      .toc ol { list-style: none; padding: 0; } .toc li { margin: 0 0 6px; } .toc a { color: inherit; text-decoration: none; }
      .chapter { page-break-before: always; }
      p { margin: 0 0 ${paraGap}; text-indent: 1.5em; text-align: justify; orphans: 2; widows: 2; }
      h2 + p, h3 + p { text-indent: 0; }
      h2, h3 { page-break-after: avoid; }
      figure { margin: 1em auto; text-align: center; page-break-inside: avoid; max-width: 100%; }
      figure img { max-width: 100%; height: auto; }
      figure figcaption { font-size: 9pt; color: #666; margin-top: 4px; }
      .bar { position: fixed; top: 10px; right: 10px; display: flex; gap: 8px; align-items: center; background: #234d3f; color: #fff; padding: 8px 12px; border-radius: 8px; font: 14px sans-serif; z-index: 999 }
      .bar select, .bar button { font: inherit; border-radius: 6px; border: 0; padding: 6px 10px; }
      .bar-note { font-size: 12px; max-width: 260px; line-height: 1.3; }
      .bar button { background: #C4A574; color: #1b2a23; cursor: pointer; font-weight: 600 }
      @media screen { body { background: #e9e6df; } .sheet { background: #fff; max-width: ${dims.w}mm; margin: 64px auto 40px; padding: ${mt}mm ${mr}mm ${mb}mm ${ml}mm; box-shadow: 0 2px 16px rgba(0,0,0,.15); } }
      @media print { .bar { display: none; } }
    </style></head><body>
    <div class="bar"><label>Хэмжээ <select id="sz" aria-label="Хуудасны хэмжээ" onchange="var o=this.selectedOptions[0];document.getElementById('pg').textContent=o.getAttribute('data-rule');document.querySelector('.sheet').style.maxWidth=o.getAttribute('data-w')+'mm'">${['current','A4','A5','B5'].map(k=>'<option value="'+k+'" data-w="'+sizes[k][0]+'" data-rule="'+esc(sizeRules[k])+'">'+(k==='current'?'Одоогийн ('+Math.round(dims.w)+'×'+Math.round(dims.h)+' мм)':k)+'</option>').join('')}</select></label>
    <span class="bar-note">${/Chrome\/(\d+)/.test(navigator.userAgent) && +RegExp.$1>=131 && !/Firefox|FxiOS|CriOS/.test(navigator.userAgent) ? '' : 'Header, хуудасны дугаар зөвхөн Chrome, Edge 131+ дээр хэвлэгдэнэ. Энэ browser дээр гарахгүй байж болно.'}</span>
    <button type="button" id="printBtn" onclick="(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){window.print()})">PDF болгон хадгалах</button></div>
    <div class="sheet">
    <div class="cover"><h1>${esc(title)}</h1><div class="author">${esc(author)}</div></div>
    ${toc}
    ${body}
    </div>
    </body></html>`);
  printWin.document.close();
  toast('Хэвлэх цонх нээгдлээ. Хэмжээг сонгоод "PDF болгон хадгалах" дарна уу');
}

function exportAsText(title, author, fmt){
  let txt = title + '\n' + author + '\n\n' + '='.repeat(40) + '\n\n';
  chapters.forEach((ch, i)=>{
    txt += (i+1) + '. ' + (ch.title||'Бүлэг') + '\n\n';
    const plain = (ch.content||'').replace(/<\/p>/gi,'\n\n').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>');
    txt += plain.trim() + '\n\n' + '—'.repeat(20) + '\n\n';
  });
  const blob = new Blob([txt], {type:'text/plain;charset=utf-8'});
  downloadBlob(blob, title + '.txt');
  toast('Текст файл татагдлаа ✓');
}

function exportAsHTML(title, author){
  const body = buildBookHTML(title, author);
  const full = `<!DOCTYPE html><html lang="mn"><head><meta charset="utf-8"><title>${esc(title)}</title>
    <style>body{font-family:Georgia,serif;font-size:18px;line-height:1.8;max-width:680px;margin:0 auto;padding:40px 20px;color:#202622}
    h1{text-align:center;font-size:36px}.author{text-align:center;color:#666;margin-bottom:60px}
    .chapter h2{font-size:24px;margin:50px 0 24px}p{margin:0 0 1em;text-indent:1.5em;text-align:justify}</style>
    </head><body><h1>${esc(title)}</h1><div class="author">${esc(author)}</div>${body}</body></html>`;
  const blob = new Blob([full], {type:'text/html;charset=utf-8'});
  downloadBlob(blob, title + '.html');
  toast('HTML (ePub-д тохирох) файл татагдлаа ✓');
}

// ══ WORD / EPUB ══
function fileBase(){ return String(bookSettings.title||'NBook').replace(/[\\/:*?"<>|\u0000-\u001f]+/g,' ').trim().slice(0,80) || 'NBook'; }
async function exportBookModel(){
  if(typeof saveCurrentChapter==='function') saveCurrentChapter();
  const list=[];
  for(const ch of chapters) list.push({ title: ch.title||'Бүлэг', html: await resolveStoredImages(safeHtml(ch.content)||'') });
  const d=getPageDims();
  return { title: bookSettings.title||'Миний ном', author: bookSettings.author||'', chapters: list,
    setup: { w:d.w, h:d.h, marginTop:pageSetup.marginTop, marginBottom:pageSetup.marginBottom, marginLeft:pageSetup.marginLeft, marginRight:pageSetup.marginRight,
      showHeader:!!pageSetup.showHeader, showFooter:!!pageSetup.showFooter, numbering:pageSetup.numbering },
    font: (typeof editorPrefs!=='undefined' && editorPrefs.fontFamily) || 'Noto Serif',
    fontSize: Math.round(((typeof editorPrefs!=='undefined' && editorPrefs.fontSize) || 16) * 0.75),
    lineHeight: Math.min(2, pageSetup.lineHeight || 1.5) };
}
async function runExport(kind){
  if(exportBusy) return; exportBusy=true;
  toast(kind==='docx' ? 'Word файл бэлдэж байна…' : 'EPUB файл бэлдэж байна…');
  try{
    const book=await exportBookModel();
    const blob= kind==='docx' ? await window.NBookIO.toDocx(book) : await window.NBookIO.toEpub(book);
    downloadBlob(blob, fileBase()+'.'+kind);
    toast(kind==='docx' ? 'Word (.docx) файл татагдлаа' : 'EPUB файл татагдлаа');
  }catch(err){ console.error('NBook export failed', err); toast('Файл үүсгэхэд алдаа гарлаа. Дахин оролдоно уу.'); }
  finally{ exportBusy=false; }
}
function exportAsDocx(){ return runExport('docx'); }
function exportAsEpub(){ return runExport('epub'); }

function importBookFile(){
  const input=document.createElement('input');
  input.type='file';
  input.accept='.docx,.epub,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/epub+zip,text/plain';
  input.onchange=e=>{ const f=e.target.files[0]; if(f) importFromFile(f); };
  input.click();
}
async function parseImportFile(file){
  const name=file.name.replace(/\.[^.]+$/,'');
  const ext=(file.name.split('.').pop()||'').toLowerCase();
  if(ext==='docx') return window.NBookIO.fromDocx(await file.arrayBuffer(), name);
  if(ext==='epub') return window.NBookIO.fromEpub(await file.arrayBuffer(), name);
  if(ext==='txt'){
    const t=(await file.text()).replace(/\r\n?/g,'\n');
    return { title:name, chapters:[{ title:name, html:t.split(/\n{2,}/).map(p=>p.trim()).filter(Boolean).map(p=>'<p>'+esc(p).replace(/\n/g,'<br>')+'</p>').join('') }] };
  }
  throw new Error('nbook/bad-type');
}
// Imported pictures go through the same storage path as inserted ones; anything that can't be
// stored is dropped (the text is never blocked by an image).
async function storeImportedImages(html, stats){
  const tmp=document.createElement('div'); tmp.innerHTML=html;
  for(const img of Array.from(tmp.querySelectorAll('img'))){
    const fig=img.closest('figure');
    const cap=fig && fig.querySelector('figcaption') ? fig.querySelector('figcaption').textContent.trim() : '';
    const src=img.getAttribute('src')||'';
    let ref=null;
    if(src.startsWith('data:') && !window.NBOOK_DEMO && window.NBookUser && window.NBookCurrentBookId && stats.stored<60){
      try{
        const blob=await (await fetch(src)).blob();
        ref=await storeImageFile(new File([blob], 'import.'+(blob.type.split('/')[1]||'png'), {type:blob.type}));
        stats.stored++;
      }catch(e){ ref=null; }
    }
    const holder=document.createElement('div');
    if(ref){
      holder.innerHTML=buildImageFigureHtml(ref.url, ref.path, ref.imgId);
      const fc=holder.querySelector('figcaption'); if(fc) fc.textContent=cap;
    } else stats.dropped++;
    (fig||img).replaceWith(...holder.childNodes);
  }
  return stripEditorChrome(tmp.innerHTML);
}
async function importFromFile(file){
  if(file.size>40*1024*1024){ toast('Файл 40MB-ээс бага байх ёстой'); return; }
  let book;
  try{ book=await parseImportFile(file); }
  catch(err){
    console.error('NBook import failed', err);
    const m=err&&err.message;
    toast(m==='nbook/bad-type' ? 'Зөвхөн .docx, .epub, .txt файл оруулна' : m==='unsupported' ? 'Энэ browser шахсан файл задалж чадахгүй. Chrome, Edge, Safari-гийн шинэ хувилбар ашиглана уу.' : 'Файлыг уншиж чадсангүй. Гэмтээгүй .docx эсвэл .epub эсэхийг шалгана уу.');
    return;
  }
  const list=(book.chapters||[]).filter(c=>c && (c.html||c.title));
  if(!list.length){ toast('Файлаас бичвэр олдсонгүй'); return; }
  if(!confirm('"'+file.name+'" файлаас '+list.length+' бүлэг олдлоо.\nОдоогийн номын төгсгөлд нэмэх үү? Одоогийн бүлгүүд хэвээр үлдэнэ.')) return;
  saveCurrentChapter();
  if(window.NBookUser && typeof saveSnapshot==='function'){ try{ saveSnapshot({ silent:true, label:'Импортын өмнөх байдал', kind:'pre-restore' }); }catch(e){} }
  toast('Бүлгүүдийг оруулж байна…');
  const stats={stored:0, dropped:0};
  const start=chapters.length;
  for(const c of list){
    const html=await storeImportedImages(safeHtml(c.html||''), stats);
    const tmp=document.createElement('div'); tmp.innerHTML=html;
    const ch={ id:uid(), title:String(c.title||'Бүлэг').slice(0,300), content:html, words:countWords(tmp.textContent||'') };
    chapters.push(ch); markChapterDirty(ch);
  }
  renderChapters();
  loadChapter(start, true);
  saveToLibrary();
  toast(list.length+' бүлэг нэмэгдлээ'+(stats.dropped?' ('+stats.dropped+' зураг орсонгүй)':''));
}

