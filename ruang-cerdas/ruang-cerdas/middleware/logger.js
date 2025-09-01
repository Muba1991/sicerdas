// middleware/logger.js
// Logging HTTP sederhana pakai morgan (skip /healthz)

const morgan = require('morgan');

const logger = morgan('combined', {
  skip: (req, res) => req.path === '/healthz',
});

module.exports = logger;
