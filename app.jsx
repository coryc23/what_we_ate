// =============================================================
// app.jsx — Main React app for "What we ate"
// =============================================================
// Loaded as <script type="text/babel"> so we can use JSX without
// a build step (same pattern as the budget app).
//
// Window globals this script depends on (set by supabase-client.js):
//   window.__currentUser            { id, email, initial, displayName }
//   window.__SupaStore              CRUD methods, photo upload/delete, getPhotoUrl, signOut
//   window.__bootstrap(entries, user)   Called once on initial load
//   window.__reactBridge            Hooked here so realtime events update React state
//   window.__subscribeLastEdited(fn)    Pubsub for "last edited by X just now"
// =============================================================

const { useState, useEffect, useMemo, useRef, useCallback } = React;

// ═════════════════════════════════════════════════════════════
// ICONS — minimal stroke set
// ═════════════════════════════════════════════════════════════
const Icon = ({ size = 18, color = 'currentColor', stroke = 1.6, children }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
       stroke={color} strokeWidth={stroke}
       strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
const IconHome     = (p) => <Icon {...p}><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/></Icon>;
const IconImage    = (p) => <Icon {...p}><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 16l-5-5-9 9"/></Icon>;
const IconCalendar = (p) => <Icon {...p}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M8 3v4M16 3v4"/></Icon>;
const IconSearch   = (p) => <Icon {...p}><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></Icon>;
const IconPlus     = (p) => <Icon {...p}><path d="M12 5v14M5 12h14"/></Icon>;
const IconClose    = (p) => <Icon {...p}><path d="M6 6l12 12M6 18L18 6"/></Icon>;
const IconChevL    = (p) => <Icon {...p}><path d="M15 6l-6 6 6 6"/></Icon>;
const IconBookmark = (p) => <Icon {...p}><path d="M6 3h12v18l-6-4-6 4z"/></Icon>;
const IconMore     = (p) => <Icon {...p}><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></Icon>;
const IconCamera   = (p) => <Icon {...p}><path d="M3 7h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13" r="4"/></Icon>;
const IconTrash    = (p) => <Icon {...p}><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></Icon>;
const IconEdit     = (p) => <Icon {...p}><path d="M4 20h4l11-11-4-4L4 16v4z"/><path d="M14 5l4 4"/></Icon>;
const IconLink     = (p) => <Icon {...p}><path d="M10 14a4 4 0 015.66 0l3-3a4 4 0 10-5.66-5.66L11 7"/><path d="M14 10a4 4 0 01-5.66 0l-3 3a4 4 0 105.66 5.66L13 17"/></Icon>;

const IconStar = ({ filled = false, size = 14, color = 'currentColor', stroke = 1.6 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24"
       fill={filled ? color : 'none'} stroke={color}
       strokeWidth={stroke} strokeLinejoin="round">
    <path d="M12 3l2.6 6.2 6.7.5-5.1 4.4 1.6 6.6L12 17.3l-5.8 3.4 1.6-6.6L2.7 9.7l6.7-.5L12 3z"/>
  </svg>
);

// ═════════════════════════════════════════════════════════════
// HELPERS — date formatting, image compression, escaping
// ═════════════════════════════════════════════════════════════
function todayISO() {
  const d = new Date();
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

function parseISODateLocal(iso) {
  // Avoid timezone surprises — always parse as local noon
  if (!iso) return null;
  return new Date(iso + 'T12:00:00');
}

function formatShort(iso) {
  const d = parseISODateLocal(iso);
  if (!d) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
function formatLong(iso) {
  const d = parseISODateLocal(iso);
  if (!d) return '';
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}
function formatMonthHeader(iso) {
  const d = parseISODateLocal(iso);
  if (!d) return '';
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}
function monthKey(iso) {
  return iso.slice(0, 7); // 'YYYY-MM'
}
function relativeTime(date) {
  if (!date) return '';
  const secs = Math.floor((Date.now() - date.getTime()) / 1000);
  if (secs < 10)   return 'just now';
  if (secs < 60)   return secs + ' sec ago';
  const mins = Math.floor(secs / 60);
  if (mins < 60)   return mins + ' min ago';
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)    return hrs + ' hr ago';
  const days = Math.floor(hrs / 24);
  return days + ' day' + (days === 1 ? '' : 's') + ' ago';
}

// Compress an image File to a JPEG Blob suitable for upload.
// Resizes so the longest edge is at most maxEdge; quality ~0.82.
// Returns { blob, dataUrl } so we can preview without re-reading.
async function compressImage(file, maxEdge = 1400, quality = 0.82) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload  = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload  = () => resolve(i);
    i.onerror = () => reject(new Error('Could not decode image'));
    i.src = dataUrl;
  });

  // Compute target dimensions
  const longEdge = Math.max(img.width, img.height);
  const scale = longEdge > maxEdge ? maxEdge / longEdge : 1;
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(b => b ? resolve(b) : reject(new Error('Compression failed')),
      'image/jpeg', quality);
  });
  // Use compressed JPEG dataURL for stable preview
  const previewUrl = canvas.toDataURL('image/jpeg', quality);
  return { blob, dataUrl: previewUrl };
}

// ═════════════════════════════════════════════════════════════
// STARS — display + picker
// ═════════════════════════════════════════════════════════════
function Stars({ n = 0, size = 12, color = 'var(--mn-accent)' }) {
  return (
    <span style={{ display: 'inline-flex', gap: 1 }}>
      {[1,2,3,4,5].map(i => (
        <IconStar key={i} filled={i <= n} size={size} color={color} stroke={1.6} />
      ))}
    </span>
  );
}

function StarPicker({ value = 0, onChange, color = 'var(--mn-accent)', size = 22 }) {
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      {[1,2,3,4,5].map(n => (
        <button key={n} onClick={() => onChange(n === value ? 0 : n)} className="tap"
                aria-label={`Rate ${n} stars`}
                style={{ padding: 2 }}>
          <IconStar filled={n <= value} size={size}
                    color={n <= value ? color : 'var(--mn-rule)'} stroke={1.6} />
        </button>
      ))}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
// SEGMENTED CONTROL
// ═════════════════════════════════════════════════════════════
function Seg({ value, onChange, options }) {
  return (
    <div style={{
      display: 'flex',
      background: 'var(--mn-bg)',
      border: '1px solid var(--mn-rule)',
      borderRadius: 6,
      padding: 2, gap: 2,
    }}>
      {options.map(o => {
        const active = value === o.v;
        return (
          <button key={o.v} onClick={() => onChange(o.v)} className="tap" style={{
            flex: 1, padding: '7px 10px', borderRadius: 5,
            background: active ? 'var(--mn-panel)' : 'transparent',
            boxShadow: active ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
            color: active ? 'var(--mn-ink)' : 'var(--mn-ink-mute)',
            fontFamily: 'Geist, sans-serif', fontSize: 13,
            fontWeight: active ? 500 : 400,
          }}>{o.l}</button>
        );
      })}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
// SIDEBAR / TOP NAV
// ═════════════════════════════════════════════════════════════
function Sidebar({ view, setView, onAdd, entries, mobile, currentUser, onSignOut }) {
  const counts = useMemo(() => {
    const c = { all: entries.length, starred: 0, home: 0, out: 0 };
    for (const e of entries) {
      if (e.starred) c.starred++;
      if (e.where_kind === 'home') c.home++;
      else if (e.where_kind === 'out') c.out++;
    }
    return c;
  }, [entries]);

  // Top tags — derived from data (top 6 by count)
  const tagDots = ['#e35d3a','#dba23c','#c2477a','#5d8a3d','#2563eb','#7a5cd6'];
  const topTags = useMemo(() => {
    const counts = {};
    for (const e of entries) for (const t of (e.tags || [])) counts[t] = (counts[t] || 0) + 1;
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([l, count], i) => ({ l, count, dot: tagDots[i % tagDots.length] }));
  }, [entries]);

  const groups = [
    { label: 'Journal', items: [
      { k: 'log', l: 'Log', I: IconHome, count: counts.all },
      { k: 'gallery', l: 'Gallery', I: IconImage },
      { k: 'calendar', l: 'Calendar', I: IconCalendar },
    ]},
    { label: 'Filter', items: [
      { k: 'starred', l: 'Starred', I: () => <IconStar filled={true} size={15} color="currentColor" />, count: counts.starred },
      { k: 'home', l: 'Home cooked', count: counts.home },
      { k: 'out', l: 'Eaten out', count: counts.out },
    ]},
  ];

  if (mobile) {
    // Mobile: just the brand row at top. Bottom nav lives elsewhere.
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '12px 16px', borderBottom: '1px solid var(--mn-rule)',
        background: 'var(--mn-bg)', position: 'sticky', top: 0, zIndex: 8,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <BrandMark />
          <div>
            <div style={{ fontFamily: 'Geist, sans-serif', fontSize: 14, fontWeight: 600,
                          letterSpacing: '-0.01em', lineHeight: 1.1 }}>What we ate</div>
            <div style={{ fontFamily: 'Geist Mono, monospace', fontSize: 10,
                          color: 'var(--mn-ink-mute)', letterSpacing: '0.04em', marginTop: 1 }}>
              britt + cory
            </div>
          </div>
        </div>
        <button className="tap" onClick={onAdd} aria-label="New entry" style={{
          padding: '7px 11px', background: 'var(--mn-ink)', color: 'var(--mn-bg)',
          borderRadius: 6, display: 'flex', alignItems: 'center', gap: 5,
          fontFamily: 'Geist, sans-serif', fontSize: 12, fontWeight: 500,
        }}>
          <IconPlus size={13} stroke={2.4} color="currentColor" /> New
        </button>
      </div>
    );
  }

  return (
    <aside style={{
      width: 248, flexShrink: 0,
      background: 'var(--mn-bg)',
      borderRight: '1px solid var(--mn-rule)',
      padding: '20px 0',
      display: 'flex', flexDirection: 'column',
      height: '100vh', position: 'sticky', top: 0,
      overflowY: 'auto',
    }}>
      <div style={{ padding: '0 18px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <BrandMark />
          <div>
            <div style={{ fontFamily: 'Geist, sans-serif', fontSize: 14, fontWeight: 600,
                          letterSpacing: '-0.01em', lineHeight: 1.1 }}>What we ate</div>
            <div style={{ fontFamily: 'Geist Mono, monospace', fontSize: 10,
                          color: 'var(--mn-ink-mute)', letterSpacing: '0.04em', marginTop: 1 }}>
              britt + cory
            </div>
          </div>
        </div>
      </div>

      <div style={{ padding: '0 12px 12px' }}>
        <button className="tap" onClick={onAdd} style={{
          width: '100%', padding: '8px 10px',
          background: 'var(--mn-ink)', color: 'var(--mn-bg)',
          borderRadius: 6,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          fontFamily: 'Geist, sans-serif', fontSize: 13, fontWeight: 500,
        }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <IconPlus size={14} stroke={2.4} color="currentColor" />
            New entry
          </span>
        </button>
      </div>

      {groups.map((g, gi) => (
        <div key={gi} style={{ padding: '6px 8px 4px' }}>
          <div className="smallcap" style={{
            color: 'var(--mn-ink-mute)', padding: '6px 12px 4px', fontSize: 10,
            letterSpacing: '0.08em',
          }}>{g.label}</div>
          {g.items.map(it => {
            const active = view === it.k;
            return (
              <button key={it.k} onClick={() => setView(it.k)} className="tap" style={{
                width: '100%', padding: '6px 12px', borderRadius: 5,
                display: 'flex', alignItems: 'center', gap: 9,
                background: active ? 'var(--mn-hover)' : 'transparent',
                color: 'var(--mn-ink)',
                fontFamily: 'Geist, sans-serif', fontSize: 13, fontWeight: active ? 500 : 400,
              }}>
                {it.I ? <it.I size={15} stroke={1.6} color={active ? 'var(--mn-accent)' : 'var(--mn-ink-soft)'} /> : <span style={{ width: 15 }} />}
                <span style={{ flex: 1, textAlign: 'left' }}>{it.l}</span>
                {it.count != null && (
                  <span style={{ fontFamily: 'Geist Mono, monospace', fontSize: 11, color: 'var(--mn-ink-mute)' }}>
                    {it.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}

      {topTags.length > 0 && (
        <div style={{ padding: '12px 12px 4px' }}>
          <div className="smallcap" style={{
            color: 'var(--mn-ink-mute)', padding: '6px 8px 4px', fontSize: 10,
            letterSpacing: '0.08em',
          }}>Tags</div>
          {topTags.map(t => (
            <div key={t.l} style={{
              padding: '5px 8px', borderRadius: 5,
              display: 'flex', alignItems: 'center', gap: 9,
              color: 'var(--mn-ink)',
              fontFamily: 'Geist, sans-serif', fontSize: 13,
            }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: t.dot }} />
              <span style={{ flex: 1, textAlign: 'left' }}>{t.l}</span>
              <span style={{ fontFamily: 'Geist Mono, monospace', fontSize: 11, color: 'var(--mn-ink-mute)' }}>
                {t.count}
              </span>
            </div>
          ))}
        </div>
      )}

      <div style={{ flex: 1 }} />

      <UserFooter currentUser={currentUser} onSignOut={onSignOut} />
    </aside>
  );
}

function BrandMark({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none"
         style={{ color: 'var(--mn-ink)', display: 'block' }}>
      <path d="M16 14v14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/>
      <path d="M12 4v6a4 4 0 0 0 8 0V4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M14 4v5M18 4v5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M16 19c-3-2.5-5-3.5-5-6 0-1.5 1.2-2.5 2.5-2.5 1 0 1.8.5 2.5 1.5.7-1 1.5-1.5 2.5-1.5 1.3 0 2.5 1 2.5 2.5 0 2.5-2 3.5-5 6z"
            fill="var(--mn-accent)"/>
    </svg>
  );
}

function UserFooter({ currentUser, onSignOut }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{
      padding: '12px 18px', borderTop: '1px solid var(--mn-rule)',
      display: 'flex', alignItems: 'center', gap: 10, position: 'relative',
    }}>
      <span className={`avatar ${currentUser.initial === 'B' ? 'B' : 'C'}`}
            style={{ width: 24, height: 24, fontSize: 10 }}>
        {currentUser.initial}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: 'Geist, sans-serif', fontSize: 12, fontWeight: 500,
                      lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden',
                      textOverflow: 'ellipsis' }}>
          {currentUser.displayName}
        </div>
        <div style={{ fontFamily: 'Geist Mono, monospace', fontSize: 10,
                      color: 'var(--mn-ink-mute)' }}>signed in</div>
      </div>
      <button className="tap" onClick={() => setOpen(!open)} style={{ color: 'var(--mn-ink-mute)' }}>
        <IconMore size={16} />
      </button>
      {open && (
        <div style={{
          position: 'absolute', bottom: 'calc(100% + 4px)', right: 14, left: 14,
          background: 'var(--mn-panel)', border: '1px solid var(--mn-rule)',
          borderRadius: 6, padding: 4,
          boxShadow: '0 4px 16px -4px rgba(0,0,0,0.15)', zIndex: 10,
        }}>
          <button className="tap" onClick={onSignOut} style={{
            width: '100%', padding: '8px 10px', borderRadius: 4,
            textAlign: 'left',
            fontFamily: 'Geist, sans-serif', fontSize: 13, color: 'var(--mn-ink)',
          }}>Sign out</button>
        </div>
      )}
    </div>
  );
}

// Mobile bottom navigation
function MobileBottomNav({ view, setView, onAdd, onSignOut, currentUser }) {
  const items = [
    { k: 'log',      l: 'Log',      I: IconHome },
    { k: 'gallery',  l: 'Gallery',  I: IconImage },
    { k: '__add',    l: 'New',      I: IconPlus, primary: true },
    { k: 'calendar', l: 'Calendar', I: IconCalendar },
    { k: '__menu',   l: 'You',      I: () => null, isUser: true },
  ];
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      <nav style={{
        position: 'fixed', left: 0, right: 0, bottom: 0,
        background: 'var(--mn-panel)',
        borderTop: '1px solid var(--mn-rule)',
        paddingBottom: 'env(safe-area-inset-bottom, 0)',
        display: 'flex', justifyContent: 'space-around',
        zIndex: 50,
      }}>
        {items.map(it => {
          const active = view === it.k;
          return (
            <button key={it.k} className="tap" onClick={() => {
              if (it.k === '__add')   onAdd();
              else if (it.k === '__menu') setMenuOpen(true);
              else                    setView(it.k);
            }} style={{
              flex: 1, padding: '10px 4px 8px',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
              color: active ? 'var(--mn-accent)' : 'var(--mn-ink-mute)',
            }}>
              {it.primary ? (
                <span style={{
                  width: 36, height: 36, borderRadius: 18,
                  background: 'var(--mn-ink)', color: 'var(--mn-bg)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <IconPlus size={18} stroke={2.4} color="currentColor" />
                </span>
              ) : it.isUser ? (
                <span className={`avatar ${currentUser.initial === 'B' ? 'B' : 'C'}`}
                      style={{ width: 22, height: 22, fontSize: 9 }}>
                  {currentUser.initial}
                </span>
              ) : (
                <it.I size={20} color="currentColor" stroke={1.7} />
              )}
              <span style={{
                fontFamily: 'Geist, sans-serif', fontSize: 10,
                fontWeight: active ? 600 : 500, letterSpacing: '0.01em',
              }}>{it.l}</span>
            </button>
          );
        })}
      </nav>

      {menuOpen && (
        <div onClick={() => setMenuOpen(false)} style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
          zIndex: 100, display: 'flex', alignItems: 'flex-end',
        }}>
          <div onClick={e => e.stopPropagation()} style={{
            background: 'var(--mn-panel)',
            width: '100%', borderRadius: '16px 16px 0 0',
            padding: '20px 18px calc(20px + env(safe-area-inset-bottom))',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <span className={`avatar ${currentUser.initial === 'B' ? 'B' : 'C'}`}
                    style={{ width: 36, height: 36, fontSize: 14 }}>
                {currentUser.initial}
              </span>
              <div>
                <div style={{ fontFamily: 'Geist, sans-serif', fontSize: 14, fontWeight: 600 }}>
                  {currentUser.displayName}
                </div>
                <div style={{ fontFamily: 'Geist Mono, monospace', fontSize: 11,
                              color: 'var(--mn-ink-mute)' }}>{currentUser.email}</div>
              </div>
            </div>
            <button className="tap" onClick={() => { setMenuOpen(false); onSignOut(); }} style={{
              width: '100%', padding: '12px',
              border: '1px solid var(--mn-rule)', borderRadius: 6,
              fontFamily: 'Geist, sans-serif', fontSize: 14, color: 'var(--mn-ink)',
              background: 'var(--mn-bg)',
            }}>Sign out</button>
          </div>
        </div>
      )}
    </>
  );
}

// ═════════════════════════════════════════════════════════════
// FEED — log view
// ═════════════════════════════════════════════════════════════
function Feed({ entries, onEntryClick, mobile, lastEdited, viewTitle, viewSubtitle }) {
  const grouped = useMemo(() => {
    const groups = {};
    for (const e of entries) {
      const k = monthKey(e.entry_date);
      if (!groups[k]) groups[k] = [];
      groups[k].push(e);
    }
    return Object.entries(groups).sort((a, b) => a[0] < b[0] ? 1 : -1);
  }, [entries]);

  return (
    <div className="scroll-y" style={{ flex: 1, background: 'var(--mn-panel)' }}>
      <header style={{
        padding: mobile ? '14px 16px 12px' : '20px 28px 16px',
        borderBottom: '1px solid var(--mn-rule)',
        background: 'var(--mn-panel)',
        position: 'sticky', top: mobile ? 60 : 0, zIndex: 5,
      }}>
        <h1 style={{
          margin: 0, fontFamily: 'Geist, sans-serif',
          fontSize: mobile ? 22 : 28, fontWeight: 600, letterSpacing: '-0.02em',
          color: 'var(--mn-ink)',
        }}>{viewTitle}</h1>
        <p style={{ margin: '3px 0 0', fontFamily: 'Geist, sans-serif',
                    fontSize: 13, color: 'var(--mn-ink-mute)' }}>
          <span style={{ fontFamily: 'Geist Mono, monospace', color: 'var(--mn-ink)', fontWeight: 500 }}>
            {entries.length}
          </span>
          {' '}{viewSubtitle}
          {lastEdited?.at && (
            <>
              {' · '}
              <span className="serif-italic">last edit by {lastEdited.by} {relativeTime(lastEdited.at)}</span>
            </>
          )}
        </p>
      </header>

      {entries.length === 0 ? (
        <EmptyState mobile={mobile} />
      ) : (
        grouped.map(([mk, list]) => (
          <section key={mk}>
            <div style={{
              padding: mobile ? '14px 16px 8px' : '20px 28px 8px',
              fontFamily: 'Geist Mono, monospace', fontSize: 11,
              color: 'var(--mn-ink-mute)', letterSpacing: '0.08em',
              textTransform: 'uppercase',
              borderBottom: '1px solid var(--mn-rule)',
            }}>
              {formatMonthHeader(mk + '-15')}
              {' · '}
              <span style={{ color: 'var(--mn-ink-soft)' }}>{list.length}</span>
            </div>
            {list.map(e => (
              <EntryRow key={e.id} entry={e} mobile={mobile}
                        onClick={() => onEntryClick(e.id)} />
            ))}
          </section>
        ))
      )}
    </div>
  );
}

function EmptyState({ mobile }) {
  return (
    <div style={{
      padding: mobile ? '60px 24px' : '80px 32px',
      textAlign: 'center',
      color: 'var(--mn-ink-mute)',
    }}>
      <div className="serif-italic" style={{ fontSize: 22, color: 'var(--mn-ink-soft)', marginBottom: 8 }}>
        Nothing logged yet.
      </div>
      <div style={{ fontFamily: 'Geist, sans-serif', fontSize: 14 }}>
        Tap <strong style={{ color: 'var(--mn-ink)' }}>New entry</strong> to log your first meal.
      </div>
    </div>
  );
}

// Build a CSS background-image for a photo path, if any. Falls back gracefully.
function photoBg(paths) {
  if (!paths || !paths.length) return undefined;
  const url = window.__SupaStore.getPhotoUrl(paths[0]);
  return url ? `url("${url}")` : undefined;
}

function EntryRow({ entry, mobile, onClick }) {
  const e = entry;
  const dateObj = parseISODateLocal(e.entry_date);
  const day = dateObj?.toLocaleDateString('en-US', { day: '2-digit' }) || '';
  const mon = dateObj?.toLocaleDateString('en-US', { month: 'short' }).toUpperCase() || '';
  const dow = dateObj?.toLocaleDateString('en-US', { weekday: 'short' }).toLowerCase() || '';
  const hasPhoto = (e.photo_paths || []).length > 0;
  const bg = photoBg(e.photo_paths);

  return (
    <article onClick={onClick} className="tap" style={{
      display: 'grid',
      gridTemplateColumns: mobile ? '40px 56px 1fr auto' : '60px 72px 1fr 140px 140px',
      alignItems: 'center',
      gap: mobile ? 12 : 18,
      padding: mobile ? '12px 16px' : '14px 28px',
      borderBottom: '1px solid var(--mn-rule)',
    }}>
      <div style={{
        fontFamily: 'Geist Mono, monospace', fontSize: mobile ? 10 : 11,
        color: 'var(--mn-ink-mute)', lineHeight: 1.25, textAlign: 'left',
      }}>
        <div style={{ color: 'var(--mn-ink)', fontSize: mobile ? 13 : 15, fontWeight: 500 }}>{day}</div>
        <div>{mon}</div>
        {!mobile && <div style={{ marginTop: 1 }}>{dow}</div>}
      </div>

      <div className="photo-ph" style={{
        width: mobile ? 56 : 72, height: mobile ? 56 : 72,
        borderRadius: 5,
        backgroundImage: bg,
        flexShrink: 0,
        display: !hasPhoto ? 'flex' : 'block',
        alignItems: 'center', justifyContent: 'center',
        color: 'var(--mn-ink-mute)',
      }}>
        {!hasPhoto && <IconCamera size={18} color="var(--mn-ink-mute)" stroke={1.4} />}
      </div>

      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 3 }}>
          {e.starred && <IconStar filled={true} size={12} color="var(--mn-accent)" stroke={2} />}
          <h3 style={{
            margin: 0, fontFamily: 'Geist, sans-serif',
            fontSize: mobile ? 14.5 : 15, fontWeight: 600, color: 'var(--mn-ink)',
            letterSpacing: '-0.01em',
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}>{e.title}</h3>
          {e.where_kind === 'out' && (
            <span style={{
              fontFamily: 'Geist Mono, monospace', fontSize: 9,
              padding: '1px 5px', borderRadius: 3,
              background: 'var(--mn-bg)', color: 'var(--mn-ink-soft)',
              border: '1px solid var(--mn-rule)', letterSpacing: '0.04em',
            }}>OUT</span>
          )}
        </div>
        {e.subtitle && (
          <div style={{
            fontFamily: 'Geist, sans-serif', fontSize: 12.5,
            color: 'var(--mn-ink-mute)', lineHeight: 1.4,
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}>{e.subtitle}</div>
        )}
        {!mobile && e.tags && e.tags.length > 0 && (
          <div style={{ display: 'flex', gap: 5, marginTop: 6, flexWrap: 'wrap' }}>
            {e.tags.slice(0, 3).map(t => (
              <span key={t} style={{
                fontFamily: 'Geist, sans-serif', fontSize: 11,
                color: 'var(--mn-ink-soft)',
                background: 'var(--mn-bg)',
                padding: '1px 7px', borderRadius: 3,
                border: '1px solid var(--mn-rule)',
              }}>{t}</span>
            ))}
          </div>
        )}
      </div>

      {!mobile && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {[['B', e.rating_b], ['C', e.rating_c]].map(([p, r]) => (
            <div key={p} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className={`avatar ${p}`} style={{ width: 16, height: 16, fontSize: 9 }}>{p}</span>
              <Stars n={r || 0} size={10} />
              <span style={{ fontFamily: 'Geist Mono, monospace', fontSize: 10,
                             color: 'var(--mn-ink-mute)' }}>
                {r ? r + '.0' : '—'}
              </span>
            </div>
          ))}
        </div>
      )}

      {!mobile && (
        <div style={{
          fontFamily: 'Geist Mono, monospace', fontSize: 11,
          color: 'var(--mn-ink-mute)', textAlign: 'right',
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        }}>
          {e.source_url ? (
            <span style={{ color: 'var(--mn-accent)' }}>
              {String(e.source_url).replace(/^https?:\/\//,'').split('/')[0]} ↗
            </span>
          ) : e.venue ? (
            <span>{e.venue.split('·')[0]}</span>
          ) : <span>—</span>}
          <div style={{ marginTop: 4, color: e.again ? 'var(--mn-ink-soft)' : 'var(--mn-ink-mute)' }}>
            {e.again ? '✓ make again' : '— skip'}
          </div>
        </div>
      )}

      {mobile && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-end' }}>
          <Stars n={Math.round(((e.rating_b || 0) + (e.rating_c || 0)) / 2)} size={9} />
          <div style={{ fontFamily: 'Geist Mono, monospace', fontSize: 9, color: 'var(--mn-ink-mute)' }}>
            B{e.rating_b || '–'} · C{e.rating_c || '–'}
          </div>
        </div>
      )}
    </article>
  );
}

// ═════════════════════════════════════════════════════════════
// GALLERY
// ═════════════════════════════════════════════════════════════
function Gallery({ entries, onEntryClick, mobile }) {
  const photoEntries = entries.filter(e => (e.photo_paths || []).length > 0);
  const cols = mobile ? 'repeat(auto-fill, minmax(110px, 1fr))'
                      : 'repeat(auto-fill, minmax(180px, 1fr))';
  // Flatten so each photo is its own tile
  const tiles = [];
  for (const e of photoEntries) {
    for (const p of e.photo_paths) tiles.push({ entry: e, path: p });
  }
  return (
    <div className="scroll-y" style={{ flex: 1, background: 'var(--mn-panel)' }}>
      <div style={{
        padding: mobile ? '14px 16px 12px' : '20px 28px 16px',
        borderBottom: '1px solid var(--mn-rule)',
        display: 'flex', alignItems: 'baseline', gap: 14,
      }}>
        <h1 style={{ margin: 0, fontFamily: 'Geist, sans-serif',
                     fontSize: mobile ? 22 : 28, fontWeight: 600,
                     letterSpacing: '-0.02em', color: 'var(--mn-ink)' }}>Gallery</h1>
        <p style={{ margin: 0, fontFamily: 'Geist, sans-serif', fontSize: 13,
                    color: 'var(--mn-ink-mute)' }}>
          <span style={{ fontFamily: 'Geist Mono, monospace', color: 'var(--mn-ink)', fontWeight: 500 }}>
            {tiles.length}
          </span> photos · all time
        </p>
      </div>
      {tiles.length === 0 ? (
        <EmptyState mobile={mobile} />
      ) : (
        <div style={{
          padding: mobile ? '14px' : '20px 28px 60px',
          display: 'grid', gridTemplateColumns: cols, gap: mobile ? 4 : 6,
        }}>
          {tiles.map((t, i) => {
            const url = window.__SupaStore.getPhotoUrl(t.path);
            return (
              <div key={t.entry.id + ':' + i}
                   onClick={() => onEntryClick(t.entry.id)}
                   className="tap photo-ph"
                   style={{
                     aspectRatio: '1/1', borderRadius: 2,
                     backgroundImage: url ? `url("${url}")` : undefined,
                   }}>
                {t.entry.starred && (
                  <div style={{
                    position: 'absolute', top: 5, right: 5,
                    background: 'rgba(0,0,0,0.5)', borderRadius: 3,
                    padding: '1px 4px',
                    fontFamily: 'Geist Mono, monospace', fontSize: 9, color: '#fff',
                  }}>★</div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
// CALENDAR (heatmap)
// ═════════════════════════════════════════════════════════════
function CalendarView({ entries, onEntryClick, mobile }) {
  // Group entries by date (YYYY-MM-DD)
  const byDate = useMemo(() => {
    const m = {};
    for (const e of entries) {
      if (!m[e.entry_date]) m[e.entry_date] = [];
      m[e.entry_date].push(e);
    }
    return m;
  }, [entries]);

  // Build a list of (year, month) pairs to render — only months that
  // have entries, plus the current month.
  const months = useMemo(() => {
    const set = new Set();
    set.add(todayISO().slice(0, 7));
    for (const e of entries) set.add(e.entry_date.slice(0, 7));
    return Array.from(set).sort((a, b) => a < b ? 1 : -1);
  }, [entries]);

  return (
    <div className="scroll-y" style={{ flex: 1, background: 'var(--mn-panel)' }}>
      <div style={{
        padding: mobile ? '14px 16px 12px' : '20px 28px 16px',
        borderBottom: '1px solid var(--mn-rule)',
      }}>
        <h1 style={{ margin: 0, fontFamily: 'Geist, sans-serif',
                     fontSize: mobile ? 22 : 28, fontWeight: 600,
                     letterSpacing: '-0.02em', color: 'var(--mn-ink)' }}>Calendar</h1>
        <p style={{ margin: '3px 0 0', fontFamily: 'Geist, sans-serif',
                    fontSize: 13, color: 'var(--mn-ink-mute)' }}>
          Grid colored by # entries per day.
        </p>
      </div>

      <div style={{ padding: mobile ? '12px 14px 60px' : '20px 28px 60px',
                    display: 'flex', flexDirection: 'column', gap: 24 }}>
        {months.map(mk => (
          <CalMonth key={mk} monthKey={mk} byDate={byDate}
                    onEntryClick={onEntryClick} mobile={mobile} />
        ))}
      </div>
    </div>
  );
}

function CalMonth({ monthKey, byDate, onEntryClick, mobile }) {
  const [year, month] = monthKey.split('-').map(Number);
  const first = new Date(year, month - 1, 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  const startDow = first.getDay();
  const cells = [];
  for (let i = 0; i < startDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = year + '-' + String(month).padStart(2,'0') + '-' + String(d).padStart(2,'0');
    cells.push({ d, iso, entries: byDate[iso] || [] });
  }
  const monthLabel = first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const total = Object.values(byDate).reduce((acc, list) => {
    return acc + list.filter(e => e.entry_date.startsWith(monthKey)).length;
  }, 0);
  const intensity = (n) => {
    if (!n) return 'transparent';
    if (n === 1) return 'rgba(227, 93, 58, 0.25)';
    if (n === 2) return 'rgba(227, 93, 58, 0.5)';
    return 'var(--mn-accent)';
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 10 }}>
        <h2 style={{ margin: 0, fontFamily: 'Geist, sans-serif',
                     fontSize: 16, fontWeight: 600, color: 'var(--mn-ink)' }}>
          {monthLabel}
        </h2>
        <span style={{ fontFamily: 'Geist Mono, monospace', fontSize: 11,
                       color: 'var(--mn-ink-mute)' }}>{total} entries</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
        {['S','M','T','W','T','F','S'].map((dow, i) => (
          <div key={i} style={{
            fontFamily: 'Geist Mono, monospace', fontSize: 10,
            color: 'var(--mn-ink-mute)', textAlign: 'center',
            padding: '4px 0',
          }}>{dow}</div>
        ))}
        {cells.map((c, i) => {
          if (!c) return <div key={i} />;
          const count = c.entries.length;
          return (
            <button key={i} onClick={() => count > 0 && onEntryClick(c.entries[0].id)}
                    className="tap" style={{
              aspectRatio: '1/1',
              border: '1px solid var(--mn-rule)', borderRadius: 4,
              background: intensity(count),
              fontFamily: 'Geist Mono, monospace', fontSize: 11,
              color: count > 1 ? '#fff' : 'var(--mn-ink-soft)',
              display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start',
              padding: 5,
              cursor: count > 0 ? 'pointer' : 'default',
            }}>{c.d}</button>
          );
        })}
      </div>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
// ENTRY DETAIL
// ═════════════════════════════════════════════════════════════
function EntryDetail({ entry, mobile, onBack, onEdit, onDelete }) {
  const e = entry;
  if (!e) return null;
  const photos = (e.photo_paths || []).map(p => ({ path: p, url: window.__SupaStore.getPhotoUrl(p) }));
  const [imgIdx, setImgIdx] = useState(0);

  return (
    <div className="scroll-y" style={{ flex: 1, background: 'var(--mn-panel)' }}>
      <div style={{
        padding: mobile ? '12px 14px' : '14px 28px',
        borderBottom: '1px solid var(--mn-rule)',
        display: 'flex', alignItems: 'center', gap: 8,
        background: 'var(--mn-panel)', position: 'sticky', top: mobile ? 60 : 0, zIndex: 5,
      }}>
        <button className="tap" onClick={onBack} style={{
          padding: '6px 10px', borderRadius: 5,
          fontFamily: 'Geist, sans-serif', fontSize: 12, fontWeight: 500,
          color: 'var(--mn-ink-soft)', display: 'flex', alignItems: 'center', gap: 4,
        }}>
          <IconChevL size={14} color="currentColor" stroke={2} />
          Back
        </button>
        <span style={{ flex: 1 }} />
        <button className="tap" onClick={onEdit} style={{
          padding: '6px 11px', borderRadius: 5,
          fontFamily: 'Geist, sans-serif', fontSize: 12, fontWeight: 500,
          color: 'var(--mn-ink)', border: '1px solid var(--mn-rule)',
          display: 'flex', alignItems: 'center', gap: 5,
        }}>
          <IconEdit size={13} color="currentColor" stroke={1.6} /> Edit
        </button>
        <button className="tap" onClick={onDelete} style={{
          padding: '6px 11px', borderRadius: 5,
          fontFamily: 'Geist, sans-serif', fontSize: 12, fontWeight: 500,
          color: '#a64020', border: '1px solid #f0d4cb',
          background: '#fdf2ef',
          display: 'flex', alignItems: 'center', gap: 5,
        }}>
          <IconTrash size={13} color="currentColor" stroke={1.6} /> Delete
        </button>
      </div>

      <div style={{
        padding: mobile ? '20px 16px 60px' : '32px 40px 60px',
        maxWidth: 760, margin: '0 auto',
      }}>
        <div style={{ fontFamily: 'Geist Mono, monospace', fontSize: 11,
                      color: 'var(--mn-ink-mute)', letterSpacing: '0.06em',
                      textTransform: 'uppercase', marginBottom: 8 }}>
          {formatLong(e.entry_date)}
        </div>
        <h1 style={{
          margin: '0 0 6px', fontFamily: 'Fraunces, serif',
          fontSize: mobile ? 28 : 36, fontWeight: 400, letterSpacing: '-0.02em',
          color: 'var(--mn-ink)', lineHeight: 1.15,
        }}>{e.title}</h1>
        {e.subtitle && (
          <div className="serif-italic" style={{ fontSize: mobile ? 16 : 18,
                                                  color: 'var(--mn-ink-soft)', marginBottom: 16 }}>
            {e.subtitle}
          </div>
        )}

        {photos.length > 0 && (
          <div style={{ marginBottom: 24 }}>
            <div className="photo-ph" style={{
              width: '100%', aspectRatio: '4/3', borderRadius: 8,
              backgroundImage: photos[imgIdx]?.url ? `url("${photos[imgIdx].url}")` : undefined,
            }} />
            {photos.length > 1 && (
              <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                {photos.map((p, i) => (
                  <button key={i} onClick={() => setImgIdx(i)} className="tap photo-ph" style={{
                    width: 64, height: 64, borderRadius: 5,
                    backgroundImage: p.url ? `url("${p.url}")` : undefined,
                    border: i === imgIdx ? '2px solid var(--mn-ink)' : '2px solid transparent',
                  }} />
                ))}
              </div>
            )}
          </div>
        )}

        <div style={{ display: 'grid',
                      gridTemplateColumns: mobile ? '1fr' : '1fr 220px',
                      gap: mobile ? 24 : 32 }}>
          <div>
            {e.note && (
              <div className="serif" style={{
                fontSize: 16, lineHeight: 1.6, color: 'var(--mn-ink)',
                whiteSpace: 'pre-wrap', marginBottom: 16,
              }}>{e.note}</div>
            )}
            {e.afterword && (
              <div className="serif-italic" style={{
                fontSize: 14, color: 'var(--mn-ink-soft)', lineHeight: 1.55,
                padding: '12px 14px', background: 'var(--mn-bg)',
                borderLeft: '2px solid var(--mn-rule)', borderRadius: 4,
                whiteSpace: 'pre-wrap', marginBottom: 16,
              }}>{e.afterword}</div>
            )}
            {e.tags && e.tags.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 16 }}>
                {e.tags.map(t => (
                  <span key={t} style={{
                    fontFamily: 'Geist, sans-serif', fontSize: 12,
                    color: 'var(--mn-ink-soft)', background: 'var(--mn-bg)',
                    padding: '4px 10px', borderRadius: 4,
                    border: '1px solid var(--mn-rule)',
                  }}>{t}</span>
                ))}
              </div>
            )}
          </div>
          <aside style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <DetailField label="Where">
              {e.where_kind === 'home' ? 'Home' : 'Out'}
              {e.venue && <span style={{ color: 'var(--mn-ink-mute)' }}> · {e.venue}</span>}
            </DetailField>
            {e.where_kind === 'home' && (
              <DetailField label="Cooked by">
                {e.cook === 'B' ? 'Britt' : e.cook === 'C' ? 'Cory' : 'Together'}
              </DetailField>
            )}
            <DetailField label="Ratings">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                {[['B', 'Britt', e.rating_b], ['C', 'Cory', e.rating_c]].map(([init, name, r]) => (
                  <div key={init} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className={`avatar ${init}`} style={{ width: 18, height: 18, fontSize: 9 }}>{init}</span>
                    <Stars n={r || 0} size={11} />
                    <span style={{ fontFamily: 'Geist Mono, monospace', fontSize: 11,
                                   color: 'var(--mn-ink-mute)' }}>
                      {r ? r + '.0' : '—'}
                    </span>
                  </div>
                ))}
              </div>
            </DetailField>
            {e.again !== null && (
              <DetailField label="Make again">
                {e.again ? '✓ Yes' : '— Skip'}
              </DetailField>
            )}
            {e.time_taken && <DetailField label="Time">{e.time_taken}</DetailField>}
            {e.source_url && (
              <DetailField label="Source">
                <a href={/^https?:\/\//.test(e.source_url) ? e.source_url : 'https://' + e.source_url}
                   target="_blank" rel="noopener noreferrer"
                   style={{ color: 'var(--mn-accent)', wordBreak: 'break-all',
                            textDecoration: 'none' }}>
                  {String(e.source_url).replace(/^https?:\/\//,'')} ↗
                </a>
              </DetailField>
            )}
            <DetailField label="Logged by">
              <span className={`avatar ${e.logged_by}`} style={{
                width: 16, height: 16, fontSize: 9, marginRight: 6,
                verticalAlign: 'middle',
              }}>{e.logged_by}</span>
              {e.logged_by === 'B' ? 'Britt' : 'Cory'}
            </DetailField>
          </aside>
        </div>
      </div>
    </div>
  );
}

function DetailField({ label, children }) {
  return (
    <div>
      <div className="smallcap" style={{
        fontFamily: 'Geist Mono, monospace', fontSize: 10,
        color: 'var(--mn-ink-mute)', letterSpacing: '0.06em',
        textTransform: 'uppercase', marginBottom: 4,
      }}>{label}</div>
      <div style={{ fontFamily: 'Geist, sans-serif', fontSize: 13, color: 'var(--mn-ink)' }}>
        {children}
      </div>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
// ADD / EDIT ENTRY FORM
// ═════════════════════════════════════════════════════════════
function EntryForm({ existing, currentUser, mobile, onSaved, onCancel, onToast }) {
  const isEdit = !!existing;
  const [title,    setTitle]    = useState(existing?.title || '');
  const [subtitle, setSubtitle] = useState(existing?.subtitle || '');
  const [date,     setDate]     = useState(existing?.entry_date || todayISO());
  const [where,    setWhere]    = useState(existing?.where_kind || 'home');
  const [cook,     setCook]     = useState(existing?.cook || (currentUser.initial === 'B' ? 'B' : 'C'));
  const [venue,    setVenue]    = useState(existing?.venue || '');
  const [rB,       setRB]       = useState(existing?.rating_b || 0);
  const [rC,       setRC]       = useState(existing?.rating_c || 0);
  const [tags,     setTags]     = useState(existing?.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [again,    setAgain]    = useState(existing?.again ?? true);
  const [starred,  setStarred]  = useState(existing?.starred || false);
  const [time,     setTime]     = useState(existing?.time_taken || '');
  const [source,   setSource]   = useState(existing?.source_url || '');
  const [note,     setNote]     = useState(existing?.note || '');
  const [afterword, setAfterword] = useState(existing?.afterword || '');
  // Photos: when creating, we keep blobs locally and upload after the row is saved.
  // When editing, we mutate the existing entry's photos directly via SupaStore.
  const [pendingPhotos, setPendingPhotos] = useState([]); // [{ blob, dataUrl }]
  const [existingPhotos, setExistingPhotos] = useState(existing?.photo_paths || []);
  const [saving, setSaving]   = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileInputRef = useRef(null);

  const inputBase = {
    width: '100%', padding: '8px 11px',
    background: 'var(--mn-panel)', border: '1px solid var(--mn-rule)',
    borderRadius: 6, fontFamily: 'Geist, sans-serif', fontSize: 14,
    color: 'var(--mn-ink)', outline: 'none',
  };

  const toggleTag = (t) => setTags(arr => arr.includes(t) ? arr.filter(x => x !== t) : [...arr, t]);

  const onTagSubmit = () => {
    const t = tagInput.trim().toLowerCase();
    if (!t) return;
    if (!tags.includes(t)) setTags([...tags, t]);
    setTagInput('');
  };

  const onPickFiles = async (files) => {
    setPhotoBusy(true);
    try {
      for (const f of Array.from(files)) {
        if (!f.type.startsWith('image/')) continue;
        const { blob, dataUrl } = await compressImage(f);
        if (isEdit) {
          // Edit mode: upload right away
          await window.__SupaStore.addPhotoToEntry({ entryId: existing.id, blob });
          // Re-read the entry's paths from cache
          const fresh = (window.__supabase && existing.id)
            ? null : null;
          // Simpler: just append our knowledge — the realtime UPDATE event
          // will arrive and reconcile via the React bridge.
          setExistingPhotos(arr => [...arr, '__pending__']); // placeholder so user sees count change
          onToast?.('Photo uploaded');
        } else {
          setPendingPhotos(arr => [...arr, { blob, dataUrl }]);
        }
      }
    } catch (err) {
      console.error(err);
      onToast?.('Photo upload failed: ' + (err.message || err));
    } finally {
      setPhotoBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removePendingPhoto = (i) => setPendingPhotos(arr => arr.filter((_, j) => j !== i));

  const removeExistingPhoto = async (path) => {
    if (path === '__pending__') return;
    if (!confirm('Delete this photo?')) return;
    try {
      await window.__SupaStore.removePhotoFromEntry({ entryId: existing.id, path });
      setExistingPhotos(arr => arr.filter(p => p !== path));
      onToast?.('Photo removed');
    } catch (err) {
      onToast?.('Delete failed: ' + (err.message || err));
    }
  };

  const onSubmit = async () => {
    if (!title.trim()) { onToast?.('Title is required'); return; }
    setSaving(true);
    try {
      const patch = {
        entry_date: date,
        title:      title.trim(),
        subtitle:   subtitle.trim() || null,
        where_kind: where,
        cook:       where === 'out' ? 'restaurant' : cook,
        venue:      where === 'out' ? (venue.trim() || null) : null,
        rating_b:   rB || null,
        rating_c:   rC || null,
        tags,
        again:      !!again,
        starred:    !!starred,
        time_taken: time.trim() || null,
        source_url: source.trim() || null,
        note:       note.trim() || null,
        afterword:  afterword.trim() || null,
      };
      if (isEdit) {
        await window.__SupaStore.updateEntry(existing.id, patch);
        onToast?.('Entry updated');
        onSaved(existing.id);
      } else {
        const inserted = await window.__SupaStore.addEntry(patch);
        // Upload pending photos (one at a time so failures are isolated)
        for (const p of pendingPhotos) {
          try {
            await window.__SupaStore.addPhotoToEntry({ entryId: inserted.id, blob: p.blob });
          } catch (err) {
            console.error('Photo upload failed:', err);
            onToast?.('A photo failed to upload (entry saved without it).');
          }
        }
        onToast?.('Entry saved');
        onSaved(inserted.id);
      }
    } catch (err) {
      console.error(err);
      onToast?.('Save failed: ' + (err.message || err));
    } finally {
      setSaving(false);
    }
  };

  // Suggest common tags. Combine seed list with whatever exists on entries.
  const tagSuggestions = ['weeknight','baking','chicken','pasta','pizza','soup','dessert',
                          'breakfast','cal-friendly','date night','comfort','cake','cookies'];

  return (
    <div className="scroll-y" style={{ flex: 1, background: 'var(--mn-panel)',
                                       display: 'flex', flexDirection: 'column' }}>
      <div style={{
        padding: mobile ? '12px 14px' : '14px 28px',
        borderBottom: '1px solid var(--mn-rule)',
        display: 'flex', alignItems: 'center', gap: 12,
        background: 'var(--mn-panel)', position: 'sticky', top: mobile ? 60 : 0, zIndex: 5,
      }}>
        <h2 style={{ margin: 0, fontFamily: 'Geist, sans-serif',
                     fontSize: 16, fontWeight: 600,
                     letterSpacing: '-0.01em', color: 'var(--mn-ink)' }}>
          {isEdit ? 'Edit entry' : 'New entry'}
        </h2>
        <span style={{ flex: 1 }} />
        <button onClick={onCancel} className="tap" style={{
          padding: '6px 11px', borderRadius: 5,
          fontFamily: 'Geist, sans-serif', fontSize: 12, fontWeight: 500,
          color: 'var(--mn-ink-mute)', border: '1px solid var(--mn-rule)',
        }}>Cancel</button>
        <button onClick={onSubmit} disabled={saving || !title.trim()} className="tap" style={{
          padding: '6px 14px', borderRadius: 5,
          background: saving || !title.trim() ? 'var(--mn-ink-mute)' : 'var(--mn-ink)',
          color: 'var(--mn-bg)',
          fontFamily: 'Geist, sans-serif', fontSize: 12, fontWeight: 500,
          opacity: saving || !title.trim() ? 0.6 : 1,
          cursor: saving || !title.trim() ? 'default' : 'pointer',
        }}>{saving ? 'Saving…' : 'Save'}</button>
      </div>

      <div style={{
        padding: mobile ? '18px 14px 60px' : '24px 28px 60px',
        maxWidth: 820, width: '100%',
        margin: '0 auto',
        display: 'grid',
        gridTemplateColumns: mobile ? '1fr' : '1fr 240px',
        gap: mobile ? 0 : 28,
      }}>
        <div>
          <FormField label="Title">
            <input value={title} onChange={e => setTitle(e.target.value)}
                   placeholder="What did you make / where did you eat?"
                   autoFocus
                   style={{ ...inputBase, fontSize: 17, fontWeight: 500, padding: '10px 12px' }} />
          </FormField>

          <FormField label="Subtitle" hint="optional">
            <input value={subtitle} onChange={e => setSubtitle(e.target.value)}
                   placeholder="recipe source, quick context"
                   style={inputBase} />
          </FormField>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <FormField label="Date">
              <input type="date" value={date} onChange={e => setDate(e.target.value)}
                     style={{ ...inputBase, fontFamily: 'Geist Mono, monospace', fontSize: 13 }} />
            </FormField>
            <FormField label="Where">
              <Seg value={where} onChange={setWhere} options={[
                { v: 'home', l: 'Home' },
                { v: 'out',  l: 'Out'  },
              ]} />
            </FormField>
          </div>

          {where === 'home' && (
            <FormField label="Who cooked">
              <Seg value={cook} onChange={setCook} options={[
                { v: 'B',  l: 'Britt'    },
                { v: 'C',  l: 'Cory'     },
              ]} />
            </FormField>
          )}

          {where === 'out' && (
            <FormField label="Restaurant / venue">
              <input value={venue} onChange={e => setVenue(e.target.value)}
                     placeholder="The Ivy Inn · Charlottesville" style={inputBase} />
            </FormField>
          )}

          <FormField label="Ratings" hint="how each of you rated it">
            <div style={{
              padding: '14px 16px', background: 'var(--mn-bg)',
              borderRadius: 6, border: '1px solid var(--mn-rule)',
              display: 'flex', flexDirection: 'column', gap: 12,
            }}>
              <RatingRow init="B" name="Britt" value={rB} onChange={setRB} />
              <RatingRow init="C" name="Cory"  value={rC} onChange={setRC} />
            </div>
          </FormField>

          <FormField label="Notes" hint="how it went, what you'd change">
            <textarea value={note} onChange={e => setNote(e.target.value)}
                      placeholder="What worked. What didn't. The vibe." rows={5}
                      style={{ ...inputBase, fontFamily: 'Geist, sans-serif',
                               resize: 'vertical', minHeight: 110, lineHeight: 1.5 }} />
          </FormField>

          <FormField label="Afterword" hint="optional, what happened later">
            <textarea value={afterword} onChange={e => setAfterword(e.target.value)}
                      placeholder="Then we all got Norovirus…" rows={2}
                      style={{ ...inputBase, fontFamily: 'Fraunces, serif',
                               fontStyle: 'italic',
                               resize: 'vertical', minHeight: 60, lineHeight: 1.5 }} />
          </FormField>

          <FormField label="Tags">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {tags.map(t => (
                <button key={t} onClick={() => toggleTag(t)} className="tap" style={{
                  padding: '4px 10px', borderRadius: 4,
                  fontFamily: 'Geist, sans-serif', fontSize: 12, fontWeight: 500,
                  background: 'var(--mn-ink)', color: 'var(--mn-bg)',
                  border: '1px solid var(--mn-ink)',
                }}>✓ {t}</button>
              ))}
              {tagSuggestions.filter(t => !tags.includes(t)).map(t => (
                <button key={t} onClick={() => toggleTag(t)} className="tap" style={{
                  padding: '4px 10px', borderRadius: 4,
                  fontFamily: 'Geist, sans-serif', fontSize: 12,
                  background: 'var(--mn-bg)', color: 'var(--mn-ink-soft)',
                  border: '1px solid var(--mn-rule)',
                }}>+ {t}</button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input value={tagInput} onChange={e => setTagInput(e.target.value)}
                     onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), onTagSubmit())}
                     placeholder="custom tag…" style={{ ...inputBase, flex: 1, fontSize: 13 }} />
              <button onClick={onTagSubmit} className="tap" style={{
                padding: '8px 14px', borderRadius: 6,
                background: 'var(--mn-bg)', border: '1px solid var(--mn-rule)',
                fontFamily: 'Geist, sans-serif', fontSize: 13, color: 'var(--mn-ink)',
              }}>Add</button>
            </div>
          </FormField>

          <FormField label="Make again?">
            <Seg value={again ? 'yes' : 'no'} onChange={v => setAgain(v === 'yes')}
                 options={[ { v: 'yes', l: '✓ Yes' }, { v: 'no', l: '— Skip' } ]} />
          </FormField>

          <FormField label="Starred">
            <Seg value={starred ? 'yes' : 'no'} onChange={v => setStarred(v === 'yes')}
                 options={[ { v: 'no', l: 'Normal' }, { v: 'yes', l: '★ Starred' } ]} />
          </FormField>
        </div>

        <aside>
          <FormField label={`Photos${pendingPhotos.length || existingPhotos.length ? ` · ${pendingPhotos.length + existingPhotos.length}` : ''}`}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)',
                          gap: 8, marginBottom: 8 }}>
              {existingPhotos.map((p, i) => {
                const url = p === '__pending__' ? null : window.__SupaStore.getPhotoUrl(p);
                return (
                  <div key={'e' + i} className="photo-ph" style={{
                    aspectRatio: '1/1', borderRadius: 5,
                    backgroundImage: url ? `url("${url}")` : undefined,
                    background: !url ? 'var(--mn-bg)' : undefined,
                    border: '1px solid var(--mn-rule)',
                    position: 'relative',
                  }}>
                    <button onClick={() => removeExistingPhoto(p)} className="tap" style={{
                      position: 'absolute', top: 4, right: 4,
                      width: 22, height: 22, borderRadius: 11,
                      background: 'rgba(0,0,0,0.6)', color: '#fff',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }} aria-label="Remove photo">
                      <IconClose size={12} color="currentColor" stroke={2.4} />
                    </button>
                  </div>
                );
              })}
              {pendingPhotos.map((p, i) => (
                <div key={'p' + i} className="photo-ph" style={{
                  aspectRatio: '1/1', borderRadius: 5,
                  backgroundImage: `url("${p.dataUrl}")`,
                  border: '1px dashed var(--mn-accent)',
                  position: 'relative',
                }}>
                  <button onClick={() => removePendingPhoto(i)} className="tap" style={{
                    position: 'absolute', top: 4, right: 4,
                    width: 22, height: 22, borderRadius: 11,
                    background: 'rgba(0,0,0,0.6)', color: '#fff',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }} aria-label="Remove photo">
                    <IconClose size={12} color="currentColor" stroke={2.4} />
                  </button>
                  <span style={{
                    position: 'absolute', bottom: 4, left: 4,
                    background: 'rgba(0,0,0,0.6)', color: '#fff',
                    fontFamily: 'Geist Mono, monospace', fontSize: 9,
                    padding: '1px 5px', borderRadius: 3, letterSpacing: '0.04em',
                  }}>PENDING</span>
                </div>
              ))}
            </div>

            <input ref={fileInputRef} type="file" accept="image/*" multiple capture="environment"
                   onChange={e => onPickFiles(e.target.files)} style={{ display: 'none' }} />
            <button onClick={() => fileInputRef.current?.click()}
                    disabled={photoBusy} className="tap" style={{
              width: '100%', padding: 14,
              background: 'var(--mn-bg)',
              border: '1px dashed var(--mn-rule)', borderRadius: 6,
              fontFamily: 'Geist, sans-serif', fontSize: 13, color: 'var(--mn-ink-soft)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}>
              {photoBusy ? 'Working…' : (
                <>
                  <IconCamera size={16} color="currentColor" stroke={1.6} />
                  Add photo{pendingPhotos.length || existingPhotos.length ? 's' : ''}
                </>
              )}
            </button>
            <div style={{
              marginTop: 6, fontFamily: 'Geist Mono, monospace', fontSize: 10.5,
              color: 'var(--mn-ink-mute)', letterSpacing: '0.04em',
            }}>JPG/PNG · resized & compressed before upload</div>
          </FormField>

          <FormField label="Source URL">
            <input value={source} onChange={e => setSource(e.target.value)}
                   placeholder="cooking.nytimes.com/…"
                   style={{ ...inputBase, fontFamily: 'Geist Mono, monospace', fontSize: 12 }} />
          </FormField>

          <FormField label="Time taken">
            <input value={time} onChange={e => setTime(e.target.value)}
                   placeholder="30 min" style={inputBase} />
          </FormField>
        </aside>
      </div>
    </div>
  );
}

function FormField({ label, hint, children }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between',
                    alignItems: 'baseline', marginBottom: 6 }}>
        <label style={{
          fontFamily: 'Geist Mono, monospace', fontSize: 10.5,
          color: 'var(--mn-ink-mute)', letterSpacing: '0.06em',
          textTransform: 'uppercase',
        }}>{label}</label>
        {hint && (
          <span style={{ fontFamily: 'Geist, sans-serif', fontSize: 11,
                         color: 'var(--mn-ink-mute)' }}>{hint}</span>
        )}
      </div>
      {children}
    </div>
  );
}

function RatingRow({ init, name, value, onChange }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
      <span className={`avatar ${init}`} style={{ width: 26, height: 26, fontSize: 11 }}>{init}</span>
      <span style={{ fontFamily: 'Geist, sans-serif', fontSize: 13,
                     color: 'var(--mn-ink)', width: 50 }}>{name}</span>
      <StarPicker value={value} onChange={onChange} />
      <span style={{ fontFamily: 'Geist Mono, monospace', fontSize: 12,
                     color: 'var(--mn-ink-mute)', marginLeft: 'auto' }}>
        {value ? value + '.0' : '—'}
      </span>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
// TOAST
// ═════════════════════════════════════════════════════════════
function ToastHost({ toasts }) {
  if (!toasts.length) return null;
  return (
    <div className="toast-wrap">
      {toasts.map(t => <div key={t.id} className="toast">{t.message}</div>)}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
// MAIN APP
// ═════════════════════════════════════════════════════════════
function App({ initialEntries, currentUser }) {
  const [entries, setEntries] = useState(initialEntries);
  const [view, setView]       = useState('log'); // log | gallery | calendar | starred | home | out
  const [mode, setMode]       = useState({ type: 'list' }); // { type: 'list' | 'detail' | 'add' | 'edit', id? }
  const [lastEdited, setLastEdited] = useState({ at: null, by: null });
  const [toasts, setToasts]   = useState([]);
  const [mobile, setMobile]   = useState(window.innerWidth < 800);

  // Track viewport size
  useEffect(() => {
    const onResize = () => setMobile(window.innerWidth < 800);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Realtime bridge from supabase-client.js
  useEffect(() => {
    window.__reactBridge = {
      onEntryInserted: (row) => setEntries(prev => sortEntries([row, ...prev.filter(e => e.id !== row.id)])),
      onEntryUpdated:  (row) => setEntries(prev => sortEntries(prev.map(e => e.id === row.id ? row : e))),
      onEntryDeleted:  (id)  => setEntries(prev => prev.filter(e => e.id !== id)),
    };
    return () => { window.__reactBridge = null; };
  }, []);

  // Last-edited subscription
  useEffect(() => {
    return window.__subscribeLastEdited(state => setLastEdited({ ...state }));
  }, []);

  // Toast helper
  const onToast = useCallback((message) => {
    const id = Math.random();
    setToasts(t => [...t, { id, message }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 2400);
  }, []);

  // Filtered list per current view
  const filtered = useMemo(() => {
    switch (view) {
      case 'starred': return entries.filter(e => e.starred);
      case 'home':    return entries.filter(e => e.where_kind === 'home');
      case 'out':     return entries.filter(e => e.where_kind === 'out');
      default:        return entries;
    }
  }, [entries, view]);

  const viewMeta = {
    log:      { title: 'Log',          subtitle: 'entries · all time' },
    starred:  { title: 'Starred',      subtitle: 'starred entries'   },
    home:     { title: 'Home cooked',  subtitle: 'home cooked'        },
    out:      { title: 'Eaten out',    subtitle: 'eaten out'          },
  }[view] || { title: 'Log', subtitle: 'entries' };

  const currentEntry = mode.id ? entries.find(e => e.id === mode.id) : null;

  const onDelete = async (id) => {
    if (!confirm('Delete this entry? This is permanent.')) return;
    try {
      await window.__SupaStore.deleteEntry(id);
      onToast('Entry deleted');
      setMode({ type: 'list' });
    } catch (err) {
      onToast('Delete failed: ' + (err.message || err));
    }
  };

  // ─── Render ───
  let content;
  if (mode.type === 'add') {
    content = <EntryForm currentUser={currentUser} mobile={mobile}
                         onCancel={() => setMode({ type: 'list' })}
                         onSaved={(id) => setMode({ type: 'detail', id })}
                         onToast={onToast} />;
  } else if (mode.type === 'edit' && currentEntry) {
    content = <EntryForm existing={currentEntry} currentUser={currentUser} mobile={mobile}
                         onCancel={() => setMode({ type: 'detail', id: currentEntry.id })}
                         onSaved={(id) => setMode({ type: 'detail', id })}
                         onToast={onToast} />;
  } else if (mode.type === 'detail' && currentEntry) {
    content = <EntryDetail entry={currentEntry} mobile={mobile}
                           onBack={() => setMode({ type: 'list' })}
                           onEdit={() => setMode({ type: 'edit', id: currentEntry.id })}
                           onDelete={() => onDelete(currentEntry.id)} />;
  } else if (view === 'gallery') {
    content = <Gallery entries={entries} mobile={mobile}
                       onEntryClick={(id) => setMode({ type: 'detail', id })} />;
  } else if (view === 'calendar') {
    content = <CalendarView entries={entries} mobile={mobile}
                            onEntryClick={(id) => setMode({ type: 'detail', id })} />;
  } else {
    content = <Feed entries={filtered} mobile={mobile}
                    viewTitle={viewMeta.title} viewSubtitle={viewMeta.subtitle}
                    lastEdited={lastEdited}
                    onEntryClick={(id) => setMode({ type: 'detail', id })} />;
  }

  return (
    <>
      {mobile ? (
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
          <Sidebar mobile={true} view={view}
                   setView={(v) => { setView(v); setMode({ type: 'list' }); }}
                   onAdd={() => setMode({ type: 'add' })}
                   entries={entries} currentUser={currentUser}
                   onSignOut={() => window.__SupaStore.signOut()} />
          <main style={{ flex: 1, paddingBottom: 76, display: 'flex',
                         flexDirection: 'column' }}>
            {content}
          </main>
          <MobileBottomNav view={view}
                           setView={(v) => { setView(v); setMode({ type: 'list' }); }}
                           onAdd={() => setMode({ type: 'add' })}
                           onSignOut={() => window.__SupaStore.signOut()}
                           currentUser={currentUser} />
        </div>
      ) : (
        <div style={{ display: 'flex', minHeight: '100vh' }}>
          <Sidebar view={view}
                   setView={(v) => { setView(v); setMode({ type: 'list' }); }}
                   onAdd={() => setMode({ type: 'add' })}
                   entries={entries} currentUser={currentUser}
                   onSignOut={() => window.__SupaStore.signOut()} />
          <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            {content}
          </main>
        </div>
      )}
      <ToastHost toasts={toasts} />
    </>
  );
}

function sortEntries(arr) {
  return [...arr].sort((a, b) => {
    if (a.entry_date !== b.entry_date) return a.entry_date < b.entry_date ? 1 : -1;
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
    return 0;
  });
}

// ═════════════════════════════════════════════════════════════
// BOOTSTRAP — called by supabase-client.js after auth + initial load
// ═════════════════════════════════════════════════════════════
window.__bootstrap = function(initialEntries, currentUser) {
  const root = ReactDOM.createRoot(document.getElementById('root'));
  root.render(<App initialEntries={initialEntries} currentUser={currentUser} />);
};
