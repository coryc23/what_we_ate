// =============================================================
// Supabase connection config
// =============================================================
// Same idea as the budget app: paste your Supabase URL and the
// PUBLISHABLE key (NOT the secret key) below.
//
// Both values are SAFE to commit to git — the publishable key
// respects Row Level Security, so without a valid login it can't
// read or write anything.
//
// Where to find them (Phase 1, step 1-5):
//   Supabase dashboard → Project Settings → API Keys
//   - URL: https://<project-id>.supabase.co
//   - Use the "Publishable and secret API keys" tab (NOT Legacy)
//   - Copy the publishable key (starts with sb_publishable_)
// =============================================================

window.SUPABASE_CONFIG = {
  url:             'https://bfsuzzsnifgqhjirhyke.supabase.co',
  publishableKey:  'sb_publishable_cm04RgssTBin-FZsdOUp3Q_TaA5VMXS',

  // ─── User → initial mapping ───
  // The entries table has rating_b / rating_c columns and a
  // logged_by column ('B' or 'C'). The app needs to know which
  // initial corresponds to which Supabase user.
  //
  // Put the email address for each user here exactly as you
  // entered it when creating the account in Authentication.
  // 'name' is just for display ("Logged by Cory"), 'initial' is
  // what gets written to the database.
  users: {
    'cory.clements23@gmail.com':  { initial: 'C', name: 'Cory'    },
    'britt.pete93@gmail.com':    { initial: 'B', name: 'Britt'},
  }
};
