// Footer copyright year (shared by every page with a .foot-year element).
document.querySelectorAll('.foot-year').forEach((e) => { e.textContent = new Date().getFullYear(); });
