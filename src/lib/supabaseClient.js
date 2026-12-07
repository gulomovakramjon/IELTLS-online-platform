import { createClient } from '@supabase/supabase-js';

// Only the Project URL and the publishable/anon key belong in the browser.
// NEVER put the service_role / secret key in client code.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Copy .env.example to .env and fill them in.'
  );
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

/** Current session, or null if signed out. */
export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}

/** Profile row (id, full_name, role, target_band, exam_type) of the signed-in user, or null. */
export async function getMyProfile() {
  const session = await getSession();
  if (!session) return null;

  const fetchRow = async () => {
    const res = await supabase
      .from('profiles')
      .select('id, full_name, email, role, target_band, exam_type, is_suspended, avatar_url, teacher_permissions, practice_seconds')
      .eq('id', session.user.id)
      .maybeSingle();
    if (res.error && /(avatar_url|teacher_permissions|practice_seconds)/i.test(res.error.message || '')) {
      return supabase
        .from('profiles')
        .select('id, full_name, email, role, target_band, exam_type, is_suspended')
        .eq('id', session.user.id)
        .maybeSingle();
    }
    return res;
  };

  let { data, error } = await fetchRow();
  if (error) throw error;

  // For brand-new Google OAuth / signup users, upsert idempotently on id so no duplicates ever form
  if (!data) {
    const meta = session.user.user_metadata || {};
    const fallbackName = meta.full_name || meta.name || session.user.email?.split('@')[0] || 'Candidate';
    await supabase.from('profiles').upsert(
      { id: session.user.id, full_name: fallbackName, email: (session.user.email || '').toLowerCase() || null },
      { onConflict: 'id', ignoreDuplicates: true }
    );
    const retry = await fetchRow();
    if (retry.error) throw retry.error;
    data = retry.data;
  }

  if (!data) {
    // Fallback profile object if trigger has not yet populated
    const meta = session.user.user_metadata || {};
    return {
      id: session.user.id,
      full_name: meta.full_name || meta.name || session.user.email?.split('@')[0] || 'Candidate',
      role: 'student',
      target_band: 7.5,
      exam_type: 'academic',
      is_suspended: false,
    };
  }
  return data;
}

/** Short-lived signed URL for a private storage object (audio, charts, recordings). */
export async function getSignedUrl(bucket, path, expiresInSeconds = 3600) {
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, expiresInSeconds);
  if (error) throw error;
  return data.signedUrl;
}
