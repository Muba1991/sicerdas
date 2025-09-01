// routes/csp-report.js
// Menerima laporan CSP (report-only), tidak memblokir apa pun.

const express = require('express');
const router = express.Router();

// Parser khusus: terima JSON standar & "application/csp-report"
router.use(express.json({
  type: ['application/json', 'application/csp-report'],
  limit: '50kb'
}));

router.post('/csp-report', (req, res) => {
  // Format laporan bervariasi: { "csp-report": {...} } atau {...}
  const report = req.body && (req.body['csp-report'] || req.body);
  // Log secukupnya agar tidak bising
  console.warn('[CSP-REPORT]', {
    'blocked-uri': report?.['blocked-uri'],
    'effective-directive': report?.['effective-directive'],
    'violated-directive': report?.['violated-directive'],
    'source-file': report?.['source-file'],
    'line-number': report?.['line-number'],
    'original-policy': report?.['original-policy'] ? '[omitted]' : undefined
  });
  // Balas 204 agar cepat
  return res.status(204).end();
});

module.exports = router;
