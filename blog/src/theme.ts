// The button that switches theme. The layout's inline script sets the theme before first paint.
declare global {
  interface Window { setTheme(next?: 'light' | 'dark'): void }
}

const root = document.documentElement;

document.getElementById('theme-toggle')?.addEventListener('click', () => {
  // Every colour changes at once.
  root.dataset.still = '';
  window.setTheme(root.classList.contains('dark-mode') ? 'light' : 'dark');
  requestAnimationFrame(() => requestAnimationFrame(() => delete root.dataset.still));
});

// A page from the back button, or one open in another tab, follows too.
addEventListener('pageshow', () => window.setTheme());
addEventListener('storage', (event) => event.key === 'theme' && window.setTheme());

export {};
