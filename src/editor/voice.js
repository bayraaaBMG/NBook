// NBook editor — voice typing (Web Speech API).
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

function initVoice(){ const b=document.getElementById('voiceBtn'); if(b) b.hidden=!SpeechRec; }
function updateVoiceBtn(){ const b=document.getElementById('voiceBtn'); if(!b) return; b.setAttribute('aria-pressed', voiceOn?'true':'false'); b.classList.toggle('is-recording', voiceOn); b.title=voiceOn?'Дуугаар бичихийг зогсоох':'Дуугаар бичих (монгол)'; }
function insertDictated(text){
  const ed=document.getElementById('editor');
  const sel=getSelection();
  if(!sel.rangeCount || !ed.contains(sel.anchorNode)){
    const last=getPageContents().slice(-1)[0]; if(!last) return;
    const r=document.createRange(); r.selectNodeContents(last); r.collapse(false); sel.removeAllRanges(); sel.addRange(r);
  }
  const r=sel.getRangeAt(0); let prev='';
  if(r.startContainer.nodeType===3) prev=r.startContainer.nodeValue.slice(0, r.startOffset).slice(-1);
  const t=text.trim(); if(!t) return;
  document.execCommand('insertText', false, (prev && !/\s/.test(prev) ? ' ' : '')+t);
}
function toggleVoice(){
  if(!SpeechRec){ toast('Энэ browser дуугаар бичихийг дэмжихгүй байна'); return; }
  if(voiceOn){ try{ voiceRec.stop(); }catch(e){} return; }
  if(!localStorage.getItem('nbook_voice_ok')){
    if(!confirm('Дуугаар бичих үед таны яриаг browser өөрийн яриа таних үйлчилгээгээр (Chrome, Edge дээр Google, Microsoft; Safari дээр Apple) текст болгоно. NBook дуу хадгалахгүй. Үргэлжлүүлэх үү?')) return;
    localStorage.setItem('nbook_voice_ok','1');
  }
  const r=new SpeechRec();
  r.lang='mn-MN'; r.continuous=true; r.interimResults=false;
  r.onresult=e=>{ for(let i=e.resultIndex;i<e.results.length;i++) if(e.results[i].isFinal) insertDictated(e.results[i][0].transcript); };
  r.onerror=e=>{
    const m={'not-allowed':'Микрофоны зөвшөөрөл олгогдоогүй байна','service-not-allowed':'Энэ browser дуугаар бичихийг зөвшөөрөхгүй байна','language-not-supported':'Энэ browser монгол яриа танихгүй байна','no-speech':'Яриа сонсогдсонгүй','audio-capture':'Микрофон олдсонгүй','network':'Яриа таних үйлчилгээнд холбогдож чадсангүй'};
    if(e.error!=='aborted') toast(m[e.error]||'Дуугаар бичихэд алдаа гарлаа');
  };
  r.onend=()=>{ voiceOn=false; updateVoiceBtn(); };
  try{ r.start(); }catch(e){ toast('Дуугаар бичих эхэлсэнгүй'); return; }
  voiceRec=r; voiceOn=true; updateVoiceBtn();
  toast('Ярина уу. Зогсоохдоо микрофоныг дахин дарна.');
}
