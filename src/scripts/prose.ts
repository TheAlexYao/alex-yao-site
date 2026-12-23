// Reading-page helper: a copy button (and language label) on every code block.
const COPY = '<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="9.5" height="9.5" rx="1.6"/><path d="M13 7V4.8A1.3 1.3 0 0 0 11.7 3.5H4.8A1.3 1.3 0 0 0 3.5 4.8v6.9A1.3 1.3 0 0 0 4.8 13H7"/></svg>';

document.querySelectorAll<HTMLPreElement>('.prose pre').forEach((pre) => {
  const wrap = document.createElement('div');
  wrap.className = 'code-block';
  pre.replaceWith(wrap);
  wrap.append(pre);
  const lang = pre.dataset.language;
  if (lang && lang !== 'plaintext' && lang !== 'text') {
    const tag = document.createElement('span');
    tag.className = 'code-lang mono';
    tag.textContent = lang;
    wrap.append(tag);
  }
  if (!navigator.clipboard) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'copy mono';
  button.innerHTML = `${COPY}<span>Copy</span>`;
  button.setAttribute('aria-label', 'Copy code');
  button.addEventListener('click', async () => {
    const label = button.querySelector('span')!;
    try {
      await navigator.clipboard.writeText(pre.innerText.replace(/\n$/, ''));
      label.textContent = 'Copied';
    } catch {
      label.textContent = 'Press ⌘C';
    }
    button.classList.add('done');
    setTimeout(() => {
      label.textContent = 'Copy';
      button.classList.remove('done');
    }, 1800);
  });
  wrap.append(button);
});
