import cron from 'node-cron';
import { checkOverdueAssignments } from '../services/overdueService.js';

let cronTask = null;

export async function startOverdueMonitor() {
  try {
    const initial = await checkOverdueAssignments();
    console.log(
      `[JanSetu Cron] Startup overdue check complete (newlyOverdue=${initial.newlyOverdue}, refreshed=${initial.refreshedDurations})`
    );
  } catch (err) {
    console.error('[JanSetu Cron] Initial overdue check error:', err.message);
  }

  if (cronTask) {
    cronTask.stop();
  }

  cronTask = cron.schedule(
    '* * * * *',
    async () => {
      try {
        const result = await checkOverdueAssignments();
        if (result.newlyOverdue > 0 || result.upcomingAlerts > 0) {
          console.log(
            `[JanSetu Cron] Tick: newlyOverdue=${result.newlyOverdue}, upcomingAlerts=${result.upcomingAlerts}`
          );
        }
      } catch (err) {
        console.error('[JanSetu Cron] Scheduled check error:', err.message);
      }
    },
    { timezone: 'UTC' }
  );

  console.log('[JanSetu Cron] Automatic overdue monitor active (interval: 1 minute, UTC)');
  return cronTask;
}

export function stopOverdueMonitor() {
  if (cronTask) {
    cronTask.stop();
    cronTask = null;
  }
}
