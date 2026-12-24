// Aplica el tema antes del primer pintado. Externo para respetar la CSP.
try {
  if (localStorage.getItem('finalround.theme') === 'light') {
    document.documentElement.dataset.theme = 'light';
  }
} catch {
  // Sin acceso a localStorage: queda el tema oscuro.
}
