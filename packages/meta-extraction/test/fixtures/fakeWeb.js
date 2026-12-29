import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';

const readFixture = (name) => fs.readFileSync(new URL(name, import.meta.url));

const listen = (server) => new Promise((resolve) => {
  server.listen(0, '127.0.0.1', () => resolve(server.address().port));
});

/**
 * Serves `pages`, keyed by host and path, from local servers. The returned launch options make
 * Chrome resolve every hostname to them, so no request can reach the internet.
 */
const startFakeWeb = async (pages) => {
  const requests = [];
  const respond = (req, res) => {
    const key = `${req.headers.host}${req.url}`;
    requests.push(key);
    const { status = 200, headers = {}, body = '', neverAnswers = false } = pages[key] ?? { status: 404 };
    if (neverAnswers) return;
    res.writeHead(status, { 'content-type': 'text/html', ...headers });
    res.end(body);
  };

  const plainServer = http.createServer(respond);
  const tlsServer = https.createServer(
    { key: readFixture('key.pem'), cert: readFixture('cert.pem') },
    respond
  );
  const plainPort = await listen(plainServer);
  const tlsPort = await listen(tlsServer);

  return {
    requests,
    launchOptions: {
      args: [
        `--host-resolver-rules=MAP *:80 127.0.0.1:${plainPort}, MAP *:443 127.0.0.1:${tlsPort}`,
        '--ignore-certificate-errors',
      ],
    },
    stop: () => {
      [plainServer, tlsServer].forEach((server) => {
        server.closeAllConnections();
        server.close();
      });
    },
  };
};

export { startFakeWeb };
