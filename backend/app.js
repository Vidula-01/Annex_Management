const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const config = require('./config/env');
const buildRoutes = require('./routes');
const { requirePage } = require('./middleware/auth');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const YEAR = 365 * 24 * 3600;

function createApp({ limits } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);
  // 'upgrade-insecure-requests' is only valid when the site is served over HTTPS (production).
  // OpenStreetMap tiles are the only third-party images (room page map, no API key).
  app.use(helmet({ contentSecurityPolicy: { useDefaults: true, directives: {
    'img-src': ["'self'", 'data:', 'https://images.unsplash.com', 'https://*.tile.openstreetmap.org'],
    'upgrade-insecure-requests': config.nodeEnv === 'production' ? [] : null
  } } }));
  app.use(compression());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // API responses may contain temporary passwords: never cache them.
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use('/api', buildRoutes(limits));
  app.use('/api', notFound);

  // Dashboards are gated on the server: no valid session of the right role => redirect to login.
  const fe = config.frontendDir;
  // index.html carries absolute-URL placeholders for link previews (WhatsApp / Facebook need absolute og:image URLs).
  let shell;
  const renderApp = (req, res, next) => {
    try {
      shell = shell || fs.readFileSync(path.join(fe, 'index.html'), 'utf8').replace(/__SITE_URL__/g, config.frontendUrl.replace(/\/+$/, ''));
    } catch (_) { return next(); }
    res.set('Cache-Control', 'no-cache').type('html').send(shell);
  };
  app.use('/admin', requirePage('admin'));
  app.use('/resident', requirePage('resident'));
  // Hashed build files never change: cache them for a year. Anything an admin may replace under /assets/images
  // (logo, gallery) and the sample photos only get a short cache so a swapped file shows up quickly.
  app.use('/assets', express.static(path.join(fe, 'assets'), {
    index: false, maxAge: 24 * 3600 * 1000,
    setHeaders: (res, file) => { if (!/[\\/]images[\\/]/.test(file)) res.set('Cache-Control', `public, max-age=${YEAR}, immutable`); }
  }));
  app.use(express.static(fe, { maxAge: 24 * 3600 * 1000, index: false }));
  app.get(/^\/[^.]*$/, renderApp);

  app.use(errorHandler);
  return app;
}

module.exports = createApp;
