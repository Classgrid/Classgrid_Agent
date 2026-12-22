// One-off deletion of the 67 agent reviews explicitly approved by the owner.
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env'), quiet: true });
const { createClient } = require('@supabase/supabase-js');

async function main() {
  const url = process.env.SUPABASE_CHAT_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_CHAT_KEY;
  if (!url || !key) throw new Error('Missing Supabase URL or service key');
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data: rows, error: readError, count } = await db.from('ai_agent_reviews')
    .select('id', { count: 'exact' }).limit(68);
  if (readError) throw readError;
  console.log(`Current reviews: ${count}`);
  if (count !== 67 || rows.length !== 67) throw new Error('Review count differs from the 67 approved; nothing deleted');
  const ids = rows.map(row => row.id);
  const { data: deleted, error: deleteError } = await db.from('ai_agent_reviews')
    .delete().in('id', ids).select('id');
  if (deleteError) throw deleteError;
  const { count: remaining, error: countError } = await db.from('ai_agent_reviews')
    .select('id', { count: 'exact', head: true });
  if (countError) throw countError;
  console.log(`Deleted: ${deleted.length}; remaining: ${remaining}`);
  if (deleted.length !== 67 || remaining !== 0) process.exitCode = 1;
}
main().catch(error => { console.error('Deletion failed:', error.message || error); process.exitCode = 1; });
