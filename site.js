// Viji's Beauty Salon: small, dependency-free scripts.
// Bookings are confirmed on submit and sent to the salon's booking API, which alerts and emails the owner.
const BOOKING_API = 'https://api.vijisbeautysalon.com/api/book';
const CONTACT_API = 'https://api.vijisbeautysalon.com/api/contact';

// Mobile menu
const menuBtn = document.querySelector('.menu');
const nav = document.getElementById('nav');
if (menuBtn && nav) {
  const setOpen = open => {
    nav.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  menuBtn.addEventListener('click', () => setOpen(!nav.classList.contains('is-open')));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
  nav.addEventListener('click', e => { if (e.target.closest('a')) setOpen(false); });
}

document.querySelectorAll('[data-year]').forEach(el => { el.textContent = new Date().getFullYear(); });

// ---- helpers shared by the booking and contact forms
const digits = v => v.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
const prettyPhone = v => { const d = digits(v); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : v; };
const flag = (form, name, bad) => {
  const field = form.querySelector(`[data-err="${name}"]`)?.closest('.field');
  if (field) field.classList.toggle('invalid', bad);
  return bad;
};
const todayLA = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date()); // YYYY-MM-DD
const nowMinutesLA = () => {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date());
  return +p.find(x => x.type === 'hour').value * 60 + +p.find(x => x.type === 'minute').value;
};

// ---- Booking
const book = document.getElementById('book-form');
if (book) {
  const date = document.getElementById('f-date');
  const time = document.getElementById('f-time');
  const slots = [...time.querySelectorAll('input')];
  const service = document.getElementById('f-service');
  const confirm = document.getElementById('confirm');
  const minDate = todayLA();
  date.min = minDate;
  const max = new Date(); max.setDate(max.getDate() + 90);
  date.max = max.toISOString().slice(0, 10);

  // Preselect a service from ?service=slug (links on the services page and blog)
  const wanted = new URLSearchParams(location.search).get('service');
  if (wanted && service.querySelector(`option[value="${CSS.escape(wanted)}"]`)) service.value = wanted;

  // Hide times that have already passed today
  const refreshTimes = () => {
    const isToday = date.value === minDate;
    const now = nowMinutesLA();
    slots.forEach(o => {
      const [h, m] = o.value.split(':').map(Number);
      o.disabled = isToday && h * 60 + m <= now + 30;
      if (o.disabled) o.checked = false;
      o.closest('.slot').hidden = o.disabled;
    });
    time.querySelectorAll('.slot-part').forEach(p => { p.hidden = !p.querySelector('input:not(:disabled)'); });
    document.getElementById('no-times').hidden = slots.some(o => !o.disabled);
  };
  date.addEventListener('change', refreshTimes);

  const label = sel => sel.selectedOptions[0]?.textContent.trim() || '';
  const niceDate = v => new Date(`${v}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  book.addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(book);
    refreshTimes();
    const bad = [
      flag(book, 'service', !f.get('service')),
      flag(book, 'date', !f.get('date') || f.get('date') < minDate),
      flag(book, 'time', !f.get('time')),
      flag(book, 'name', String(f.get('name')).trim().length < 2),
      flag(book, 'phone', digits(String(f.get('phone'))).length !== 10),
    ];
    if (bad.some(Boolean)) {
      book.querySelector('.invalid input:not(:disabled), .invalid select')?.focus();
      return;
    }
    const req = {
      service: label(service), date: niceDate(f.get('date')), time: slots.find(o => o.checked).dataset.label,
      name: String(f.get('name')).trim(), phone: prettyPhone(String(f.get('phone'))), notes: String(f.get('notes') || '').trim(),
    };
    const btn = document.getElementById('book-submit');
    const err = document.getElementById('book-error');
    err.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Sending…';
    fetch(BOOKING_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...req, service: req.service.replace(' · ', ' - '), turnstileToken: f.get('cf-turnstile-response') || '' }),
    })
      .then(r => r.json().then(body => ({ ok: r.ok, body })))
      .then(({ ok, body }) => {
        if (!ok) throw new Error(body.error || 'Something went wrong.');
        const summary = document.getElementById('summary');
        summary.innerHTML = '';
        [['Service', req.service], ['When', `${req.date}, ${req.time}`], ['Name', req.name], ['Phone', req.phone], ...(req.notes ? [['Notes', req.notes]] : [])]
          .forEach(([k, v]) => {
            const row = document.createElement('div');
            const dt = document.createElement('dt'); dt.textContent = k;
            const dd = document.createElement('dd'); dd.textContent = v;
            row.append(dt, dd);
            summary.append(row);
          });
        try { localStorage.setItem('vijis-last-booking', JSON.stringify({ ...req, savedAt: new Date().toISOString() })); } catch (_) { /* storage may be blocked */ }
        book.hidden = true;
        confirm.hidden = false;
        confirm.focus();
        confirm.scrollIntoView({ block: 'start' });
      })
      .catch(e => {
        err.textContent = `${e.message} You can also call us at (408) 255-4800.`;
        err.hidden = false;
        window.turnstile?.reset();
      })
      .finally(() => { btn.disabled = false; btn.textContent = 'Book appointment'; });
  });

  book.addEventListener('input', e => e.target.closest('.field')?.classList.remove('invalid'));
}

// ---- Contact form (sent straight to the salon through the booking API)
const msg = document.getElementById('msg-form');
if (msg) {
  msg.addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(msg);
    const bad = [
      flag(msg, 'name', String(f.get('name')).trim().length < 2),
      flag(msg, 'phone', digits(String(f.get('phone'))).length !== 10),
      flag(msg, 'message', String(f.get('message')).trim().length < 3),
    ];
    if (bad.some(Boolean)) { msg.querySelector('.invalid input, .invalid textarea')?.focus(); return; }
    const btn = document.getElementById('msg-submit');
    const err = document.getElementById('msg-error');
    err.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Sending…';
    fetch(CONTACT_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: String(f.get('name')).trim(), phone: prettyPhone(String(f.get('phone'))),
        message: String(f.get('message')).trim(), turnstileToken: f.get('cf-turnstile-response') || '',
      }),
    })
      .then(r => r.json().then(body => ({ ok: r.ok, body })))
      .then(({ ok, body }) => {
        if (!ok) throw new Error(body.error || 'Something went wrong.');
        msg.reset();
        btn.hidden = true;
        const done = document.getElementById('msg-done');
        done.hidden = false;
        done.focus();
      })
      .catch(e => {
        err.textContent = `${e.message} You can also call us at (408) 255-4800.`;
        err.hidden = false;
        window.turnstile?.reset();
      })
      .finally(() => { btn.disabled = false; btn.textContent = 'Send message'; });
  });
  msg.addEventListener('input', e => e.target.closest('.field')?.classList.remove('invalid'));
}

// ---- Gallery filters
const tiles = document.getElementById('tiles');
if (tiles) {
  const empty = document.getElementById('empty');
  document.querySelectorAll('.filter').forEach(btn => btn.addEventListener('click', () => {
    const key = btn.dataset.filter;
    document.querySelectorAll('.filter').forEach(b => { const on = b === btn; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
    let shown = 0;
    tiles.querySelectorAll('.tile').forEach(t => {
      const show = key === 'all' || t.dataset.tags.split(' ').includes(key);
      t.hidden = !show; shown += show;
    });
    empty.hidden = shown > 0;
  }));
}
