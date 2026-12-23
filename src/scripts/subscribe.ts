// Inline signup boxes: post JSON to the list Worker and report the result in
// place. Without JavaScript the form posts normally and the Worker answers
// with its own page.

const DEFAULT_ERROR = 'Something went wrong. Try again in a minute.';

interface Reply {
  ok?: boolean;
  status?: string;
  message?: string;
  error?: string;
}

function wire(form: HTMLFormElement) {
  const status = form.querySelector<HTMLElement>('[data-subscribe-status]');
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const input = form.querySelector<HTMLInputElement>('input[name="email"]');
  if (!status || !button || !input) return;

  const show = (text: string, state: 'busy' | 'done' | 'error') => {
    status.textContent = text;
    form.dataset.state = state;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (form.dataset.state === 'busy') return;
    if (!input.checkValidity()) {
      input.reportValidity();
      return;
    }
    const data = new FormData(form);
    const field = (name: string) => {
      const value = data.get(name);
      return typeof value === 'string' && value.trim() ? value.trim() : undefined;
    };
    const payload = {
      email: field('email'),
      source: field('source'),
      tag: field('tag'),
      company: typeof data.get('company') === 'string' ? (data.get('company') as string) : '',
    };

    button.disabled = true;
    show('Sending...', 'busy');
    try {
      const res = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => ({}))) as Reply;
      if (res.ok && body.ok) {
        show(body.message ?? 'Check your inbox to confirm your email.', 'done');
        form.reset();
      } else if (res.status === 429) {
        show('Too many tries. Wait a few minutes and try again.', 'error');
      } else {
        show(body.error ?? DEFAULT_ERROR, 'error');
      }
    } catch {
      show('Could not reach the list right now. Try again in a minute.', 'error');
    } finally {
      button.disabled = false;
    }
  });
}

document.querySelectorAll<HTMLFormElement>('form[data-subscribe]').forEach(wire);
