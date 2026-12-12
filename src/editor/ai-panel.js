// NBook editor — AI panel (api/ai/complete).
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// ══ AI PANEL ══
// ══ SMART AI ENGINE ══
function getEditorContext(){
  const title = document.getElementById('chapterTitleInput')?.value || '';
  const text = getPageContents().map(c=>c.innerText).join('\n');
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lastPara = text.trim().split('\n').filter(s=>s.trim()).slice(-1)[0] || '';
  const genre = (typeof bookSettings !== 'undefined') ? bookSettings.genre : 'Роман';
  const bookTitle = (typeof bookSettings !== 'undefined') ? bookSettings.title : 'Миний ном';
  return { title, text, words, lastPara, genre, bookTitle, wordCount: words.length };
}

// ── TYPING ANIMATION ──
function typeText(element, text, speed=18){
  element.textContent = '';
  let i = 0;
  const lines = text.split('\n');
  let lineIdx = 0;
  let charIdx = 0;

  const tick = ()=>{
    if(lineIdx >= lines.length){ 
      aiTyping = false; 
      return; 
    }
    const line = lines[lineIdx];
    if(charIdx < line.length){
      element.textContent += line[charIdx];
      charIdx++;
      // Speed up for non-letter chars
      const delay = /[✦📊💡🔍•\n]/.test(line[charIdx-1]) ? 2 : speed;
      setTimeout(tick, delay);
    } else {
      element.textContent += '\n';
      lineIdx++; charIdx=0;
      setTimeout(tick, 30);
    }
    const msgs = document.getElementById('aiMsgs');
    if(msgs) msgs.scrollTop = msgs.scrollHeight;
  };
  tick();
}

function addUserMsg(txt){
  const msgs = document.getElementById('aiMsgs');
  if(!msgs) return;
  const div = document.createElement('div');
  div.className = 'ai-msg ai-msg-user';
  div.textContent = txt;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

function showAiTyping(){
  const msgs = document.getElementById('aiMsgs');
  if(!msgs) return null;
  const typingDiv = document.createElement('div');
  typingDiv.className = 'ai-msg ai-msg-ai ai-typing';
  typingDiv.innerHTML = '<span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span>';
  msgs.appendChild(typingDiv);
  msgs.scrollTop = msgs.scrollHeight;
  aiTyping = true;
  return typingDiv;
}
// Reveals a REAL response (already fetched) with a typewriter effect, plus Insert/Copy
// actions — the wait happened in runAIQuery() while showAiTyping()'s dots were visible, so
// this runs immediately with no artificial delay.
function addAiMsg(txt){
  const msgs = document.getElementById('aiMsgs');
  if(!msgs) return;
  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:6px';
  const responseDiv = document.createElement('div');
  responseDiv.className = 'ai-msg ai-msg-ai';
  wrap.appendChild(responseDiv);
  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;gap:4px;align-self:flex-start;padding-left:4px';
  const insertBtn = document.createElement('button');
  insertBtn.textContent = '↓ Editor-т нэм';
  insertBtn.style.cssText = 'padding:4px 9px;background:var(--blue);border:none;color:#fff;border-radius:5px;font-size:10px;cursor:pointer;font-family:var(--sans);font-weight:500';
  insertBtn.onclick = ()=>insertAiTextToEditor(txt);
  const copyBtn = document.createElement('button');
  copyBtn.textContent = '⎘ Хуулах';
  copyBtn.style.cssText = 'padding:4px 9px;background:var(--ink-08);border:1px solid var(--border);color:var(--ink-60);border-radius:5px;font-size:10px;cursor:pointer;font-family:var(--sans)';
  copyBtn.onclick = ()=>{ navigator.clipboard.writeText(txt).then(()=>toast('Хуулагдлаа ✓')); };
  actions.appendChild(insertBtn);
  actions.appendChild(copyBtn);
  wrap.appendChild(actions);
  msgs.appendChild(wrap);
  msgs.scrollTop = msgs.scrollHeight;
  typeText(responseDiv, txt, 10);
}
function addAiErrorMsg(text){
  const msgs = document.getElementById('aiMsgs');
  if(!msgs) return;
  aiTyping = false;
  const div = document.createElement('div');
  div.className = 'ai-msg ai-msg-ai';
  div.style.color = '#dc2626';
  div.textContent = text;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

// Real Claude completion (api/ai/complete.js) — no fake/canned responses. If ANTHROPIC_API_KEY
// isn't configured yet on Vercel, this reports that clearly instead of pretending to work.
async function runAIQuery(prompt){
  const typingDiv = showAiTyping();
  try{
    if(!window.NBookAI) throw new Error('AI модуль ачаалагдсангүй. Хуудсаа дахин ачаална уу.');
    const ctx = getEditorContext();
    const context = `Ном: ${ctx.bookTitle} (${ctx.genre}) — Бүлэг: "${ctx.title}". Одоогийн бичсэн эцсийн хэсэг: ${ctx.lastPara || '(бүлэг хоосон байна)'}`;
    const responseText = await window.NBookAI.chat(prompt, context);
    typingDiv?.remove();
    addAiMsg(responseText);
  }catch(err){
    typingDiv?.remove();
    console.error('NBook: AI chat failed —', err);
    const msg = (err && err.notConfigured)
      ? 'AI туслах одоогоор идэвхгүй байна. Бусад бүх боломж хэвийн ажиллана.'
      : '⚠ Алдаа гарлаа: ' + (err && err.message ? err.message : 'тодорхойгүй алдаа');
    addAiErrorMsg(msg);
  }
}

function askAI(prompt){
  addUserMsg(prompt);
  runAIQuery(prompt);
}

function sendAI(){
  const inp = document.getElementById('aiInput');
  if(!inp) return;
  const txt = inp.value.trim();
  if(!txt || aiTyping) return;
  addUserMsg(txt);
  inp.value='';
  runAIQuery(txt);
}

