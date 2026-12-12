// NBook editor — search, pomodoro, word frequency, stats, streak, reading mode.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// ── 2. CROSS-CHAPTER SEARCH ──
function openGlobalSearch(){
  document.getElementById('gs-query').value = '';
  document.getElementById('gs-results').innerHTML = '<div style="padding:20px;text-align:center;color:var(--ink-40);font-size:13px">Хайх үгээ оруулна уу...</div>';
  openM('m-global-search');
  setTimeout(()=>document.getElementById('gs-query').focus(), 100);
}

function doGlobalSearch(){
  const q = document.getElementById('gs-query').value.trim();
  const results = document.getElementById('gs-results');
  if(!q){ results.innerHTML='<div style="padding:20px;text-align:center;color:var(--ink-40);font-size:13px">Хайх үгээ оруулна уу...</div>'; return; }

  // Save current chapter first
  if(typeof saveCurrentChapter==='function') saveCurrentChapter();

  const matches = [];
  chapters.forEach((ch, idx)=>{
    const _d = new DOMParser().parseFromString(safeHtml(ch.content || ''), 'text/html');
    const text = (_d.body.textContent || '');
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'), 'gi');
    let m;
    while((m = re.exec(text)) !== null){
      const start = Math.max(0, m.index - 40);
      const end = Math.min(text.length, m.index + q.length + 40);
      const snippet = text.slice(start, end);
      matches.push({chapterIdx: idx, chapterTitle: ch.title, snippet, position: m.index});
      if(matches.length > 50) break;
    }
  });

  if(matches.length === 0){
    results.innerHTML = '<div style="padding:30px;text-align:center;color:var(--ink-40);font-size:13px">Илэрц олдсонгүй</div>';
    return;
  }

  results.innerHTML = '<div style="padding:10px 14px;font-size:12px;color:var(--blue);font-weight:600">'+matches.length+' илэрц '+new Set(matches.map(m=>m.chapterIdx)).size+' бүлэгт олдлоо</div>'
    + matches.map((m,i)=>{
      const highlighted = esc(m.snippet).replace(new RegExp(esc(q).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'), x=>'<mark style="background:#fef08a;padding:1px 3px;border-radius:2px">'+x+'</mark>');
      return '<div class="gs-result" onclick="loadChapter('+m.chapterIdx+');closeM(\'m-global-search\')">'
        +'<div style="font-size:11px;color:var(--blue);font-weight:600;margin-bottom:4px">БҮЛЭГ '+(m.chapterIdx+1)+': '+esc(m.chapterTitle||'Нэргүй')+'</div>'
        +'<div style="font-size:13px;color:var(--ink-80);line-height:1.5">...'+highlighted+'...</div>'
        +'</div>';
    }).join('');
}

function openPomodoro(){
  updatePomoDisplay();
  openM('m-pomodoro');
}

function updatePomoDisplay(){
  const min = Math.floor(pomoSecondsLeft / 60);
  const sec = pomoSecondsLeft % 60;
  const display = document.getElementById('pomo-display');
  if(display) display.textContent = String(min).padStart(2,'0') + ':' + String(sec).padStart(2,'0');
  // Also update mini display in toolbar if shown
  const mini = document.getElementById('pomo-mini');
  if(mini) mini.textContent = '🍅 '+String(min).padStart(2,'0')+':'+String(sec).padStart(2,'0');
}

function startPomo(minutes){
  if(pomoTimer) clearInterval(pomoTimer);
  pomoSecondsLeft = minutes * 60;
  pomoRunning = true;
  updatePomoDisplay();
  toast('🍅 '+minutes+' минут эхэллээ. Төвлөрөх горим асна.');
  if(!focusMode && typeof toggleFocus === 'function') toggleFocus();
  // Show mini timer
  injectPomoMini();
  pomoTimer = setInterval(()=>{
    pomoSecondsLeft--;
    updatePomoDisplay();
    if(pomoSecondsLeft <= 0){
      clearInterval(pomoTimer);
      pomoRunning = false;
      pomoFinished();
    }
  }, 1000);
  closeM('m-pomodoro');
}

function pomoFinished(){
  toast('🎉 Дууслаа! Сайн бичлээ.');
  // Notification sound (simple beep via AudioContext)
  try{
    const ctx = new (window.AudioContext||window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.frequency.value = 800;
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 1);
    osc.start(); osc.stop(ctx.currentTime + 1);
  }catch(e){}
  if(focusMode && typeof toggleFocus === 'function') toggleFocus();
  const mini = document.getElementById('pomo-mini');
  if(mini) mini.remove();
}

function stopPomo(){
  if(pomoTimer) clearInterval(pomoTimer);
  pomoRunning = false;
  const mini = document.getElementById('pomo-mini');
  if(mini) mini.remove();
  toast('Цаг хугацааны session зогссон');
  closeM('m-pomodoro');
}

function injectPomoMini(){
  if(document.getElementById('pomo-mini')) return;
  const sb = document.querySelector('.ed-statusbar');
  if(!sb) return;
  const span = document.createElement('span');
  span.id = 'pomo-mini';
  span.className = 'ed-status-item';
  span.style.cssText = 'color:#f59e0b;font-weight:600;cursor:pointer';
  span.onclick = openPomodoro;
  sb.insertBefore(span, sb.firstChild);
}

// ── 6. WORD FREQUENCY ANALYSIS ──
function showWordStats(){
  if(typeof saveCurrentChapter==='function') saveCurrentChapter();
  const allText = chapters.map(c=>(c.content||'').replace(/<[^>]*>/g,' ')).join(' ');
  const words = allText.toLowerCase().match(/[\u0400-\u04ff\u0500-\u052f\w]+/g) || [];
  
  // Common Mongolian stop words to exclude
  const stopWords = new Set(['нь','бол','ч','юм','байна','байв','байсан','биш','гэж','гэдэг','тэр','тэд','тэгэхэд','ингэж','ингээд','тэгээд','одоо','нэг','хоёр','гурав','дөрөв','тав','зургаа','долоо','найм','ес','арав','би','чи','та','миний','чиний','таны','өөр','өөрийн','өөрийнхөө','энэ','тэр','энэ','ямар','хэн','юу','хэзээ','хаана','яаж','яагаад','тэгш','эсвэл','хэрэв','хэдийгээр','тиймээс','учир','учраас','учирч','учирсан','болохоор','байж','байх','байхгүй','байгаа','байгаагүй','хэлж','хэлсэн','хэлэв','хийж','хийсэн','хийв','авч','авсан','авав','өгч','өгсөн','өгөв','л','ба','бөгөөд','боловч','тэр','та','түүнийг','тэдэн','их','маш','хамгийн','тийм','ийм','тэгэхгүй','хэт','хэдий','учир','ингэх','тэгэх','байх','байя','юу','юм','юмаа','юман','юмс','ийм','тийм','чимээгүй']);
  
  const freq = {};
  words.forEach(w=>{
    if(w.length < 3) return; // Skip very short
    if(stopWords.has(w)) return;
    freq[w] = (freq[w] || 0) + 1;
  });
  
  const sorted = Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0, 30);
  
  const list = document.getElementById('wordstats-list');
  if(!list) return;
  const total = words.length;
  list.innerHTML = '<div style="padding:14px;background:var(--blue-mid);border-radius:8px;margin-bottom:14px;font-size:13px;color:var(--ink-80)"><strong>Нийт үг:</strong> '+total.toLocaleString()+' · <strong>Өвөрмөц үг:</strong> '+Object.keys(freq).length.toLocaleString()+'</div>'
    + '<div style="font-size:12px;color:var(--ink-40);margin-bottom:10px">Хамгийн их давтагдсан 30 үг (туслах үгсийг гадуурлав):</div>'
    + sorted.map(([w,c])=>{
      const pct = Math.round(c / total * 1000) / 10;
      const isOveruse = c > 20;
      return '<div class="wf-row">'
        +'<div style="flex:1;font-size:13px;'+(isOveruse?'color:#dc2626;font-weight:600':'color:var(--ink-80)')+'">'+w+'</div>'
        +'<div style="width:120px;height:6px;background:var(--ink-08);border-radius:3px;overflow:hidden">'
        +'<div style="height:100%;width:'+Math.min(100, c/sorted[0][1]*100)+'%;background:'+(isOveruse?'#dc2626':'var(--blue)')+';border-radius:3px"></div>'
        +'</div>'
        +'<div style="width:60px;text-align:right;font-size:12px;color:var(--ink-40)">'+c+' ('+pct+'%)</div>'
        +'</div>';
    }).join('');
}

function openWordStats(){
  showWordStats();
  openM('m-wordstats');
}

// ══ DETAILED TEXT STATISTICS ══
function getDetailedStats(){
  const text = getPageContents().map(c=>c.innerText).join('\n');
  const words = (text.match(/\S+/g) || []).length;
  const chars = text.length;
  const charsNoSpace = text.replace(/\s/g,'').length;
  const sentences = (text.match(/[.!?…]+/g) || []).length || (words>0?1:0);
  const paragraphs = text.split(/\n\n+/).filter(p=>p.trim()).length;
  const avgWordsPerSent = sentences ? Math.round(words/sentences) : 0;
  const readMin = Math.ceil(words / 200);
  const speakMin = Math.ceil(words / 130);
  return { words, chars, charsNoSpace, sentences, paragraphs, avgWordsPerSent, readMin, speakMin };
}

function openDetailStats(){
  const s = getDetailedStats();
  const totalAll = chapters.reduce((a,c)=>a+c.words,0);
  document.getElementById('detail-stats-body').innerHTML = 
    statRow('📝 Үг (энэ бүлэг)', s.words.toLocaleString())
    + statRow('📚 Үг (нийт ном)', totalAll.toLocaleString())
    + statRow('🔤 Тэмдэгт (зайтай)', s.chars.toLocaleString())
    + statRow('🔡 Тэмдэгт (зайгүй)', s.charsNoSpace.toLocaleString())
    + statRow('📄 Өгүүлбэр', s.sentences.toLocaleString())
    + statRow('¶ Догол мөр', s.paragraphs.toLocaleString())
    + statRow('📊 Дундаж (үг/өгүүлбэр)', s.avgWordsPerSent)
    + statRow('⏱️ Уншлагын цаг', '~' + s.readMin + ' мин')
    + statRow('🎙️ Чанга уншихад', '~' + s.speakMin + ' мин')
    + statRow('📑 Бүлгийн тоо', chapters.length)
    + statRow('📃 Ойролцоо хуудас (250 үг/х)', '~' + Math.ceil(totalAll/250));
  openM('m-detail-stats');
}
function statRow(label, val){
  return '<div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--ink-04)"><span style="font-size:13px;color:var(--ink-60)">'+label+'</span><span style="font-size:14px;font-weight:600;color:var(--ink)">'+val+'</span></div>';
}

// ══ WRITING STREAK & PROGRESS CHART ══
function recordDailyProgress(){
  const today = new Date().toISOString().slice(0,10);
  let log = JSON.parse(localStorage.getItem(dailyKey()) || '{}');
  const totalNow = chapters.reduce((a,c)=>a+c.words,0);
  log[today] = totalNow;
  localStorage.setItem(dailyKey(), JSON.stringify(log));
}

function getStreak(){
  const log = JSON.parse(localStorage.getItem(dailyKey()) || '{}');
  const days = Object.keys(log).sort();
  let streak = 0;
  let d = new Date();
  for(let i=0;i<365;i++){
    const key = d.toISOString().slice(0,10);
    if(log[key] !== undefined){ streak++; d.setDate(d.getDate()-1); }
    else break;
  }
  return streak;
}

function openProgress(){
  recordDailyProgress();
  const log = JSON.parse(localStorage.getItem(dailyKey()) || '{}');
  const streak = getStreak();
  document.getElementById('streak-num').textContent = streak;
  // Last 14 days bar chart
  const days = [];
  let prevTotal = null;
  for(let i=13;i>=0;i--){
    const d = new Date(); d.setDate(d.getDate()-i);
    const key = d.toISOString().slice(0,10);
    const total = log[key];
    let written = 0;
    if(total !== undefined && prevTotal !== null) written = Math.max(0, total - prevTotal);
    if(total !== undefined) prevTotal = total;
    days.push({date: d.getDate()+'/'+(d.getMonth()+1), written, has: total !== undefined});
  }
  const maxW = Math.max(...days.map(d=>d.written), 100);
  document.getElementById('progress-chart').innerHTML = 
    '<div style="display:flex;align-items:flex-end;gap:4px;height:140px;padding:10px 0">'
    + days.map(d=>{
      const h = d.written>0 ? Math.max(4, d.written/maxW*120) : 2;
      const color = d.written>=500 ? '#22c55e' : d.has ? 'var(--blue)' : 'var(--ink-08)';
      return '<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">'
        +'<div style="font-size:9px;color:var(--ink-40)">'+(d.written||'')+'</div>'
        +'<div style="width:100%;height:'+h+'px;background:'+color+';border-radius:3px 3px 0 0;transition:height .3s" title="'+d.written+' үг"></div>'
        +'<div style="font-size:9px;color:var(--ink-40);transform:rotate(-45deg);white-space:nowrap;margin-top:4px">'+d.date+'</div>'
        +'</div>';
    }).join('')
    + '</div>';
  openM('m-progress');
}

// ══ READING MODE (clean read of whole book) ══
function openReadingMode(){
  if(typeof saveCurrentChapter==='function') saveCurrentChapter();
  const title = bookSettings?.title || 'Миний ном';
  let html = '<div style="text-align:center;margin-bottom:50px"><div style="font-family:var(--serif);font-size:34px;color:var(--ink)">'+esc(title)+'</div><div style="color:var(--ink-40);margin-top:8px">'+esc(bookSettings?.author||'')+'</div></div>';
  window.NBookIO.numberedChapters(chapters).forEach((ch,i)=>{
    html += '<div style="margin-bottom:50px"><h2 style="font-family:var(--serif);font-size:24px;color:var(--ink);margin-bottom:20px">'+esc(ch.heading||'Бүлэг')+'</h2><div style="font-family:var(--body-font);font-size:18px;line-height:1.9;color:var(--ink-80)">'+(ch.content?safeHtml(ch.content):'<p style="color:var(--ink-40)">Хоосон бүлэг</p>')+'</div></div>';
  });
  document.getElementById('reading-content').innerHTML = html;
  hydrateStoredImages(document.getElementById('reading-content'));
  openM('m-reading');
}

// ══ FULLSCREEN ══
function toggleFullscreen(){
  if(!document.fullscreenElement){
    document.documentElement.requestFullscreen?.().catch(()=>{});
    toast('Бүтэн дэлгэц ⛶ (ESC гарах)');
  } else {
    document.exitFullscreen?.();
  }
}
