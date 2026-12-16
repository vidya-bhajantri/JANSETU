import 'dotenv/config';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';
import { seedInitialData } from './services/seedService.js';
import { startOverdueMonitor, stopOverdueMonitor } from './jobs/overdueCron.js';

const PORT = Number(process.env.PORT) || 3000;

export async function startServer() {
  await connectDB();
  await seedInitialData();
  await startOverdueMonitor();

  const app = createApp();
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[JanSetu] Server running on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = async (signal) => {
    console.log(`[JanSetu] Received ${signal}, shutting down cleanly...`);
    stopOverdueMonitor();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

  return { app, server };
}

// Allow running standalone via `node backend/server.js`
import { pathToFileURL } from 'url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer().catch((err) => {
    console.error('[JanSetu] Fatal startup error:', err);
    process.exit(1);
  });
}
