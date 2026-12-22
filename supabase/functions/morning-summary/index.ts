// ChPlans morning summary. A schedule calls this every 15 minutes; each device gets one
// notification a day, at its chosen time, with today's program, tasks and deadlines.
// Secrets needed (Edge Functions → Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, CRON_SECRET.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function localNow(tz: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  const date = `${p.year}-${p.month}-${p.day}`;
  const d = new Date(`${date}T12:00:00Z`);
  return { date, time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}`, dow: (d.getUTCDay() + 6) % 7, d };
}

Deno.serve(async (req) => {
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) {
    return new Response('unauthorized', { status: 401 });
  }
  webpush.setVapidDetails('mailto:noreply@chplans.app', Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: subs, error } = await sb.from('push_subscriptions').select('*');
  if (error) return new Response(error.message, { status: 500 });

  let sent = 0;
  for (const s of subs ?? []) {
    const now = localNow(s.tz || 'Europe/Athens');
    if (now.time < s.notify_time || s.last_sent === now.date) continue;

    const [{ data: blocks }, { data: todos }] = await Promise.all([
      sb.from('fixed_blocks').select('title,start_time,days').eq('user_id', s.user_id).eq('deleted', false),
      sb.from('todos').select('title,work_date,deadline').eq('user_id', s.user_id).eq('deleted', false).eq('done', false)
        .or(`work_date.eq.${now.date},deadline.eq.${now.date}`),
    ]);
    const program = (blocks ?? []).filter((b) => (b.days ?? []).map(Number).includes(now.dow))
      .sort((a, b) => a.start_time.localeCompare(b.start_time))
      .map((b) => `${b.start_time} ${b.title}`);
    const tasks = (todos ?? []).filter((t) => t.work_date === now.date);
    const dues = (todos ?? []).filter((t) => t.deadline === now.date);

    const lines = [];
    lines.push(program.length ? program.join(' · ') : 'No fixed program today');
    if (tasks.length) lines.push(`${tasks.length} task${tasks.length > 1 ? 's' : ''}: ${tasks.map((t) => t.title).join(', ')}`);
    if (dues.length) lines.push(`Due today: ${dues.map((t) => t.title).join(', ')}`);
    if (!tasks.length && !dues.length) lines.push('Nothing due today');

    const title = `Today, ${DAYS[now.d.getUTCDay()]} ${now.d.getUTCDate()} ${MONTHS[now.d.getUTCMonth()]}`;
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title, body: lines.join('\n'), count: new Set([...tasks, ...dues]).size }),
      );
      await sb.from('push_subscriptions').update({ last_sent: now.date }).eq('endpoint', s.endpoint);
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await sb.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
      else console.error('push failed', code, e);
    }
  }
  return new Response(JSON.stringify({ sent }), { headers: { 'content-type': 'application/json' } });
});
