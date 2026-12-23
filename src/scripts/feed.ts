// Filter pills and search for the writing feed. Without JavaScript the full
// list shows and the controls stay hidden (see html.js in global.css).
function setup(feed: HTMLElement) {
  const pills = [...feed.querySelectorAll<HTMLButtonElement>('[data-filter]')];
  const input = feed.querySelector<HTMLInputElement>('[data-search]');
  const clear = feed.querySelector<HTMLButtonElement>('[data-search-clear]');
  const hint = feed.querySelector<HTMLElement>('[data-search-hint]');
  const rows = [...feed.querySelectorAll<HTMLElement>('li[data-filters]')];
  const empty = feed.querySelector<HTMLElement>('[data-empty]');
  const emptyQuery = feed.querySelector<HTMLElement>('[data-empty-query]');
  const status = feed.querySelector<HTMLElement>('[data-feed-status]');
  const reset = feed.querySelector<HTMLButtonElement>('[data-reset]');
  if (!input) return;

  const known = new Set(pills.map((pill) => pill.dataset.filter));
  const params = new URLSearchParams(location.search);
  let filter = params.get('topic') ?? 'all';
  if (!known.has(filter)) filter = 'all';
  input.value = params.get('q') ?? '';

  function apply(updateUrl = true) {
    const words = input!.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const row of rows) {
      const inFilter = filter === 'all' || (row.dataset.filters ?? '').split(' ').includes(filter);
      const text = row.dataset.search ?? '';
      const visible = inFilter && words.every((word) => text.includes(word));
      row.hidden = !visible;
      if (visible) shown++;
    }
    for (const pill of pills) pill.setAttribute('aria-pressed', String(pill.dataset.filter === filter));
    const hasQuery = input!.value.length > 0;
    if (clear) clear.hidden = !hasQuery;
    if (hint) hint.hidden = hasQuery;
    if (empty) empty.hidden = shown > 0;
    if (emptyQuery) {
      const label = pills.find((pill) => pill.dataset.filter === filter)?.firstChild?.textContent?.trim();
      emptyQuery.textContent = [hasQuery ? `"${input!.value.trim()}"` : '', filter !== 'all' && label ? `in ${label}` : '']
        .filter(Boolean)
        .join(' ');
    }
    if (status) status.textContent = `${shown} ${shown === 1 ? 'piece' : 'pieces'} shown`;
    if (updateUrl) {
      const url = new URL(location.href);
      if (filter === 'all') url.searchParams.delete('topic');
      else url.searchParams.set('topic', filter);
      if (hasQuery) url.searchParams.set('q', input!.value.trim());
      else url.searchParams.delete('q');
      history.replaceState(history.state, '', url);
    }
  }

  pills.forEach((pill) =>
    pill.addEventListener('click', () => {
      filter = pill.dataset.filter ?? 'all';
      apply();
    }),
  );
  input.addEventListener('input', () => apply());
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      input.value = '';
      apply();
      input.blur();
    }
  });
  clear?.addEventListener('click', () => {
    input.value = '';
    apply();
    input.focus();
  });
  reset?.addEventListener('click', () => {
    input.value = '';
    filter = 'all';
    apply();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName))) return;
    event.preventDefault();
    input.focus();
    input.select();
  });

  apply(false);
}

document.querySelectorAll<HTMLElement>('[data-feed]').forEach(setup);
