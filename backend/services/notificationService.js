import Notification from '../models/Notification.js';
import User from '../models/User.js';

export async function createNotification({
  userId,
  title,
  message,
  type = 'info',
  complaintId = null,
  complaintCode = '',
  dedupeKey = undefined,
}) {
  if (!userId) return null;
  try {
    const payload = { userId, title, message, type, complaintId, complaintCode };
    if (dedupeKey) payload.dedupeKey = dedupeKey;
    return await Notification.create(payload);
  } catch (err) {
    if (err && err.code === 11000) return null;
    console.error('[NotificationService] Failed to create notification:', err.message);
    return null;
  }
}

export async function notifyAllAdmins({
  title,
  message,
  type = 'info',
  complaintId = null,
  complaintCode = '',
  dedupeKeyPrefix = '',
}) {
  const admins = await User.find({ role: 'admin', isActive: true }).select('_id');
  const results = [];
  for (const admin of admins) {
    const dedupeKey = dedupeKeyPrefix ? `${dedupeKeyPrefix}:${admin._id.toString()}` : undefined;
    const n = await createNotification({
      userId: admin._id,
      title,
      message,
      type,
      complaintId,
      complaintCode,
      dedupeKey,
    });
    if (n) results.push(n);
  }
  return results;
}
