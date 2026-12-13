import './style.css';
import { supabase, isConfigured } from './supabase.js';

const app = document.getElementById('app');
let profile = null;

// ---------- helpers ----------
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

function go(path) {
  if (location.pathname !== path) history.pushState({}, '', path);
  route();
}

function message(text, kind = 'error') {
  const box = document.getElementById('msg');
  if (!box) return;
  box.className = `msg ${kind}`;
  box.textContent = text;
}

function shell(inner, { nav = false } = {}) {
  const adminLink = profile?.role === 'admin' ? '<a href="/admin" data-link>Team</a>' : '';
  app.innerHTML = `
    <header class="top">
      <a href="/" data-link class="brand">OnSite Tech</a>
      ${nav ? `<nav>${adminLink}<button id="signout" class="link">Sign out</button></nav>` : ''}
    </header>
    <main class="card">${inner}</main>`;
  app.querySelectorAll('[data-link]').forEach((a) =>
    a.addEventListener('click', (e) => { e.preventDefault(); go(a.getAttribute('href')); })
  );
  document.getElementById('signout')?.addEventListener('click', async () => {
    await supabase.auth.signOut();
    profile = null;
    go('/login');
  });
}

async function loadProfile() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from('profiles')
    .select('id, email, full_name, role, active')
    .eq('id', user.id)
    .single();
  return data;
}

// ---------- pages ----------
function loginPage(notice) {
  shell(`
    <h1>Sign in</h1>
    <p class="muted">Access is by invitation only.</p>
    <div id="msg" class="msg"></div>
    <form id="f">
      <label>Email<input name="email" type="email" autocomplete="username" required /></label>
      <label>Password<input name="password" type="password" autocomplete="current-password" required /></label>
      <button type="submit">Sign in</button>
    </form>
    <p><a href="/forgot" data-link>Forgot your password?</a></p>`);
  if (notice) message(notice.text, notice.kind);
  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const { error } = await supabase.auth.signInWithPassword({
      email: fd.get('email').trim(),
      password: fd.get('password'),
    });
    if (error) {
      message(/banned/i.test(error.message)
        ? 'Your access has been turned off. Contact the office.'
        : 'Wrong email or password.');
      return;
    }
    go('/');
  });
}

function forgotPage() {
  shell(`
    <h1>Reset password</h1>
    <p class="muted">Enter your email. If you have an account, we'll send a reset link.</p>
    <div id="msg" class="msg"></div>
    <form id="f">
      <label>Email<input name="email" type="email" autocomplete="username" required /></label>
      <button type="submit">Send reset link</button>
    </form>
    <p><a href="/login" data-link>Back to sign in</a></p>`);
  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = new FormData(e.target).get('email').trim();
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${location.origin}/set-password`,
    });
    // Same message either way, so the form doesn't reveal who has an account.
    message('If that email has an account, a reset link is on its way.', 'ok');
  });
}

async function setPasswordPage() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    return loginPage({ text: 'That link has expired or was already used. Ask for a new one.', kind: 'error' });
  }
  shell(`
    <h1>Set your password</h1>
    <p class="muted">Signed in as ${esc(session.user.email)}</p>
    <div id="msg" class="msg"></div>
    <form id="f">
      <label>New password<input name="p1" type="password" autocomplete="new-password" minlength="10" required /></label>
      <label>Type it again<input name="p2" type="password" autocomplete="new-password" minlength="10" required /></label>
      <button type="submit">Save password</button>
    </form>
    <p class="muted small">At least 10 characters.</p>`);
  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    if (fd.get('p1') !== fd.get('p2')) return message('The two passwords do not match.');
    const { error } = await supabase.auth.updateUser({ password: fd.get('p1') });
    if (error) return message(error.message);
    go('/');
  });
}

function homePage() {
  const name = profile.full_name || profile.email;
  shell(`
    <h1>Welcome, ${esc(name)}</h1>
    <p class="muted">You're signed in as a ${esc(profile.role)}.</p>
    <p>App features will appear here as they are built.</p>`, { nav: true });
}

async function callAdmin(payload) {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch('/api/admin', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session?.access_token || ''}`,
    },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Something went wrong.');
  return body;
}

async function adminPage() {
  if (profile.role !== 'admin') return go('/');
  shell(`
    <h1>Team</h1>
    <div id="msg" class="msg"></div>
    <h2>Invite a technician</h2>
    <form id="f">
      <label>Full name<input name="fullName" required /></label>
      <label>Email<input name="email" type="email" required /></label>
      <button type="submit">Send invite</button>
    </form>
    <h2>People with access</h2>
    <div id="list"><p class="muted">Loading…</p></div>`, { nav: true });

  async function refresh() {
    const list = document.getElementById('list');
    try {
      const { users } = await callAdmin({ action: 'list' });
      list.innerHTML = users.map((u) => `
        <div class="row">
          <div>
            <strong>${esc(u.full_name || u.email)}</strong>
            <div class="muted small">${esc(u.email)} · ${esc(u.role)}</div>
          </div>
          ${u.id === profile.id ? '<span class="tag">You</span>' : `
            <button class="${u.active ? 'danger' : ''}" data-id="${esc(u.id)}" data-action="${u.active ? 'disable' : 'enable'}">
              ${u.active ? 'Turn off access' : 'Turn access back on'}
            </button>`}
        </div>`).join('');
      list.querySelectorAll('button[data-id]').forEach((b) =>
        b.addEventListener('click', async () => {
          if (b.dataset.action === 'disable' && !confirm('Turn off this person\'s access now?')) return;
          b.disabled = true;
          try {
            await callAdmin({ action: b.dataset.action, userId: b.dataset.id });
            message(b.dataset.action === 'disable' ? 'Access turned off.' : 'Access turned back on.', 'ok');
          } catch (err) { message(err.message); }
          refresh();
        })
      );
    } catch (err) {
      list.innerHTML = '';
      message(err.message);
    }
  }

  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    try {
      await callAdmin({ action: 'invite', email: fd.get('email'), fullName: fd.get('fullName') });
      message(`Invite sent to ${fd.get('email')}.`, 'ok');
      e.target.reset();
      refresh();
    } catch (err) { message(err.message); }
    btn.disabled = false;
  });

  refresh();
}

// ---------- router ----------
async function route() {
  if (!isConfigured) {
    shell('<h1>Setup needed</h1><p>The app is not connected to Supabase yet.</p>');
    return;
  }
  const path = location.pathname;

  if (path === '/forgot') return forgotPage();
  if (path === '/set-password') return setPasswordPage();

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return loginPage();

  profile = await loadProfile();
  if (!profile || !profile.active) {
    await supabase.auth.signOut();
    profile = null;
    return loginPage({ text: 'Your access has been turned off. Contact the office.', kind: 'error' });
  }

  if (path === '/admin') return adminPage();
  if (path !== '/') history.replaceState({}, '', '/');
  return homePage();
}

window.addEventListener('popstate', route);

if (supabase) {
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') go('/set-password');
  });
}

route();
