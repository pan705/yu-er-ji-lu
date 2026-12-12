// Feed reminder: checks last feed in Supabase, sends Web Push when due.
import webpush from 'web-push';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
const VAPID_PUBLIC = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY;
const APP_URL = process.env.APP_URL || 'https://pan705.github.io/yu-er-ji-lu/';

webpush.setVapidDetails('mailto:ccpzachary@gmail.com', VAPID_PUBLIC, VAPID_PRIVATE);

async function sb(path, opts = {}) {
  const res = await fetch(SUPABASE_URL + path, {
    ...opts,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: 'Bearer ' + SERVICE_KEY,
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new Error(path + ' HTTP ' + res.status + ' ' + text.slice(0, 200));
  return data;
}

const profileRows = await sb('/rest/v1/baby_profile?select=feed_interval_hours,name&id=eq.1');
const intervalH = Number(profileRows?.[0]?.feed_interval_hours || 4);
const babyName = profileRows?.[0]?.name || 'BB';

const feeds = await sb('/rest/v1/events?select=id,occurred_at,amount_ml,caregiver&type=eq.feed&order=occurred_at.desc&limit=1');
if (!feeds?.length) { console.log('no feeds yet'); process.exit(0); }
const last = feeds[0];
const dueAt = new Date(last.occurred_at).getTime() + intervalH * 3600 * 1000;
const now = Date.now();
console.log('last feed', last.occurred_at, 'due', new Date(dueAt).toISOString(), 'now', new Date(now).toISOString());
if (now < dueAt) { console.log('not due yet'); process.exit(0); }
// Don't nag forever: only within 2 hours after due time
if (now > dueAt + 2 * 3600 * 1000) { console.log('past reminder window'); process.exit(0); }

const stateRows = await sb('/rest/v1/reminder_state?select=last_notified_feed_id&id=eq.1');
if (stateRows?.[0]?.last_notified_feed_id === last.id) { console.log('already notified for this feed'); process.exit(0); }

const subs = await sb('/rest/v1/push_subscriptions?select=id,endpoint,subscription');
if (!subs?.length) { console.log('no push subscriptions'); process.exit(0); }

const payload = JSON.stringify({
  title: '夠鐘餵奶啦 🍼',
  body: `${babyName} 上次飲奶係 ${intervalH} 小時前${last.amount_ml ? `（${last.amount_ml}ml）` : ''}，夠鐘餵下一餐啦`,
  url: APP_URL,
});

let sent = 0;
for (const row of subs) {
  try {
    await webpush.sendNotification(row.subscription, payload);
    sent++;
    console.log('sent to', row.endpoint.slice(0, 60));
  } catch (err) {
    console.log('push failed', err.statusCode || err.message);
    if (err.statusCode === 404 || err.statusCode === 410) {
      await sb('/rest/v1/push_subscriptions?id=eq.' + row.id, { method: 'DELETE' }).catch(() => {});
      console.log('removed dead subscription');
    }
  }
}

if (sent > 0) {
  await sb('/rest/v1/reminder_state?id=eq.1', {
    method: 'PATCH',
    body: JSON.stringify({ last_notified_feed_id: last.id, last_notified_at: new Date().toISOString() }),
  });
  console.log('notified', sent, 'device(s)');
}
