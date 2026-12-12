// NBook editor — appearance and base typography.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// Base ("Normal style") typography — per-book page size/margins/line-height/paragraph-gap
// live in pageSetup (Firestore-backed, see the PAGE SYSTEM block above); this is only the
// device-local default font before any per-selection toolbar formatting is applied.
function applyEditorPrefs(){
  applyPageGeometry();
  quickReflowFrom(0);
  scheduleFullReflow();
}

function openAppearance(){
  document.getElementById('ap-fontsize').value = editorPrefs.fontSize;
  document.getElementById('ap-fontsize-val').textContent = editorPrefs.fontSize + 'px';
  document.getElementById('ap-font').value = editorPrefs.fontFamily;
  openM('m-appearance');
}

function updatePref(key, val, label, suffix){
  editorPrefs[key] = val;
  localStorage.setItem('nbook_prefs', JSON.stringify(editorPrefs));
  applyEditorPrefs();
  if(label) document.getElementById(label).textContent = val + (suffix||'');
}

