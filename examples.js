// "Train Bot" examples in Supabase (table message_examples, see supabase/message-examples.sql).
// Uses the project's publishable key: it can only add examples and read the active ones.

const MAX_EXAMPLES = 200; // newest first; a few hundred short examples fit in one request

export const examplesConfigured = (s) => !!(s.supabaseUrl && s.supabaseKey);

function endpoint(s, query = "") {
  const base = s.supabaseUrl.trim().replace(/\/+$/, "");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base)) throw new Error("The Supabase URL in Settings should look like https://abcd1234.supabase.co");
  return `${base}/rest/v1/message_examples${query}`;
}
function headers(s, extra = {}) {
  const key = s.supabaseKey.trim();
  // Publishable keys (sb_publishable_…) go in "apikey" only; older anon keys are JWTs and also
  // go in "Authorization".
  return { apikey: key, ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}), ...extra };
}
async function check(res, what) {
  if (res.ok) return;
  const detail = await res.text().catch(() => "");
  if (res.status === 401 || res.status === 403)
    throw new Error(`Supabase refused to ${what} (${res.status}). Ask your manager to check the Supabase key in Settings and that the message_examples table was set up.`);
  if (res.status === 404) throw new Error(`Supabase has no message_examples table yet: run supabase/message-examples.sql first.`);
  throw new Error(`Supabase error ${res.status} while trying to ${what}: ${detail.slice(0, 200)}`);
}

// [{ question, answer }], newest first. [] when Supabase is not set up.
export async function loadExamples(s) {
  if (!examplesConfigured(s)) return [];
  const res = await fetch(endpoint(s, `?select=question,answer&active=eq.true&order=created_at.desc&limit=${MAX_EXAMPLES}`), {
    headers: headers(s),
  });
  await check(res, "read the examples");
  return res.json();
}

export async function saveExample(s, { question, answer, createdBy }) {
  if (!examplesConfigured(s)) throw new Error("Train Bot is not set up yet: ask your manager to add the configuration.");
  const res = await fetch(endpoint(s), {
    method: "POST",
    headers: headers(s, { "Content-Type": "application/json", Prefer: "return=minimal" }),
    body: JSON.stringify({ question, answer, created_by: createdBy || null }),
  });
  await check(res, "save the example");
}
