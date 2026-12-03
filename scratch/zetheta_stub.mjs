// Minimal Zetheta API stub for E2E testing (token -> programmed response).
// Run: node scratch/zetheta_stub.mjs   (listens on :5600)
import http from 'node:http';

const server = http.createServer((req, res) => {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (token === 'good-token') {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ success: true, data: { id: 42, name: 'Student One', email: 's@example.com' } }));
  } else {
    res.statusCode = 401;
    res.end(JSON.stringify({ success: false, code: 'invalid_token', message: 'bad token' }));
  }
});

server.listen(5600, () => console.log('🎭 Zetheta stub listening on :5600'));
