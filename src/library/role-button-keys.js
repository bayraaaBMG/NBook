// NBook library page script (moved out of library.html unchanged).
// Keyboard activation for card-style role="button" elements.
document.addEventListener('keydown', e=>{
  const t = e.target;
  if((e.key==='Enter'||e.key===' ') && t && t.getAttribute && t.getAttribute('role')==='button' && t.tagName!=='BUTTON'){ e.preventDefault(); t.click(); }
});
