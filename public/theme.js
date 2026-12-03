(() => {
  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  const storageKey = 'id6-store-theme';
  let choice;

  try {
    const stored = localStorage.getItem(storageKey);
    if (stored === 'light' || stored === 'dark') choice = stored;
  } catch {
    // Theme switching still works when storage is unavailable.
  }

  function applyTheme() {
    const theme = choice ?? document.documentElement.dataset.defaultTheme ?? (systemTheme.matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#141416' : '#f8f5f0';
    const toggle = document.querySelector('#theme-toggle');
    if (toggle) toggle.setAttribute('aria-pressed', String(theme === 'dark'));
  }

  applyTheme();
  systemTheme.addEventListener('change', applyTheme);
  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.querySelector('#theme-toggle');
    applyTheme();
    toggle.hidden = false;
    toggle.addEventListener('click', () => {
      choice = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      try {
        localStorage.setItem(storageKey, choice);
      } catch {
        // The current page keeps the selected theme.
      }
    });
  });
})();
