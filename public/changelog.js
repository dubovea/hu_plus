(() => {
  const dialog = document.querySelector('#changelog-dialog');
  const checkbox = document.querySelector('#changelog-dismiss');
  const history = document.querySelector('#changelog-history');
  const storageKey = 'id6-store.changelog.dismissedVersion';
  const releaseLabel = ({ product, version }) => product ? `${product} ${version}` : version;
  const latestRelease = changelogReleases[0];
  const latestVersion = latestRelease && releaseLabel(latestRelease);
  if (!latestVersion) return;
  let dismissedVersion = '';
  let previousFocus = null;
  try { dismissedVersion = localStorage.getItem(storageKey) || ''; } catch { /* Storage can be unavailable in private/embedded contexts. */ }
  let autoPending = dismissedVersion !== latestVersion;

  function node(tag, text, className) {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    if (className) item.className = className;
    return item;
  }
  for (const release of changelogReleases) {
    const article = node('article', '', 'changelog-release');
    article.dataset.version = release.version;
    const heading = node('div', '', 'changelog-release-heading');
    const title = node('h3', release.product ? releaseLabel(release) : `Версия ${release.version}`);
    const date = node('time', release.dateLabel);
    date.dateTime = release.date;
    heading.append(title, date);
    article.append(heading, node('p', release.title, 'changelog-release-title'));
    for (const group of release.groups) {
      const section = node('section', '', 'changelog-group');
      const list = node('ul');
      for (const entry of group.items) {
        const item = node('li');
        item.append(node('h5', entry.name), node('p', entry.text));
        list.append(item);
      }
      section.append(node('h4', group.title), list);
      article.append(section);
    }
    history.append(article);
  }
  history.append(node('p', 'Номера выпусков в истории могут отличаться от технических версий пакетов.', 'changelog-version-note'));

  function open(trigger) {
    if (dialog.open || document.querySelector('dialog[open]')) return;
    autoPending = false;
    previousFocus = trigger || document.activeElement;
    checkbox.checked = dismissedVersion === latestVersion;
    dialog.showModal();
    history.scrollTop = 0;
  }
  function tryAutoOpen() {
    if (autoPending && !document.querySelector('dialog[open]')) open();
  }
  checkbox.addEventListener('change', () => {
    dismissedVersion = checkbox.checked ? latestVersion : '';
    try {
      if (checkbox.checked) localStorage.setItem(storageKey, latestVersion);
      else localStorage.removeItem(storageKey);
      document.querySelector('#changelog-storage-note').hidden = true;
    } catch {
      document.querySelector('#changelog-storage-note').hidden = false;
    }
  });
  for (const button of document.querySelectorAll('[data-open-changelog]')) button.addEventListener('click', () => open(button));
  for (const id of ['#changelog-close', '#changelog-done']) document.querySelector(id).addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (previousFocus instanceof HTMLElement && previousFocus !== document.body && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    previousFocus = null;
  });
  // A direct plugin URL gets its own dialog first; never stack modal windows.
  for (const other of document.querySelectorAll('dialog')) {
    if (other !== dialog) other.addEventListener('close', () => requestAnimationFrame(tryAutoOpen));
  }
  requestAnimationFrame(tryAutoOpen);
})();
