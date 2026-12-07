const config = require('./config/env');
config.assertValid();
const createApp = require('./app');
const { migrate } = require('./services/migrate');

migrate()
  .then((ran) => {
    if (ran.length) console.log(`[migrate] applied: ${ran.join(', ')}`);
    createApp().listen(config.port, () => console.log(`Annex Management System running on http://localhost:${config.port}`));
    require('./services/scheduler').start();
  })
  .catch((err) => {
    console.error('Could not start: database migration failed.', err.code || err.message);
    process.exit(1);
  });
