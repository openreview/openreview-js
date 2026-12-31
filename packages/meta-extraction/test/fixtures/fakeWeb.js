import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';

const readFixture = (name) => fs.readFileSync(new URL(name, import.meta.url));

const listen = (server) => new Promise((resolve) => {
  server.listen(0, '127.0.0.1', () => resolve(server.address().port));
});

/**
 * Serves `pages`, keyed by host and path, from local servers. A page can be a function of the request.
 * http-only-fixture.org refuses https. The returned launch options make
 * Chrome resolve every hostname to them, so no request can reach the internet.
 */
const startFakeWeb = async (pages) => {
  const requests = [];
  const pagesByKey = new Map(Object.entries(pages));
  const respond = (req, res) => {
    const key = `${req.headers.host}${req.url}`;
    requests.push(key);
    const page = pagesByKey.get(key) ?? { status: 404 };
    const {
      status = 200,
      headers = {},
      body = '',
      neverAnswers = false,
      neverEnds = false,
      rest = '',
      restDelay = 0,
      delay = 0,
    } = typeof page === 'function' ? page(req) : page;
    if (neverAnswers) return;
    setTimeout(() => {
      res.writeHead(status, { 'content-type': 'text/html', ...headers });
      res.write(body);
      if (!neverEnds) setTimeout(() => res.end(rest), restDelay);
    }, delay);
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
        `--host-resolver-rules=MAP http-only-fixture.org:443 127.0.0.1:9, MAP *:80 127.0.0.1:${plainPort}, MAP *:443 127.0.0.1:${tlsPort}`,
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

const redirectTo = (location) => ({ status: 302, headers: { location } });

export { readFixture, redirectTo, startFakeWeb };
