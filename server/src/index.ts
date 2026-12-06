/* index.ts — process entry point for PinchTube. */

import { config } from './config.js';
import { createApp } from './app/create-app.js';
import { installGracefulShutdown, logSetupCode, startBackgroundServices } from './app/lifecycle.js';

async function main(): Promise<void> {
  const app = await createApp();
  await startBackgroundServices(app);

  // config.host is the address inside the container; compose ports decide who can reach it.
  await app.listen({ port: config.port, host: config.host });
  app.log.info(`PinchTube listening on http://${config.host}:${config.port}`);

  logSetupCode(app);
  installGracefulShutdown(app);
}

// A startup failure (e.g. the port is taken) ends the process so Docker shows it.
main().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
