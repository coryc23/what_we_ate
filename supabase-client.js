// =============================================================
// Supabase client — auth, data loading, writes, realtime sync
// =============================================================
// Same architectural pattern as the budget app:
//   - Signs the user in via an overlay shown before React loads.
//   - Loads all entries from Supabase on startup.
//   - Exposes window.__SupaStore with methods the React app calls
//     on each edit (addEntry, updateEntry, deleteEntry, addPhoto,
//     deletePhoto).
//   - Subscribes to realtime changes from the OTHER user and pushes
//     updates into React via window.__reactBridge.
//   - Keeps a "last edited by Cory just now" indicator updated.
// =============================================================

(() => {
  const cfg = window.SUPABASE_CONFIG;
  if (!cfg || cfg.url.startsWith('PASTE_') || cfg.publishableKey.startsWith('PASTE_')) {
    showFatal(
      'Supabase config missing',
      'Open <code>config.js</code> and paste your Project URL and Publishable key.'
    );
    return;
  }

  const supabase = window.supabase.createClient(cfg.url, cfg.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true }
  });
  window.__supabase = supabase;

  // ---------------------------------------------------------
  // Auth overlay — login UI shown before React loads
  // ---------------------------------------------------------
  const overlay = document.createElement('div');
  overlay.id = 'auth-overlay';
  overlay.innerHTML = `
    <style>
      #auth-overlay {
        position: fixed; inset: 0; z-index: 9999;
        background: #faf7f2;
        display: flex; align-items: center; justify-content: center;
        font-family: 'Inter', -apple-system, system-ui, sans-serif;
        color: #1f1d1a;
      }
      #auth-overlay .card {
        width: min(400px, 92vw);
        background: #ffffff;
        border: 1px solid #e9e2d5;
        border-radius: 16px;
        padding: 36px 32px 28px;
        box-shadow: 0 4px 24px -8px rgba(30, 25, 20, 0.08);
        animation: card-in 0.5s cubic-bezier(0.16, 1, 0.3, 1);
      }
      @keyframes card-in {
        from { opacity: 0; transform: translateY(8px); }
        to   { opacity: 1; transform: translateY(0);   }
      }
      #auth-overlay .brand-row {
        display: flex; align-items: center; gap: 14px;
        margin-bottom: 24px;
      }
      #auth-overlay .brand-mark {
        width: 44px; height: 44px;
        flex-shrink: 0;
        color: #1f1d1a;
        display: block;
      }
      #auth-overlay .brand-mark svg { display: block; }
      #auth-overlay h1 {
        font-family: 'Fraunces', 'Times New Roman', serif;
        font-weight: 400; font-size: 22px; letter-spacing: -0.02em;
        margin: 0 0 2px;
      }
      #auth-overlay .greeting {
        color: #857f74; font-size: 13px; font-style: italic;
        font-family: 'Fraunces', serif;
      }
      #auth-overlay label {
        display: block; font-size: 11px; text-transform: uppercase;
        letter-spacing: 0.08em; color: #857f74; font-weight: 600;
        margin-bottom: 6px; margin-top: 14px;
      }
      #auth-overlay input {
        width: 100%; padding: 11px 13px;
        border: 1px solid #e9e2d5; border-radius: 8px;
        font-size: 14px; font-family: inherit; color: #1f1d1a;
        background: #faf7f2;
        transition: border-color 0.15s, box-shadow 0.15s, background 0.15s;
        box-sizing: border-box;
      }
      #auth-overlay input:focus {
        outline: none; border-color: #1f1d1a; background: #fff;
        box-shadow: 0 0 0 3px rgba(100, 130, 180, 0.15);
      }
      #auth-overlay button {
        width: 100%; padding: 12px 14px; margin-top: 22px;
        border: 0; background: #1f1d1a; color: #faf7f2;
        font-family: inherit; font-size: 14px; font-weight: 500;
        border-radius: 8px; cursor: pointer;
        transition: opacity 0.15s, transform 0.08s;
      }
      #auth-overlay button:hover  { opacity: 0.88; }
      #auth-overlay button:active { transform: translateY(1px); }
      #auth-overlay button:disabled { opacity: 0.5; cursor: default; }
      #auth-overlay .err {
        color: oklch(0.38 0.07 40); background: oklch(0.94 0.04 40);
        padding: 10px 12px; border-radius: 8px; font-size: 13px;
        margin-top: 14px; display: none;
      }
      #auth-overlay .err.show { display: block; }
      #auth-overlay .footnote {
        margin-top: 22px; padding-top: 18px;
        border-top: 1px solid #f0eade;
        font-family: 'Fraunces', serif;
        font-style: italic; font-size: 12px; color: #857f74;
        text-align: center;
      }
      .loading-wrap {
        display: flex; flex-direction: column;
        align-items: center; gap: 12px;
        font-family: 'Fraunces', serif; font-style: italic;
        color: #857f74; font-size: 14px;
      }
      .loading-spinner {
        width: 22px; height: 22px;
        border: 2px solid #e9e2d5;
        border-top-color: #1f1d1a;
        border-radius: 50%;
        animation: spin 0.8s linear infinite;
      }
      @keyframes spin { to { transform: rotate(360deg); } }
    </style>
    <div class="card">
      <div class="brand-row">
        <div class="brand-mark">
          <svg width="44" height="44" viewBox="0 0 32 32" fill="none">
            <path d="M16 14v14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
            <path d="M12 4v6a4 4 0 0 0 8 0V4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            <path d="M14 4v5M18 4v5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            <path d="M16 19c-3-2.5-5-3.5-5-6 0-1.5 1.2-2.5 2.5-2.5 1 0 1.8.5 2.5 1.5.7-1 1.5-1.5 2.5-1.5 1.3 0 2.5 1 2.5 2.5 0 2.5-2 3.5-5 6z" fill="#e35d3a"/>
          </svg>
        </div>
        <div>
          <h1>What we ate</h1>
          <div class="greeting">a household meal log</div>
        </div>
      </div>
      <div id="auth-content"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  function renderLogin() {
    document.getElementById('auth-content').innerHTML = `
      <label for="auth-email">Email</label>
      <input id="auth-email" type="email" autocomplete="email" autocapitalize="none">
      <label for="auth-password">Password</label>
      <input id="auth-password" type="password" autocomplete="current-password">
      <button id="auth-submit">Sign in</button>
      <div class="err" id="auth-err"></div>
      <div class="footnote">For us, by us.</div>
    `;
    const submit = document.getElementById('auth-submit');
    const errBox = document.getElementById('auth-err');
    const emailEl = document.getElementById('auth-email');
    const passEl  = document.getElementById('auth-password');

    async function doSignIn() {
      const email = emailEl.value.trim();
      const password = passEl.value;
      if (!email || !password) {
        errBox.textContent = 'Email and password are required.';
        errBox.classList.add('show');
        return;
      }
      submit.disabled = true;
      submit.textContent = 'Signing in…';
      errBox.classList.remove('show');
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        errBox.textContent = error.message || 'Sign-in failed.';
        errBox.classList.add('show');
        submit.disabled = false;
        submit.textContent = 'Sign in';
      }
      // On success, onAuthStateChange handler takes over.
    }

    submit.addEventListener('click', doSignIn);
    [emailEl, passEl].forEach(el => {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') doSignIn();
      });
    });
    setTimeout(() => emailEl.focus(), 100);
  }

  function renderLoading(message) {
    document.getElementById('auth-content').innerHTML = `
      <div class="loading-wrap">
        <div class="loading-spinner"></div>
        <div>${message || 'Loading your meals…'}</div>
      </div>
    `;
  }

  function showOverlay()  { overlay.style.display = 'flex'; }
  function hideOverlay()  { overlay.style.display = 'none'; }

  // ---------------------------------------------------------
  // Bootstrap — check session, sign in, load data
  // ---------------------------------------------------------
  const cache = {
    entries: [],
    entriesById: {}
  };
  let pendingEvents = [];
  let isReady = false;

  init();

  async function init() {
    renderLoading('Checking session…');

    const { data: { session } } = await supabase.auth.getSession();
    if (session) {
      await onSignedIn(session);
    } else {
      renderLogin();
    }

    supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) {
        onSignedIn(session);
      } else if (event === 'SIGNED_OUT') {
        // Reload to clear React state cleanly
        location.reload();
      }
    });
  }

  let bootstrapped = false;

  async function onSignedIn(session) {
    // Supabase fires SIGNED_IN not just on explicit sign-in but also on
    // token refresh (which happens automatically when the tab refocuses
    // after being backgrounded). We only want to load data and set up
    // the realtime channel ONCE per page load — otherwise we end up
    // creating a duplicate channel subscription, which throws
    // "cannot add postgres_changes callbacks after subscribe()".
    // SIGNED_OUT triggers a full page reload, so we don't need to
    // handle account-switching here.
    if (bootstrapped) return;
    bootstrapped = true;

    renderLoading('Loading your meals…');

    const email = session.user.email;
    const userMeta = (cfg.users || {})[email] || {};
    const initial = userMeta.initial || email[0].toUpperCase();
    const displayName = userMeta.name || email.split('@')[0];

    // Sanity check: warn (don't block) if email isn't in config.users
    if (!userMeta.initial) {
      console.warn(
        '[supabase-client] Signed-in email "' + email + '" is not listed ' +
        'in config.users. Defaulting initial to "' + initial + '". Add an ' +
        'entry to config.users so ratings/logged_by columns are correct.'
      );
    }

    window.__currentUser = {
      id: session.user.id,
      email,
      initial,         // 'B' or 'C' — used for ratings + logged_by
      displayName
    };

    try {
      cache.entries = await SupaStore.loadAllEntries();
      cache.entriesById = Object.fromEntries(
        cache.entries.map(e => [e.id, e])
      );

      // Hand the data to the React app
      hideOverlay();
      isReady = true;
      window.__bootstrap?.(cache.entries, window.__currentUser);

      // Flush any realtime events that fired during loading
      while (pendingEvents.length) {
        const { handler, row } = pendingEvents.shift();
        handler(row);
      }

      setupRealtime();
    } catch (err) {
      console.error('Bootstrap failed:', err);
      showFatal('Failed to load entries', err.message || String(err));
    }
  }

  // ---------------------------------------------------------
  // SupaStore — methods called by the React app
  // ---------------------------------------------------------
  const SupaStore = {

    // ---- Reads ----

    async loadAllEntries() {
      const { data, error } = await supabase
        .from('entries')
        .select('*')
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },

    // ---- Writes: entries ----

    async addEntry(entryInput) {
      // entryInput is the React-side shape; we map to DB columns.
      // logged_by defaults to current user's initial.
      const u = window.__currentUser;
      const row = {
        entry_date:  entryInput.entry_date,
        title:       entryInput.title,
        subtitle:    entryInput.subtitle || null,
        where_kind:  entryInput.where_kind,
        cook:        entryInput.cook,
        venue:       entryInput.venue || null,
        rating_b:    entryInput.rating_b ?? null,
        rating_c:    entryInput.rating_c ?? null,
        tags:        entryInput.tags || [],
        again:       !!entryInput.again,
        starred:     !!entryInput.starred,
        time_taken:  entryInput.time_taken || null,
        photo_paths: [],   // photos are added separately
        note:        entryInput.note || null,
        afterword:   entryInput.afterword || null,
        source_url:  entryInput.source_url || null,
        logged_by:   entryInput.logged_by || u.initial,
      };
      const { data, error } = await supabase
        .from('entries')
        .insert(row)
        .select()
        .single();
      if (error) throw error;
      // Cache the row + remember our own write so the realtime echo
      // doesn't double-add it.
      cache.entries.unshift(data);
      cache.entriesById[data.id] = data;
      markRecentlyWritten('entry:' + data.id);
      bumpLastEdited();
      window.__reactBridge?.onEntryInserted?.(data);
      return data;
    },

    async updateEntry(id, patch) {
      // Whitelist allowed columns to avoid accidental writes.
      const allowed = [
        'entry_date','title','subtitle','where_kind','cook','venue',
        'rating_b','rating_c','tags','again','starred','time_taken',
        'note','afterword','source_url','logged_by'
      ];
      const cleanPatch = {};
      for (const k of allowed) if (k in patch) cleanPatch[k] = patch[k];

      const { data, error } = await supabase
        .from('entries')
        .update(cleanPatch)
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;
      cache.entriesById[id] = data;
      const idx = cache.entries.findIndex(e => e.id === id);
      if (idx >= 0) cache.entries[idx] = data;
      markRecentlyWritten('entry:' + id);
      bumpLastEdited();
      window.__reactBridge?.onEntryUpdated?.(data);
      return data;
    },

    async deleteEntry(id) {
      // Best-effort cleanup of the entry's photos from storage first.
      const existing = cache.entriesById[id];
      if (existing?.photo_paths?.length) {
        const { error: delErr } = await supabase.storage
          .from('meal-photos')
          .remove(existing.photo_paths);
        if (delErr) console.warn('Photo cleanup failed (continuing):', delErr);
      }
      const { error } = await supabase
        .from('entries')
        .delete()
        .eq('id', id);
      if (error) throw error;
      delete cache.entriesById[id];
      cache.entries = cache.entries.filter(e => e.id !== id);
      markRecentlyWritten('entry-del:' + id);
      bumpLastEdited();
      window.__reactBridge?.onEntryDeleted?.(id);
    },

    // ---- Photos ----

    // Add a photo to an entry's photo_paths array. The blob should
    // be a pre-compressed JPEG (the React side handles resizing
    // before calling this — see the helper in index.html).
    async addPhotoToEntry({ entryId, blob }) {
      // Build a unique storage path under the entry's "folder"
      const ts = Date.now();
      const path = 'entries/' + entryId + '/' + ts + '.jpg';

      const { error: upErr } = await supabase.storage
        .from('meal-photos')
        .upload(path, blob, {
          contentType: 'image/jpeg',
          upsert: false,
          cacheControl: '3600'
        });
      if (upErr) throw upErr;

      // Read current photo_paths so we append rather than overwrite
      const { data: row, error: selErr } = await supabase
        .from('entries')
        .select('photo_paths')
        .eq('id', entryId)
        .single();
      if (selErr) {
        // If the row read fails, try to clean up the orphaned file
        await supabase.storage.from('meal-photos').remove([path]).catch(() => {});
        throw selErr;
      }

      const newPaths = [...(row.photo_paths || []), path];
      const { data: updated, error: updErr } = await supabase
        .from('entries')
        .update({ photo_paths: newPaths })
        .eq('id', entryId)
        .select()
        .single();
      if (updErr) {
        await supabase.storage.from('meal-photos').remove([path]).catch(() => {});
        throw updErr;
      }
      cache.entriesById[entryId] = updated;
      const idx = cache.entries.findIndex(e => e.id === entryId);
      if (idx >= 0) cache.entries[idx] = updated;
      markRecentlyWritten('entry:' + entryId);
      bumpLastEdited();
      window.__reactBridge?.onEntryUpdated?.(updated);
      return path;
    },

    // Remove a photo by its storage path. Deletes from storage AND
    // removes the path from the entry's photo_paths array.
    async removePhotoFromEntry({ entryId, path }) {
      // Delete from storage first; if it's already gone, that's fine.
      const { error: delErr } = await supabase.storage
        .from('meal-photos')
        .remove([path]);
      if (delErr) console.warn('Storage delete failed (continuing):', delErr);

      const { data: row, error: selErr } = await supabase
        .from('entries')
        .select('photo_paths')
        .eq('id', entryId)
        .single();
      if (selErr) throw selErr;

      const newPaths = (row.photo_paths || []).filter(p => p !== path);
      const { data: updated, error: updErr } = await supabase
        .from('entries')
        .update({ photo_paths: newPaths })
        .eq('id', entryId)
        .select()
        .single();
      if (updErr) throw updErr;
      cache.entriesById[entryId] = updated;
      const idx = cache.entries.findIndex(e => e.id === entryId);
      if (idx >= 0) cache.entries[idx] = updated;
      markRecentlyWritten('entry:' + entryId);
      bumpLastEdited();
      window.__reactBridge?.onEntryUpdated?.(updated);
    },

    // Get a public URL for a photo storage path. Returns null for
    // empty/missing paths so the UI can render gracefully.
    getPhotoUrl(path) {
      if (!path) return null;
      const { data } = supabase.storage
        .from('meal-photos')
        .getPublicUrl(path);
      return data?.publicUrl || null;
    },

    // ---- Auth ----

    async signOut() {
      await supabase.auth.signOut();
      // onAuthStateChange handler triggers location.reload()
    }
  };
  window.__SupaStore = SupaStore;

  // ---------------------------------------------------------
  // Last-edited-by indicator
  // ---------------------------------------------------------
  let lastEditedAt = null;
  let lastEditedBy = null;
  const lastEditedListeners = new Set();

  function bumpLastEdited(by) {
    lastEditedAt = new Date();
    lastEditedBy = by || window.__currentUser?.displayName || 'someone';
    emitLastEdited();
  }

  function emitLastEdited() {
    const state = { at: lastEditedAt, by: lastEditedBy };
    for (const fn of lastEditedListeners) fn(state);
  }

  window.__subscribeLastEdited = (fn) => {
    lastEditedListeners.add(fn);
    fn({ at: lastEditedAt, by: lastEditedBy });
    return () => lastEditedListeners.delete(fn);
  };

  // Re-emit every 30s so "just now" → "1 min ago" → "5 min ago"
  // updates without anyone having to make an edit.
  setInterval(() => { if (lastEditedAt) emitLastEdited(); }, 30_000);

  // ---------------------------------------------------------
  // Realtime sync — incremental updates from the OTHER user
  // ---------------------------------------------------------
  // Every write this tab makes also produces an INSERT/UPDATE/DELETE
  // event that comes back through the subscription. We don't want to
  // double-apply our own writes, so we tag each one in a small
  // recent-writes set and skip events that match.
  const recentWrites = new Map();   // key → timestamp
  const RECENT_WRITE_TTL_MS = 5_000;

  function markRecentlyWritten(key) {
    recentWrites.set(key, Date.now());
    // Lazy cleanup
    for (const [k, t] of recentWrites) {
      if (Date.now() - t > RECENT_WRITE_TTL_MS) recentWrites.delete(k);
    }
  }

  function wasRecentlyWritten(key) {
    const t = recentWrites.get(key);
    if (!t) return false;
    if (Date.now() - t > RECENT_WRITE_TTL_MS) {
      recentWrites.delete(key);
      return false;
    }
    return true;
  }

  function queueOrRun(handler, row) {
    if (isReady) handler(row);
    else pendingEvents.push({ handler, row });
  }

  function setupRealtime() {
    const channel = supabase.channel('whatweate-app')
      .on('postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'entries' },
          (payload) => queueOrRun(handleEntryInsert, payload.new))
      .on('postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'entries' },
          (payload) => queueOrRun(handleEntryUpdate, payload.new))
      .on('postgres_changes',
          { event: 'DELETE', schema: 'public', table: 'entries' },
          (payload) => queueOrRun(handleEntryDelete, payload.old))
      .subscribe();
    window.__realtimeChannel = channel;
  }

  function handleEntryInsert(row) {
    if (wasRecentlyWritten('entry:' + row.id)) return;
    cache.entriesById[row.id] = row;
    cache.entries.unshift(row);
    cache.entries.sort(sortByDateDesc);
    window.__reactBridge?.onEntryInserted?.(row);
    bumpLastEdited(displayNameForRow(row, 'logged_by'));
  }

  function handleEntryUpdate(row) {
    if (wasRecentlyWritten('entry:' + row.id)) return;
    cache.entriesById[row.id] = row;
    const idx = cache.entries.findIndex(e => e.id === row.id);
    if (idx >= 0) cache.entries[idx] = row;
    else { cache.entries.unshift(row); cache.entries.sort(sortByDateDesc); }
    window.__reactBridge?.onEntryUpdated?.(row);
    bumpLastEdited(displayNameForRow(row, 'logged_by'));
  }

  function handleEntryDelete(row) {
    if (wasRecentlyWritten('entry-del:' + row.id)) return;
    delete cache.entriesById[row.id];
    cache.entries = cache.entries.filter(e => e.id !== row.id);
    window.__reactBridge?.onEntryDeleted?.(row.id);
    bumpLastEdited();
  }

  function sortByDateDesc(a, b) {
    if (a.entry_date !== b.entry_date) return a.entry_date < b.entry_date ? 1 : -1;
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
    return 0;
  }

  function displayNameForRow(row, initialField) {
    const init = row[initialField];
    const matchEntry = Object.entries(cfg.users || {})
      .find(([_, u]) => u.initial === init);
    return matchEntry?.[1]?.name || init;
  }

  // ---------------------------------------------------------
  // Fatal error overlay — shown on unrecoverable startup errors
  // ---------------------------------------------------------
  function showFatal(title, message) {
    const div = document.createElement('div');
    div.style.cssText = `
      position: fixed; inset: 0; z-index: 99999;
      background: #faf7f2; color: #1f1d1a;
      display: flex; align-items: center; justify-content: center;
      font-family: 'Inter', system-ui, sans-serif; padding: 20px;
    `;
    div.innerHTML = `
      <div style="max-width: 480px; background: #fff; border: 1px solid #e9e2d5;
                  border-radius: 12px; padding: 28px;">
        <h1 style="font-family: 'Fraunces', serif; font-weight: 400;
                   font-size: 22px; margin: 0 0 12px;">${escapeHtml(title)}</h1>
        <div style="color: #6b665d; font-size: 14px; line-height: 1.55;">
          ${message}
        </div>
      </div>
    `;
    document.body.appendChild(div);
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
})();
