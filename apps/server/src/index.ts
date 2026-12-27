import { loadConfig, loadEnvFiles } from './config';
import { buildServer } from './server';

async function main() {
  loadEnvFiles();
  const config = loadConfig();
  const server = await buildServer(config);

  server.http.listen(config.port, config.host, () => {
    console.log(`[server] listening on http://localhost:${config.port} (database: ${server.db.kind})`);
    if (!config.adminToken) console.log('[server] admin panel disabled: set ADMIN_TOKEN to enable it');
  });

  let closing = false;
  const stop = (signal: string) => {
    if (closing) return;
    closing = true;
    console.log(`[server] ${signal}, shutting down`);
    const force = setTimeout(() => process.exit(1), 8000);
    force.unref();
    server
      .close()
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
}

main().catch((err) => {
  console.error('[server] failed to start:', (err as Error).message);
  process.exit(1);
});
