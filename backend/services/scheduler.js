const config = require('../config/env');
const rent = require('./rentService');

/**
 * Runs the rent job once per day, after RENT_RUN_HOUR (server time). Off unless RENT_AUTOMATION=true,
 * so upgrading an existing installation never starts billing or emailing by surprise.
 * Not started by createApp(), only by server.js, so the test suite never runs it.
 */
function start() {
  if (!config.rent.automation) return null;
  let lastRun = null;
  const tick = async () => {
    const now = new Date();
    const today = rent.localDate(now);
    if (lastRun === today || now.getHours() < config.rent.runHour) return;
    lastRun = today;
    try {
      const r = await rent.runDaily(now);
      console.log(`[rent] ${today}: ${r.created} invoice(s) created, ${r.overdue} marked overdue, ${r.reminders} reminder(s) sent`);
    } catch (err) {
      lastRun = null; // try again on the next tick
      console.error('[rent] daily run failed:', err.code || err.message);
    }
  };
  tick();
  const timer = setInterval(tick, 30 * 60 * 1000);
  timer.unref();
  console.log(`[rent] automation on: runs daily after ${config.rent.runHour}:00 server time`);
  return timer;
}

module.exports = { start };
