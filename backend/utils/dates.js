const pad = (n) => String(n).padStart(2, '0');
/** YYYY-MM-DD in the SERVER's local time zone. toISOString() is UTC and gives the wrong day around midnight. */
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const currentMonth = (d = new Date()) => localDate(d).slice(0, 7);

module.exports = { localDate, currentMonth, pad };
