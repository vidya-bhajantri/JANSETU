import mongoose from 'mongoose';
import Complaint from '../models/Complaint.js';
import ComplaintHistory from '../models/ComplaintHistory.js';
import PenaltyRequest from '../models/PenaltyRequest.js';
import { createNotification } from '../services/notificationService.js';

function cleanStr(val, maxLen = 1000) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export async function getWorkerDashboard(req, res, next) {
  try {
    const workerId = req.user._id;
    const assignments = await Complaint.find({
      $or: [{ assignedWorker: workerId }, { acceptedBy: workerId }],
    })
      .populate('citizenId', 'name phone')
      .sort({ updatedAt: -1 })
      .lean();

    const stats = {
      totalAssignments: assignments.length,
      newAssignments: assignments.filter((c) => c.status === 'ASSIGNED').length,
      accepted: assignments.filter((c) => c.status === 'ACCEPTED').length,
      inProgress: assignments.filter((c) => c.status === 'IN_PROGRESS').length,
      completed: assignments.filter((c) => ['COMPLETED', 'RESOLVED'].includes(c.status)).length,
      overdue: assignments.filter((c) => c.status === 'OVERDUE').length,
    };

    const penaltiesCount = await PenaltyRequest.countDocuments({
      workerId,
      status: { $in: ['PENDING_REVIEW', 'MORE_INFO_REQUESTED'] },
    });

    res.json({
      success: true,
      stats: { ...stats, pendingAccountability: penaltiesCount },
      upcomingDeadlines: assignments
        .filter((c) => ['ACCEPTED', 'IN_PROGRESS', 'OVERDUE'].includes(c.status) && c.expectedCompletion)
        .sort((a, b) => new Date(a.expectedCompletion) - new Date(b.expectedCompletion))
        .slice(0, 6),
    });
  } catch (err) {
    next(err);
  }
}

export async function getWorkerAssignments(req, res, next) {
  try {
    const workerId = req.user._id;
    const query = {
      $or: [{ assignedWorker: workerId }, { acceptedBy: workerId }],
    };

    const status = cleanStr(req.query.status, 40).toUpperCase();
    if (status && status !== 'ALL') {
      if (status === 'COMPLETED_ALL') {
        query.status = { $in: ['COMPLETED', 'RESOLVED'] };
      } else {
        query.status = status;
      }
    }

    const assignments = await Complaint.find(query)
      .populate('citizenId', 'name email phone')
      .populate('verifiedBy', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, assignments });
  } catch (err) {
    next(err);
  }
}

export async function updateAssignmentProgress(req, res, next) {
  try {
    const rawId = cleanStr(req.params.id, 64);
    const complaint = mongoose.Types.ObjectId.isValid(rawId)
      ? await Complaint.findById(rawId)
      : await Complaint.findOne({ complaintId: rawId.toUpperCase() });

    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Assignment not found.' });
    }

    const responsible = complaint.acceptedBy?.toString() || complaint.assignedWorker?.toString();
    if (responsible !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You are not the responsible worker for this assignment.',
      });
    }

    if (!['ACCEPTED', 'IN_PROGRESS', 'OVERDUE'].includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot update progress while status is ${complaint.status}.`,
      });
    }

    const description = cleanStr(req.body.description, 1000);
    const action = cleanStr(req.body.action, 40).toUpperCase();
    if (action !== 'START_WORK' && description.length < 5) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a progress description (minimum 5 characters).',
      });
    }

    const uploadedFiles = Array.isArray(req.files) ? req.files : [];
    const images = uploadedFiles.map((f) => `/uploads/${f.filename}`);

    const previousStatus = complaint.status;
    const now = new Date();
    const isStarting = complaint.status === 'ACCEPTED';

    if (isStarting) {
      complaint.status = 'IN_PROGRESS';
    }

    const entryText = description || 'Field work commenced on site.';

    complaint.progressUpdates.push({
      description: entryText,
      images,
      updatedBy: req.user._id,
      timestamp: now,
    });

    await complaint.save();

    await ComplaintHistory.create({
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
      previousStatus,
      newStatus: complaint.status,
      updatedBy: req.user._id,
      actorRole: 'worker',
      remarks: entryText,
      timestamp: now,
    });

    if (isStarting) {
      await createNotification({
        userId: complaint.citizenId,
        title: `Work Started: ${complaint.complaintId}`,
        message: `Field worker ${req.user.name} has started work on "${complaint.title}".`,
        type: 'info',
        complaintId: complaint._id,
        complaintCode: complaint.complaintId,
      });
    }

    res.json({
      success: true,
      message: isStarting
        ? `Work started on ${complaint.complaintId}.`
        : `Progress update recorded for ${complaint.complaintId}.`,
      complaint,
    });
  } catch (err) {
    next(err);
  }
}
