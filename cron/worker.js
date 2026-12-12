// Every 30 minutes: ask the three apps to send new alerts and refresh their saved copies of the data.
// GitHub's free scheduler was meant to do this, but it ran the job only 1 to 5 times a day (often once),
// so alerts could arrive hours late. Cloudflare's free cron fires on time. The GitHub workflow stays as
// a backup; a second call is harmless because every alert is sent once per place.
// CRON_SECRET must be the same value as CRON_SECRET in the fire, flood and air Vercel projects.

const APPS = ["fire", "flood", "air"];
const JOBS = ["alerts", "backup"];

async function ping(env) {
  if (!env.CRON_SECRET) {
    console.warn("CRON_SECRET is not set on the shield-cron Worker");
    return [];
  }
  const calls = APPS.flatMap((app) =>
    JOBS.map(async (job) => {
      const url = `https://${app}.noahwaseaten.com/api/cron/${job}`;
      try {
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
          signal: AbortSignal.timeout(110_000),
        });
        if (res.status === 401) console.warn(`${app}: CRON_SECRET does not match the Vercel project`);
        else if (!res.ok) console.warn(`${app} ${job} answered ${res.status}`);
        return `${app} ${job}: ${res.status}`;
      } catch (err) {
        console.warn(`${app} ${job} failed: ${err}`);
        return `${app} ${job}: failed`;
      }
    }),
  );
  return Promise.all(calls);
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(ping(env));
  },
  // Nothing public here: the Worker only exists for its schedule.
  async fetch() {
    return new Response("Not found", { status: 404 });
  },
};
