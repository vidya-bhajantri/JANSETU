import Complaint from '../models/Complaint.js';
import ComplaintHistory from '../models/ComplaintHistory.js';
import AssignmentHistory from '../models/AssignmentHistory.js';
import PenaltyRequest from '../models/PenaltyRequest.js';
import { createNotification, notifyAllAdmins } from './notificationService.js';

const PRIORITY_PROPOSED_FINES = {
  Low: 250,
  Medium: 500,
  High: 1000,
  Urgent: 1500,
};

export function formatDurationMinutes(totalMinutes) {
  const mins = Math.max(0, Math.floor(totalMinutes));
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'}`;
  const days = Math.floor(mins / (60 * 24));
  const hours = Math.floor((mins % (60 * 24)) / 60);
  const remMins = mins % 60;
  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (remMins > 0 && days === 0) parts.push(`${remMins}m`);
  return parts.join(' ');
}

let isRunning = false;

export async function checkOverdueAssignments() {
  if (isRunning) {
    return { skipped: true, newlyOverdue: 0, upcomingAlerts: 0, refreshedDurations: 0 };
  }
  isRunning = true;

  const now = new Date();
  let newlyOverdue = 0;
  let upcomingAlerts = 0;
  let refreshedDurations = 0;

  try {
    const sixHoursFromNow = new Date(now.getTime() + 6 * 60 * 60 * 1000);
    const upcomingCandidates = await Complaint.find({
      status: { $in: ['ACCEPTED', 'IN_PROGRESS'] },
      expectedCompletion: { $gt: now, $lte: sixHoursFromNow },
      upcomingAlertSent: false,
    }).select('_id complaintId title acceptedBy assignedWorker expectedCompletion');

    for (const item of upcomingCandidates) {
      const updated = await Complaint.findOneAndUpdate(
        {
          _id: item._id,
          status: { $in: ['ACCEPTED', 'IN_PROGRESS'] },
          upcomingAlertSent: false,
        },
        { $set: { upcomingAlertSent: true } },
        { new: true }
      );
      if (!updated) continue;

      const workerId = updated.acceptedBy || updated.assignedWorker;
      if (workerId) {
        await createNotification({
          userId: workerId,
          title: 'Upcoming Assignment Deadline',
          message: `Complaint ${updated.complaintId} ("${updated.title}") is due at ${updated.expectedCompletion.toISOString().replace('T', ' ').slice(0, 16)} UTC.`,
          type: 'warning',
          complaintId: updated._id,
          complaintCode: updated.complaintId,
          dedupeKey: `upcoming:${updated._id.toString()}:${updated.expectedCompletion.toISOString()}`,
        });
        upcomingAlerts += 1;
      }
    }

    const overdueCandidates = await Complaint.find({
      status: { $in: ['ACCEPTED', 'IN_PROGRESS'] },
      expectedCompletion: { $ne: null, $lt: now },
      completedAt: null,
    }).select('_id status complaintId title priority acceptedBy assignedWorker acceptedAt expectedCompletion originalExpectedCompletion');

    for (const candidate of overdueCandidates) {
      const previousStatus = candidate.status;
      const delayMins = Math.max(
        1,
        Math.round((now.getTime() - new Date(candidate.expectedCompletion).getTime()) / 60000)
      );

      const updated = await Complaint.findOneAndUpdate(
        {
          _id: candidate._id,
          status: { $in: ['ACCEPTED', 'IN_PROGRESS'] },
          expectedCompletion: { $lt: now },
          completedAt: null,
        },
        {
          $set: {
            status: 'OVERDUE',
            overdueAt: now,
            overdueDurationMinutes: delayMins,
          },
        },
        { new: true }
      );

      if (!updated) continue;

      const responsibleWorkerId = updated.acceptedBy || updated.assignedWorker;
      const durationStr = formatDurationMinutes(delayMins);
      const triggerDeadline = new Date(updated.expectedCompletion);

      await ComplaintHistory.create({
        complaintId: updated._id,
        complaintCode: updated.complaintId,
        previousStatus,
        newStatus: 'OVERDUE',
        updatedBy: null,
        actorRole: 'system',
        remarks: `Automatic deadline monitor marked assignment OVERDUE (expected completion: ${triggerDeadline.toISOString()}, delay: ${durationStr}).`,
        timestamp: now,
      });

      if (responsibleWorkerId) {
        await AssignmentHistory.create({
          complaintId: updated._id,
          workerId: responsibleWorkerId,
          acceptedAt: updated.acceptedAt,
          deadline: triggerDeadline,
          action: 'OVERDUE',
          remarks: `Deadline exceeded by ${durationStr}. Accountability review case initiated.`,
          timestamp: now,
        });

        const proposedFine = PRIORITY_PROPOSED_FINES[updated.priority] || 500;
        let penaltyCreated = false;
        try {
          await PenaltyRequest.create({
            complaintId: updated._id,
            workerId: responsibleWorkerId,
            triggerDeadline,
            acceptanceTimestamp: updated.acceptedAt,
            originalDeadline: updated.originalExpectedCompletion || triggerDeadline,
            overdueAt: now,
            overdueDurationMinutes: delayMins,
            overdueDuration: durationStr,
            proposedFine,
            approvedFine: 0,
            status: 'PENDING_REVIEW',
            auditTrail: [
              {
                action: 'AUTO_CREATED_ON_OVERDUE',
                actorId: null,
                actorRole: 'system',
                notes: `Automatically opened pending accountability review for ${updated.complaintId}. Overdue by ${durationStr}. No fine is finalized until an authorized administrator reviews the worker's explanation and evidence.`,
                timestamp: now,
              },
            ],
          });
          penaltyCreated = true;
        } catch (err) {
          if (err && err.code !== 11000) {
            console.error('[OverdueService] Failed creating PenaltyRequest:', err.message);
          }
        }

        const dedupeBase = `overdue:${updated._id.toString()}:${triggerDeadline.toISOString()}`;

        await createNotification({
          userId: responsibleWorkerId,
          title: `Overdue Alert: ${updated.complaintId}`,
          message: `Assignment "${updated.title}" has passed its expected completion deadline by ${durationStr}. Please submit an explanation or extension request under Worker Accountability.`,
          type: 'overdue',
          complaintId: updated._id,
          complaintCode: updated.complaintId,
          dedupeKey: `${dedupeBase}:worker:${responsibleWorkerId.toString()}`,
        });

        await notifyAllAdmins({
          title: `Overdue Assignment & Fine Review: ${updated.complaintId}`,
          message: `Complaint "${updated.title}" exceeded its deadline (${durationStr} overdue). ${penaltyCreated ? 'A pending accountability review case has been created for your review.' : ''}`,
          type: 'overdue',
          complaintId: updated._id,
          complaintCode: updated.complaintId,
          dedupeKeyPrefix: `${dedupeBase}:admin`,
        });
      }

      newlyOverdue += 1;
    }

    const activeOverdue = await Complaint.find({
      status: 'OVERDUE',
      expectedCompletion: { $ne: null },
      completedAt: null,
    });

    for (const item of activeOverdue) {
      const delayMins = Math.max(
        1,
        Math.round((now.getTime() - new Date(item.expectedCompletion).getTime()) / 60000)
      );
      const durationStr = formatDurationMinutes(delayMins);

      if (Math.abs(delayMins - (item.overdueDurationMinutes || 0)) >= 1) {
        item.overdueDurationMinutes = delayMins;
        await item.save();
        refreshedDurations += 1;
      }

      const responsibleWorkerId = item.acceptedBy || item.assignedWorker;
      if (responsibleWorkerId) {
        const triggerDeadline = new Date(item.expectedCompletion);
        const existingPenalty = await PenaltyRequest.findOne({
          complaintId: item._id,
          triggerDeadline,
        });

        if (!existingPenalty) {
          try {
            await PenaltyRequest.create({
              complaintId: item._id,
              workerId: responsibleWorkerId,
              triggerDeadline,
              acceptanceTimestamp: item.acceptedAt,
              originalDeadline: item.originalExpectedCompletion || triggerDeadline,
              overdueAt: item.overdueAt || now,
              overdueDurationMinutes: delayMins,
              overdueDuration: durationStr,
              proposedFine: PRIORITY_PROPOSED_FINES[item.priority] || 500,
              approvedFine: 0,
              status: 'PENDING_REVIEW',
              auditTrail: [
                {
                  action: 'RECOVERED_ON_STARTUP',
                  actorId: null,
                  actorRole: 'system',
                  notes: `Recovered pending accountability review for overdue complaint ${item.complaintId}.`,
                  timestamp: now,
                },
              ],
            });
          } catch (err) {
            if (err && err.code !== 11000) {
              console.error('[OverdueService] Recovery creation failed:', err.message);
            }
          }
        } else if (['PENDING_REVIEW', 'EXPLANATION_SUBMITTED', 'MORE_INFO_REQUESTED'].includes(existingPenalty.status)) {
          existingPenalty.overdueDurationMinutes = delayMins;
          existingPenalty.overdueDuration = durationStr;
          await existingPenalty.save();
        }
      }
    }

    return { skipped: false, newlyOverdue, upcomingAlerts, refreshedDurations };
  } finally {
    isRunning = false;
  }
}
