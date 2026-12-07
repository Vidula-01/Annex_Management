const jwt = require('jsonwebtoken');
const config = require('../config/env');

const COOKIE_NAME = 'annex_token';
// The role is deliberately NOT stored in the token; it is always read from the database.
const signToken = (user) =>
  jwt.sign({ sub: user.id, tv: user.token_version }, config.jwt.secret, { expiresIn: config.jwt.expiresIn });
const verifyToken = (t) => jwt.verify(t, config.jwt.secret);

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: config.nodeEnv === 'production',
  path: '/'
});

module.exports = { COOKIE_NAME, signToken, verifyToken, cookieOptions };
