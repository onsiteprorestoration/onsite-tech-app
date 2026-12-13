// Admin actions: list users, invite a technician, turn access off or on.
// Runs on Netlify's server, so the Supabase secret key never reaches a browser.
import { createClient } from '@supabase/supabase-js';

const BAN_FOREVER = '876000h'; // about 100 years

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const siteUrl = process.env.SITE_URL;
  if (!url || !serviceKey || !siteUrl) {
    return json(500, { error: 'Server is not set up yet (missing settings).' });
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Check who is calling, and that they are an active admin.
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Not signed in.' });

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData?.user) return json(401, { error: 'Not signed in.' });
  const caller = userData.user;

  const { data: callerProfile } = await admin
    .from('profiles')
    .select('role, active')
    .eq('id', caller.id)
    .single();
  if (!callerProfile || callerProfile.role !== 'admin' || !callerProfile.active) {
    return json(403, { error: 'Only the admin can do this.' });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'Bad request.' });
  }
  const { action } = body;

  if (action === 'list') {
    const { data, error } = await admin
      .from('profiles')
      .select('id, email, full_name, role, active, created_at')
      .order('created_at', { ascending: true });
    if (error) return json(500, { error: error.message });
    return json(200, { users: data });
  }

  if (action === 'invite') {
    const email = String(body.email || '').trim().toLowerCase();
    const fullName = String(body.fullName || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json(400, { error: 'Enter a valid email address.' });
    }
    const { error } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${siteUrl.replace(/\/$/, '')}/set-password`,
      data: { full_name: fullName },
    });
    if (error) return json(400, { error: error.message });
    return json(200, { ok: true });
  }

  if (action === 'disable' || action === 'enable') {
    const id = String(body.userId || '');
    if (!id) return json(400, { error: 'Missing user.' });
    if (id === caller.id) return json(400, { error: 'You cannot turn off your own access.' });

    const turnOn = action === 'enable';
    const { error: banError } = await admin.auth.admin.updateUserById(id, {
      ban_duration: turnOn ? 'none' : BAN_FOREVER,
    });
    if (banError) return json(400, { error: banError.message });

    const { error: profileError } = await admin
      .from('profiles')
      .update({ active: turnOn })
      .eq('id', id);
    if (profileError) return json(500, { error: profileError.message });

    return json(200, { ok: true });
  }

  return json(400, { error: 'Unknown action.' });
};

export const config = { path: '/api/admin' };
