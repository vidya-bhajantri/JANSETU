import mongoose from 'mongoose';
import Complaint from '../models/Complaint.js';
import ComplaintHistory from '../models/ComplaintHistory.js';
import AssignmentHistory from '../models/AssignmentHistory.js';
import PenaltyRequest from '../models/PenaltyRequest.js';
import { createNotification, notifyAllAdmins } from '../services/notificationService.js';
import { formatDurationMinutes } from '../services/overdueService.js';

function cleanStr(val, maxLen = 2000) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export async function submitWorkerExplanation(req, res, next) {
  try {
    const complaintIdRaw = cleanStr(req.body.complaintId, 64);
    const penaltyIdRaw = cleanStr(req.body.penaltyId, 64);
    const reason = cleanStr(req.body.reason, 2000);
    const extensionRequested = req.body.extensionRequested === true || req.body.extensionRequested === 'true';
    const requestedNewDeadlineRaw = cleanStr(req.body.requestedNewDeadline, 64);

    if (reason.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a clear explanation (minimum 10 characters).',
      });
    }

    let requestedNewDeadline = null;
    if (extensionRequested) {
      requestedNewDeadline = new Date(requestedNewDeadlineRaw);
      if (Number.isNaN(requestedNewDeadline.getTime()) || requestedNewDeadline.getTime() <= Date.now() + 60 * 1000) {
        return res.status(400).json({
          success: false,
          message: 'Requested extension deadline must be a valid future date and time.',
        });
      }
    }

    let penalty = null;
    if (penaltyIdRaw && mongoose.Types.ObjectId.isValid(penaltyIdRaw)) {
      penalty = await PenaltyRequest.findById(penaltyIdRaw);
    }

    let complaint = null;
    if (penalty) {
      complaint = await Complaint.findById(penalty.complaintId);
    } else if (complaintIdRaw) {
      complaint = mongoose.Types.ObjectId.isValid(complaintIdRaw)
        ? await Complaint.findById(complaintIdRaw)
        : await Complaint.findOne({ complaintId: complaintIdRaw.toUpperCase() });
      if (complaint) {
        penalty = await PenaltyRequest.findOne({ complaintId: complaint._id }).sort({ createdAt: -1 });
      }
    }

    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Overdue complaint record not found.' });
    }

    const responsible = complaint.acceptedBy?.toString() || complaint.assignedWorker?.toString();
    if (req.user.role === 'worker' && responsible !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'You can only submit explanations for your own overdue assignments.',
      });
    }

    const uploadedFiles = Array.isArray(req.files) ? req.files : [];
    const evidenceUrls = uploadedFiles.map((f) => `/uploads/${f.filename}`);
    const now = new Date();

    if (!penalty) {
      const deadlineRef = complaint.expectedCompletion || now;
      const delayMins = Math.max(1, Math.round((now.getTime() - new Date(deadlineRef).getTime()) / 60000));
      penalty = await PenaltyRequest.create({
        complaintId: complaint._id,
        workerId: req.user._id,
        triggerDeadline: deadlineRef,
        acceptanceTimestamp: complaint.acceptedAt,
        originalDeadline: complaint.originalExpectedCompletion || deadlineRef,
        overdueAt: complaint.overdueAt || now,
        overdueDurationMinutes: delayMins,
        overdueDuration: formatDurationMinutes(delayMins),
        reason,
        supportingEvidence: evidenceUrls,
        extensionRequested,
        requestedNewDeadline,
        proposedFine: 500,
        status: 'EXPLANATION_SUBMITTED',
        auditTrail: [
          {
            action: 'WORKER_EXPLANATION_SUBMITTED',
            actorId: req.user._id,
            actorRole: 'worker',
            notes: `${reason}${extensionRequested ? ` (Extension requested until ${requestedNewDeadline.toISOString()})` : ''}`,
            timestamp: now,
          },
        ],
      });
    } else {
      if (['FINE_APPROVED', 'FINE_REJECTED', 'CLOSED_NO_FINE'].includes(penalty.status)) {
        return res.status(400).json({
          success: false,
          message: 'This accountability review case has already been finalized by an administrator.',
        });
      }

      penalty.reason = reason;
      if (evidenceUrls.length > 0) {
        penalty.supportingEvidence = [...penalty.supportingEvidence, ...evidenceUrls];
      }
      penalty.extensionRequested = extensionRequested;
      penalty.requestedNewDeadline = requestedNewDeadline;
      penalty.status = 'EXPLANATION_SUBMITTED';
      penalty.auditTrail.push({
        action: 'WORKER_EXPLANATION_SUBMITTED',
        actorId: req.user._id,
        actorRole: 'worker',
        notes: `${reason}${extensionRequested ? ` (Extension requested until ${requestedNewDeadline.toISOString()})` : ''}`,
        timestamp: now,
      });
      await penalty.save();
    }

    await notifyAllAdmins({
      title: `Accountability Explanation Submitted: ${complaint.complaintId}`,
      message: `${req.user.name} submitted an explanation${extensionRequested ? ' and extension request' : ''} for overdue complaint "${complaint.title}".`,
      type: 'penalty',
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
    });

    res.status(201).json({
      success: true,
      message: 'Explanation and supporting evidence submitted for administrator review.',
      penalty,
    });
  } catch (err) {
    next(err);
  }
}

export async function getPenalties(req, res, next) {
  try {
    const query = {};
    if (req.user.role === 'worker') {
      query.workerId = req.user._id;
    }

    const status = cleanStr(req.query.status, 40).toUpperCase();
    if (status && status !== 'ALL') {
      if (status === 'OPEN') {
        query.status = { $in: ['PENDING_REVIEW', 'EXPLANATION_SUBMITTED', 'MORE_INFO_REQUESTED'] };
      } else {
        query.status = status;
      }
    }

    const penalties = await PenaltyRequest.find(query)
      .populate('complaintId', 'complaintId title category location city priority status acceptedAt expectedCompletion originalExpectedCompletion overdueAt')
      .populate('workerId', 'name email phone department')
      .populate('reviewedBy', 'name email')
      .populate('auditTrail.actorId', 'name role')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, penalties });
  } catch (err) {
    next(err);
  }
}

export async function getPenaltyById(req, res, next) {
  try {
    const rawId = cleanStr(req.params.id, 64);
    if (!mongoose.Types.ObjectId.isValid(rawId)) {
      return res.status(400).json({ success: false, message: 'Invalid penalty case ID.' });
    }

    const penalty = await PenaltyRequest.findById(rawId)
      .populate('complaintId')
      .populate('workerId', 'name email phone department')
      .populate('reviewedBy', 'name email')
      .populate('auditTrail.actorId', 'name role')
      .lean();

    if (!penalty) {
      return res.status(404).json({ success: false, message: 'Accountability review case not found.' });
    }

    if (req.user.role === 'worker' && penalty.workerId?._id?.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You can only view your own accountability cases.',
      });
    }

    res.json({ success: true, penalty });
  } catch (err) {
    next(err);
  }
}

export async function reviewPenalty(req, res, next) {
  try {
    const rawId = cleanStr(req.params.id, 64);
    if (!mongoose.Types.ObjectId.isValid(rawId)) {
      return res.status(400).json({ success: false, message: 'Invalid penalty case ID.' });
    }

    const penalty = await PenaltyRequest.findById(rawId).populate('complaintId');
    if (!penalty) {
      return res.status(404).json({ success: false, message: 'Accountability review case not found.' });
    }

    if (penalty.workerId.toString() === req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Workers are strictly prohibited from reviewing or approving their own accountability cases.',
      });
    }

    const decisionType = cleanStr(req.body.decisionType, 40).toUpperCase();
    const adminDecision = cleanStr(req.body.adminDecision, 1500);
    const adminFindings = cleanStr(req.body.adminFindings, 2000);
    const approvedFine = Number(req.body.approvedFine ?? penalty.proposedFine ?? 0);
    const newDeadlineRaw = cleanStr(req.body.newDeadline, 64);

    const validDecisions = [
      'APPROVE_FINE',
      'REJECT_FINE',
      'REQUEST_EXPLANATION',
      'GRANT_EXTENSION',
      'CLOSE_NO_FINE',
    ];

    if (!validDecisions.includes(decisionType)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid decision type.',
      });
    }

    if (adminDecision.length < 5) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a decision reason (minimum 5 characters).',
      });
    }

    const now = new Date();
    const complaint = await Complaint.findById(penalty.complaintId._id || penalty.complaintId);
    const complaintCode = complaint?.complaintId || '';

    let workerNotifTitle = '';
    let workerNotifMsg = '';
    let workerNotifType = 'penalty';

    if (decisionType === 'APPROVE_FINE') {
      if (Number.isNaN(approvedFine) || approvedFine < 0) {
        return res.status(400).json({ success: false, message: 'Approved fine amount must be a valid non-negative number.' });
      }
      penalty.status = 'FINE_APPROVED';
      penalty.approvedFine = approvedFine;
      workerNotifTitle = `Fine Review Decision (Approved): ${complaintCode}`;
      workerNotifMsg = `Administrator approved a fine of INR ${approvedFine} for overdue assignment ${complaintCode}. Reason: ${adminDecision}`;
      workerNotifType = 'overdue';
    } else if (decisionType === 'REJECT_FINE') {
      penalty.status = 'FINE_REJECTED';
      penalty.approvedFine = 0;
      workerNotifTitle = `Fine Proposal Rejected: ${complaintCode}`;
      workerNotifMsg = `Administrator rejected the proposed fine for ${complaintCode}. Reason: ${adminDecision}`;
      workerNotifType = 'success';
    } else if (decisionType === 'REQUEST_EXPLANATION') {
      penalty.status = 'MORE_INFO_REQUESTED';
      workerNotifTitle = `Additional Explanation Requested: ${complaintCode}`;
      workerNotifMsg = `Administrator requested more details regarding overdue assignment ${complaintCode}: ${adminDecision}`;
      workerNotifType = 'warning';
    } else if (decisionType === 'GRANT_EXTENSION') {
      const extensionDate = new Date(newDeadlineRaw || penalty.requestedNewDeadline);
      if (Number.isNaN(extensionDate.getTime()) || extensionDate.getTime() <= now.getTime() + 60 * 1000) {
        return res.status(400).json({
          success: false,
          message: 'Granting an extension requires a valid future completion deadline.',
        });
      }

      penalty.status = 'EXTENSION_GRANTED';
      penalty.approvedFine = 0;

      if (complaint && !['COMPLETED', 'RESOLVED', 'REJECTED'].includes(complaint.status)) {
        const prevStatus = complaint.status;
        const prevDeadline = complaint.expectedCompletion;
        complaint.deadlineRevisions.push({
          previousDeadline: prevDeadline,
          newDeadline: extensionDate,
          reason: `Justified extension granted by admin: ${adminDecision}`,
          changedBy: req.user._id,
          changedAt: now,
        });
        complaint.expectedCompletion = extensionDate;
        complaint.status = 'IN_PROGRESS';
        complaint.overdueAt = null;
        complaint.overdueDurationMinutes = 0;
        complaint.upcomingAlertSent = false;
        await complaint.save();

        await ComplaintHistory.create({
          complaintId: complaint._id,
          complaintCode: complaint.complaintId,
          previousStatus: prevStatus,
          newStatus: 'IN_PROGRESS',
          updatedBy: req.user._id,
          actorRole: 'admin',
          remarks: `Justified deadline extension granted until ${extensionDate.toISOString()}. ${adminDecision}`,
          timestamp: now,
        });

        await AssignmentHistory.create({
          complaintId: complaint._id,
          workerId: penalty.workerId,
          deadline: extensionDate,
          action: 'DEADLINE_UPDATED',
          remarks: `Admin granted justified extension: ${adminDecision}`,
          timestamp: now,
        });
      }

      workerNotifTitle = `Deadline Extension Granted: ${complaintCode}`;
      workerNotifMsg = `Administrator granted a justified extension for ${complaintCode} until ${extensionDate.toISOString().replace('T', ' ').slice(0, 16)} UTC. Remarks: ${adminDecision}`;
      workerNotifType = 'success';
    } else if (decisionType === 'CLOSE_NO_FINE') {
      penalty.status = 'CLOSED_NO_FINE';
      penalty.approvedFine = 0;
      workerNotifTitle = `Accountability Case Closed (No Fine): ${complaintCode}`;
      workerNotifMsg = `Administrator closed the accountability case for ${complaintCode} without a fine. Remarks: ${adminDecision}`;
      workerNotifType = 'success';
    }

    penalty.adminDecision = adminDecision;
    penalty.adminFindings = adminFindings;
    penalty.reviewedBy = req.user._id;
    penalty.reviewedAt = now;
    penalty.auditTrail.push({
      action: `ADMIN_${decisionType}`,
      actorId: req.user._id,
      actorRole: 'admin',
      notes: `${adminDecision}${adminFindings ? ` | Findings: ${adminFindings}` : ''}${decisionType === 'APPROVE_FINE' ? ` | Approved Fine: INR ${penalty.approvedFine}` : ''}`,
      timestamp: now,
    });

    await penalty.save();

    await createNotification({
      userId: penalty.workerId,
      title: workerNotifTitle,
      message: workerNotifMsg,
      type: workerNotifType,
      complaintId: complaint?._id || null,
      complaintCode,
    });

    res.json({
      success: true,
      message: `Accountability decision (${penalty.status.replace(/_/g, ' ')}) recorded successfully.`,
      penalty,
    });
  } catch (err) {
    next(err);
  }
}
