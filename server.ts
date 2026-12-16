import 'dotenv/config';
import { startServer } from './backend/server.js';

startServer().catch((err: unknown) => {
  console.error('[JanSetu] Failed to boot server:', err);
  process.exit(1);
});
