import crypto from 'crypto';
import mongoose from 'mongoose';
import Complaint, { COMPLAINT_CATEGORIES, COMPLAINT_PRIORITIES } from '../models/Complaint.js';
import ComplaintHistory from '../models/ComplaintHistory.js';
import AssignmentHistory from '../models/AssignmentHistory.js';
import PenaltyRequest from '../models/PenaltyRequest.js';
import User from '../models/User.js';
import { createNotification, notifyAllAdmins } from '../services/notificationService.js';

function cleanStr(val, maxLen = 500) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

async function generateUniqueComplaintId() {
  const year = new Date().getUTCFullYear();
  for (let i = 0; i < 6; i += 1) {
    const rand = crypto.randomInt(1000, 9999);
    const code = `JS-${year}-${rand}`;
    const exists = await Complaint.exists({ complaintId: code });
    if (!exists) return code;
  }
  return `JS-${year}-${Date.now().toString().slice(-6)}`;
}

async function findComplaintByIdOrCode(idParam) {
  const raw = cleanStr(idParam, 64);
  if (!raw) return null;
  if (mongoose.Types.ObjectId.isValid(raw)) {
    const byId = await Complaint.findById(raw);
    if (byId) return byId;
  }
  return Complaint.findOne({ complaintId: raw.toUpperCase() });
}

export async function createComplaint(req, res, next) {
  try {
    const title = cleanStr(req.body.title, 160);
    const description = cleanStr(req.body.description, 2500);
    const category = cleanStr(req.body.category, 80);
    const location = cleanStr(req.body.location, 250);
    const district = cleanStr(req.body.district, 100);
    const city = cleanStr(req.body.city, 100);

    if (title.length < 4) {
      return res.status(400).json({ success: false, message: 'Complaint title must be at least 4 characters.' });
    }
    if (description.length < 10) {
      return res.status(400).json({ success: false, message: 'Please provide a detailed description (minimum 10 characters).' });
    }
    if (!COMPLAINT_CATEGORIES.includes(category)) {
      return res.status(400).json({ success: false, message: 'Please select a valid complaint category.' });
    }
    if (!location || !district || !city) {
      return res.status(400).json({ success: false, message: 'Location, district, and city are required.' });
    }

    const uploadedFiles = Array.isArray(req.files) ? req.files : [];
    const images = uploadedFiles.map((f) => `/uploads/${f.filename}`);

    const complaintId = await generateUniqueComplaintId();
    const complaint = await Complaint.create({
      complaintId,
      citizenId: req.user._id,
      title,
      description,
      category,
      location,
      district,
      city,
      images,
      status: 'SUBMITTED',
      priority: 'Medium',
    });

    await ComplaintHistory.create({
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
      previousStatus: null,
      newStatus: 'SUBMITTED',
      updatedBy: req.user._id,
      actorRole: 'citizen',
      remarks: 'Complaint submitted by citizen.',
    });

    await createNotification({
      userId: req.user._id,
      title: `Complaint Registered: ${complaint.complaintId}`,
      message: `Your complaint "${complaint.title}" has been registered and is awaiting administrative review.`,
      type: 'success',
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
    });

    await notifyAllAdmins({
      title: `New Complaint Submitted: ${complaint.complaintId}`,
      message: `${req.user.name} reported "${complaint.title}" under ${complaint.category} (${complaint.city}).`,
      type: 'info',
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
    });

    return res.status(201).json({
      success: true,
      message: `Complaint ${complaint.complaintId} submitted successfully.`,
      complaint,
    });
  } catch (err) {
    next(err);
  }
}

export async function getComplaints(req, res, next) {
  try {
    const query = {};
    if (req.user.role === 'citizen') {
      query.citizenId = req.user._id;
    } else if (req.user.role === 'worker') {
      query.$or = [{ assignedWorker: req.user._id }, { acceptedBy: req.user._id }];
    }

    const statusFilter = cleanStr(req.query.status, 40);
    if (statusFilter && statusFilter !== 'ALL') {
      query.status = statusFilter;
    }

    const categoryFilter = cleanStr(req.query.category, 80);
    if (categoryFilter && COMPLAINT_CATEGORIES.includes(categoryFilter)) {
      query.category = categoryFilter;
    }

    const search = cleanStr(req.query.search, 100);
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      const searchCond = [{ complaintId: regex }, { title: regex }, { location: regex }, { city: regex }];
      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: searchCond }];
        delete query.$or;
      } else {
        query.$or = searchCond;
      }
    }

    const complaints = await Complaint.find(query)
      .populate('citizenId', 'name email phone')
      .populate('assignedWorker', 'name email phone department')
      .populate('acceptedBy', 'name email phone department')
      .populate('verifiedBy', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    const baseScope =
      req.user.role === 'citizen'
        ? { citizenId: req.user._id }
        : req.user.role === 'worker'
        ? { $or: [{ assignedWorker: req.user._id }, { acceptedBy: req.user._id }] }
        : {};

    const allScoped = await Complaint.find(baseScope).select('status').lean();
    const stats = {
      total: allScoped.length,
      pending: allScoped.filter((c) => ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'ASSIGNED'].includes(c.status)).length,
      inProgress: allScoped.filter((c) => ['ACCEPTED', 'IN_PROGRESS', 'COMPLETED'].includes(c.status)).length,
      resolved: allScoped.filter((c) => c.status === 'RESOLVED').length,
      overdue: allScoped.filter((c) => c.status === 'OVERDUE').length,
      rejected: allScoped.filter((c) => c.status === 'REJECTED').length,
    };

    res.json({ success: true, complaints, stats });
  } catch (err) {
    next(err);
  }
}

export async function getComplaintById(req, res, next) {
  try {
    const raw = cleanStr(req.params.id, 64);
    let complaint = null;
    if (mongoose.Types.ObjectId.isValid(raw)) {
      complaint = await Complaint.findById(raw)
        .populate('citizenId', 'name email phone address')
        .populate('assignedWorker', 'name email phone department')
        .populate('acceptedBy', 'name email phone department')
        .populate('verifiedBy', 'name email')
        .populate('progressUpdates.updatedBy', 'name role')
        .populate('deadlineRevisions.changedBy', 'name role')
        .lean();
    }
    if (!complaint) {
      complaint = await Complaint.findOne({ complaintId: raw.toUpperCase() })
        .populate('citizenId', 'name email phone address')
        .populate('assignedWorker', 'name email phone department')
        .populate('acceptedBy', 'name email phone department')
        .populate('verifiedBy', 'name email')
        .populate('progressUpdates.updatedBy', 'name role')
        .populate('deadlineRevisions.changedBy', 'name role')
        .lean();
    }

    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found.' });
    }

    if (req.user.role === 'citizen') {
      const ownerId = complaint.citizenId?._id?.toString() || complaint.citizenId?.toString();
      if (ownerId !== req.user._id.toString()) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Citizens can only access their own complaints.',
        });
      }
    } else if (req.user.role === 'worker') {
      const assignedId = complaint.assignedWorker?._id?.toString() || complaint.assignedWorker?.toString();
      const acceptedId = complaint.acceptedBy?._id?.toString() || complaint.acceptedBy?.toString();
      if (assignedId !== req.user._id.toString() && acceptedId !== req.user._id.toString()) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. This complaint is not assigned to you.',
        });
      }
    }

    const [history, assignmentHistory, penalties] = await Promise.all([
      ComplaintHistory.find({ complaintId: complaint._id })
        .populate('updatedBy', 'name role')
        .sort({ timestamp: 1 })
        .lean(),
      AssignmentHistory.find({ complaintId: complaint._id })
        .populate('workerId', 'name email department')
        .populate('previousWorkerId', 'name email')
        .sort({ timestamp: 1 })
        .lean(),
      req.user.role === 'citizen'
        ? Promise.resolve([])
        : PenaltyRequest.find({ complaintId: complaint._id })
            .populate('workerId', 'name email department')
            .populate('reviewedBy', 'name email')
            .sort({ createdAt: -1 })
            .lean(),
    ]);

    res.json({ success: true, complaint, history, assignmentHistory, penalties });
  } catch (err) {
    next(err);
  }
}

export async function updateComplaintStatus(req, res, next) {
  try {
    const complaint = await findComplaintByIdOrCode(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found.' });
    }

    const targetStatus = cleanStr(req.body.status, 40).toUpperCase();
    const remarks = cleanStr(req.body.remarks, 1000);
    const priority = cleanStr(req.body.priority, 20);

    if (!['UNDER_REVIEW', 'APPROVED', 'REJECTED'].includes(targetStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be UNDER_REVIEW, APPROVED, or REJECTED.',
      });
    }

    if (targetStatus === 'REJECTED' && remarks.length < 5) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a clear rejection reason (minimum 5 characters).',
      });
    }

    if (priority && COMPLAINT_PRIORITIES.includes(priority)) {
      complaint.priority = priority;
    }

    const previousStatus = complaint.status;
    complaint.status = targetStatus;
    if (targetStatus === 'REJECTED') {
      complaint.rejectionReason = remarks;
    }
    await complaint.save();

    await ComplaintHistory.create({
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
      previousStatus,
      newStatus: targetStatus,
      updatedBy: req.user._id,
      actorRole: 'admin',
      remarks: remarks || `Status updated to ${targetStatus} by administrator.`,
    });

    await createNotification({
      userId: complaint.citizenId,
      title: `Complaint ${targetStatus === 'APPROVED' ? 'Approved' : targetStatus === 'REJECTED' ? 'Rejected' : 'Under Review'}: ${complaint.complaintId}`,
      message:
        targetStatus === 'REJECTED'
          ? `Your complaint "${complaint.title}" was rejected. Reason: ${remarks}`
          : targetStatus === 'APPROVED'
          ? `Your complaint "${complaint.title}" has been approved (Priority: ${complaint.priority}) and will be assigned to a field worker.`
          : `Your complaint "${complaint.title}" is now under administrative review.`,
      type: targetStatus === 'REJECTED' ? 'warning' : 'info',
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
    });

    res.json({
      success: true,
      message: `Complaint ${complaint.complaintId} updated to ${targetStatus}.`,
      complaint,
    });
  } catch (err) {
    next(err);
  }
}

export async function assignWorker(req, res, next) {
  try {
    const complaint = await findComplaintByIdOrCode(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found.' });
    }

    if (!['APPROVED', 'ASSIGNED', 'SUBMITTED', 'UNDER_REVIEW'].includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot assign worker while complaint status is ${complaint.status}.`,
      });
    }

    const workerId = cleanStr(req.body.workerId, 64);
    const priority = cleanStr(req.body.priority, 20);
    const remarks = cleanStr(req.body.remarks, 500);

    if (!mongoose.Types.ObjectId.isValid(workerId)) {
      return res.status(400).json({ success: false, message: 'Valid worker selection is required.' });
    }

    const worker = await User.findOne({ _id: workerId, role: 'worker', isActive: true });
    if (!worker) {
      return res.status(404).json({ success: false, message: 'Selected field worker was not found or is inactive.' });
    }

    const previousStatus = complaint.status;
    const previousWorkerId = complaint.assignedWorker || null;
    const now = new Date();

    if (priority && COMPLAINT_PRIORITIES.includes(priority)) {
      complaint.priority = priority;
    }

    complaint.assignedWorker = worker._id;
    complaint.assignedAt = now;
    complaint.acceptedBy = null;
    complaint.acceptedAt = null;
    complaint.status = 'ASSIGNED';
    await complaint.save();

    await ComplaintHistory.create({
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
      previousStatus,
      newStatus: 'ASSIGNED',
      updatedBy: req.user._id,
      actorRole: 'admin',
      remarks: remarks || `Assigned to field worker ${worker.name} (${worker.department || 'Field Operations'}).`,
    });

    await AssignmentHistory.create({
      complaintId: complaint._id,
      workerId: worker._id,
      previousWorkerId,
      assignedAt: now,
      action: previousWorkerId ? 'REASSIGNED' : 'ASSIGNED',
      remarks: remarks || `Assigned by administrator ${req.user.name}.`,
      timestamp: now,
    });

    await createNotification({
      userId: worker._id,
      title: `New Assignment: ${complaint.complaintId}`,
      message: `You have been assigned "${complaint.title}" (${complaint.category}, Priority: ${complaint.priority}) at ${complaint.location}. Please review and accept with an expected completion deadline.`,
      type: 'info',
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
    });

    await createNotification({
      userId: complaint.citizenId,
      title: `Field Worker Assigned: ${complaint.complaintId}`,
      message: `Field worker ${worker.name} has been assigned to your complaint "${complaint.title}".`,
      type: 'info',
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
    });

    const populated = await Complaint.findById(complaint._id)
      .populate('assignedWorker', 'name email phone department')
      .lean();

    res.json({
      success: true,
      message: `Complaint ${complaint.complaintId} assigned to ${worker.name}.`,
      complaint: populated,
    });
  } catch (err) {
    next(err);
  }
}

export async function acceptAssignment(req, res, next) {
  try {
    const rawId = cleanStr(req.params.id, 64);
    const deadlineInput = cleanStr(req.body.expectedCompletion, 64);
    if (!deadlineInput) {
      return res.status(400).json({
        success: false,
        message: 'Expected completion date and time are required when accepting an assignment.',
      });
    }

    const deadlineDate = new Date(deadlineInput);
    const now = new Date();
    if (Number.isNaN(deadlineDate.getTime()) || deadlineDate.getTime() <= now.getTime() + 60 * 1000) {
      return res.status(400).json({
        success: false,
        message: 'Expected completion deadline must be a valid future date and time.',
      });
    }

    const filterId = mongoose.Types.ObjectId.isValid(rawId)
      ? { _id: rawId }
      : { complaintId: rawId.toUpperCase() };

    const accepted = await Complaint.findOneAndUpdate(
      {
        ...filterId,
        status: 'ASSIGNED',
        acceptedBy: null,
        $or: [{ assignedWorker: req.user._id }, { assignedWorker: null }],
      },
      {
        $set: {
          status: 'ACCEPTED',
          assignedWorker: req.user._id,
          acceptedBy: req.user._id,
          acceptedAt: now,
          originalExpectedCompletion: deadlineDate,
          expectedCompletion: deadlineDate,
          upcomingAlertSent: false,
          overdueAt: null,
          overdueDurationMinutes: 0,
        },
      },
      { new: true }
    );

    if (!accepted) {
      return res.status(409).json({
        success: false,
        message: 'This assignment has already been accepted by another worker or is no longer open for acceptance.',
      });
    }

    await ComplaintHistory.create({
      complaintId: accepted._id,
      complaintCode: accepted.complaintId,
      previousStatus: 'ASSIGNED',
      newStatus: 'ACCEPTED',
      updatedBy: req.user._id,
      actorRole: 'worker',
      remarks: `Accepted by ${req.user.name}. Expected completion deadline set to ${deadlineDate.toISOString()}.`,
      timestamp: now,
    });

    await AssignmentHistory.create({
      complaintId: accepted._id,
      workerId: req.user._id,
      assignedAt: accepted.assignedAt,
      acceptedAt: now,
      deadline: deadlineDate,
      action: 'ACCEPTED',
      remarks: `Worker committed to completion by ${deadlineDate.toISOString()}.`,
      timestamp: now,
    });

    await createNotification({
      userId: req.user._id,
      title: `Assignment Accepted: ${accepted.complaintId}`,
      message: `You accepted "${accepted.title}". Target deadline: ${deadlineDate.toISOString().replace('T', ' ').slice(0, 16)} UTC.`,
      type: 'success',
      complaintId: accepted._id,
      complaintCode: accepted.complaintId,
    });

    await createNotification({
      userId: accepted.citizenId,
      title: `Assignment Accepted by Field Worker: ${accepted.complaintId}`,
      message: `${req.user.name} accepted your complaint "${accepted.title}" with expected completion by ${deadlineDate.toISOString().replace('T', ' ').slice(0, 16)} UTC.`,
      type: 'info',
      complaintId: accepted._id,
      complaintCode: accepted.complaintId,
    });

    await notifyAllAdmins({
      title: `Worker Accepted Assignment: ${accepted.complaintId}`,
      message: `${req.user.name} accepted "${accepted.title}" with target deadline ${deadlineDate.toISOString().replace('T', ' ').slice(0, 16)} UTC.`,
      type: 'info',
      complaintId: accepted._id,
      complaintCode: accepted.complaintId,
    });

    res.json({
      success: true,
      message: `Assignment ${accepted.complaintId} accepted successfully.`,
      complaint: accepted,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateDeadline(req, res, next) {
  try {
    const complaint = await findComplaintByIdOrCode(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found.' });
    }

    if (['COMPLETED', 'RESOLVED', 'REJECTED'].includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: 'Cannot modify deadline for a completed, resolved, or rejected complaint.',
      });
    }

    if (req.user.role === 'worker') {
      if (complaint.status === 'OVERDUE') {
        return res.status(403).json({
          success: false,
          message: 'Overdue deadlines can only be extended by an administrator through the Worker Accountability review process.',
        });
      }
      const responsible = complaint.acceptedBy?.toString() || complaint.assignedWorker?.toString();
      if (responsible !== req.user._id.toString()) {
        return res.status(403).json({ success: false, message: 'You are not the responsible worker for this assignment.' });
      }
    }

    const newDeadlineInput = cleanStr(req.body.expectedCompletion, 64);
    const reason = cleanStr(req.body.reason, 500);
    const newDeadline = new Date(newDeadlineInput);
    const now = new Date();

    if (Number.isNaN(newDeadline.getTime()) || newDeadline.getTime() <= now.getTime() + 60 * 1000) {
      return res.status(400).json({ success: false, message: 'New deadline must be a valid future date and time.' });
    }

    const previousDeadline = complaint.expectedCompletion;
    if (!complaint.originalExpectedCompletion) {
      complaint.originalExpectedCompletion = previousDeadline || newDeadline;
    }

    complaint.deadlineRevisions.push({
      previousDeadline,
      newDeadline,
      reason: reason || 'Deadline updated',
      changedBy: req.user._id,
      changedAt: now,
    });

    complaint.expectedCompletion = newDeadline;
    complaint.upcomingAlertSent = false;

    const previousStatus = complaint.status;
    if (req.user.role === 'admin' && complaint.status === 'OVERDUE') {
      complaint.status = 'IN_PROGRESS';
      complaint.overdueAt = null;
      complaint.overdueDurationMinutes = 0;
    }

    await complaint.save();

    await AssignmentHistory.create({
      complaintId: complaint._id,
      workerId: complaint.acceptedBy || complaint.assignedWorker || req.user._id,
      deadline: newDeadline,
      action: 'DEADLINE_UPDATED',
      remarks: reason || `Deadline revised to ${newDeadline.toISOString()}.`,
      timestamp: now,
    });

    await ComplaintHistory.create({
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
      previousStatus,
      newStatus: complaint.status,
      updatedBy: req.user._id,
      actorRole: req.user.role,
      remarks: `Expected completion revised to ${newDeadline.toISOString()}. ${reason}`,
      timestamp: now,
    });

    res.json({
      success: true,
      message: 'Expected completion deadline updated successfully.',
      complaint,
    });
  } catch (err) {
    next(err);
  }
}

export async function submitResolution(req, res, next) {
  try {
    const complaint = await findComplaintByIdOrCode(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found.' });
    }

    const responsible = complaint.acceptedBy?.toString() || complaint.assignedWorker?.toString();
    if (responsible !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Only the accepted responsible worker can submit completion for this complaint.',
      });
    }

    if (!['ACCEPTED', 'IN_PROGRESS', 'OVERDUE'].includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot submit completion while status is ${complaint.status}.`,
      });
    }

    const resolutionReport = cleanStr(req.body.resolutionReport, 3000);
    if (resolutionReport.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a detailed resolution report (minimum 10 characters).',
      });
    }

    const uploadedFiles = Array.isArray(req.files) ? req.files : [];
    const completionImages = uploadedFiles.map((f) => `/uploads/${f.filename}`);

    const previousStatus = complaint.status;
    const now = new Date();
    complaint.status = 'COMPLETED';
    complaint.completedAt = now;
    complaint.resolutionReport = resolutionReport;
    if (completionImages.length > 0) {
      complaint.completionImages = [...complaint.completionImages, ...completionImages];
    }
    await complaint.save();

    await ComplaintHistory.create({
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
      previousStatus,
      newStatus: 'COMPLETED',
      updatedBy: req.user._id,
      actorRole: 'worker',
      remarks: `Work marked completed by ${req.user.name}. Resolution report submitted for administrator verification.`,
      timestamp: now,
    });

    await AssignmentHistory.create({
      complaintId: complaint._id,
      workerId: req.user._id,
      acceptedAt: complaint.acceptedAt,
      deadline: complaint.expectedCompletion,
      action: 'COMPLETED',
      remarks: 'Worker completed work and submitted resolution report.',
      timestamp: now,
    });

    await createNotification({
      userId: complaint.citizenId,
      title: `Work Completed (Awaiting Verification): ${complaint.complaintId}`,
      message: `Field work on "${complaint.title}" has been completed by ${req.user.name} and submitted for administrative verification.`,
      type: 'info',
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
    });

    await notifyAllAdmins({
      title: `Work Awaiting Verification: ${complaint.complaintId}`,
      message: `${req.user.name} marked "${complaint.title}" as completed. Please review the resolution report and photographs to verify.`,
      type: 'verification',
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
    });

    res.json({
      success: true,
      message: 'Completion report submitted. Awaiting administrator verification.',
      complaint,
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyResolution(req, res, next) {
  try {
    const complaint = await findComplaintByIdOrCode(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found.' });
    }

    if (complaint.status !== 'COMPLETED') {
      return res.status(400).json({
        success: false,
        message: 'Only complaints marked COMPLETED by a field worker can be verified.',
      });
    }

    const decision = cleanStr(req.body.decision, 30).toUpperCase();
    const remarks = cleanStr(req.body.remarks, 1000);

    if (!['APPROVE', 'REWORK'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'Decision must be APPROVE or REWORK.' });
    }

    const now = new Date();
    const responsibleWorkerId = complaint.acceptedBy || complaint.assignedWorker;

    if (decision === 'APPROVE') {
      complaint.status = 'RESOLVED';
      complaint.verifiedBy = req.user._id;
      complaint.verifiedAt = now;
      complaint.verificationRemarks = remarks || 'Verified and approved by administrator.';
      await complaint.save();

      await ComplaintHistory.create({
        complaintId: complaint._id,
        complaintCode: complaint.complaintId,
        previousStatus: 'COMPLETED',
        newStatus: 'RESOLVED',
        updatedBy: req.user._id,
        actorRole: 'admin',
        remarks: complaint.verificationRemarks,
        timestamp: now,
      });

      await createNotification({
        userId: complaint.citizenId,
        title: `Complaint Resolved: ${complaint.complaintId}`,
        message: `Your complaint "${complaint.title}" has been verified and officially marked RESOLVED. You can now view the final resolution report.`,
        type: 'success',
        complaintId: complaint._id,
        complaintCode: complaint.complaintId,
      });

      if (responsibleWorkerId) {
        await createNotification({
          userId: responsibleWorkerId,
          title: `Resolution Verified: ${complaint.complaintId}`,
          message: `Administrator verified your completion report for "${complaint.title}". Case is now RESOLVED.`,
          type: 'success',
          complaintId: complaint._id,
          complaintCode: complaint.complaintId,
        });
      }

      return res.json({
        success: true,
        message: `Complaint ${complaint.complaintId} verified and marked RESOLVED.`,
        complaint,
      });
    }

    if (remarks.length < 5) {
      return res.status(400).json({
        success: false,
        message: 'Please provide specific rework remarks when sending a complaint back.',
      });
    }

    complaint.status = 'IN_PROGRESS';
    complaint.completedAt = null;
    complaint.verificationRemarks = remarks;
    await complaint.save();

    await ComplaintHistory.create({
      complaintId: complaint._id,
      complaintCode: complaint.complaintId,
      previousStatus: 'COMPLETED',
      newStatus: 'IN_PROGRESS',
      updatedBy: req.user._id,
      actorRole: 'admin',
      remarks: `Sent back for further work: ${remarks}`,
      timestamp: now,
    });

    if (responsibleWorkerId) {
      await createNotification({
        userId: responsibleWorkerId,
        title: `Rework Requested: ${complaint.complaintId}`,
        message: `Administrator requested further work on "${complaint.title}". Remarks: ${remarks}`,
        type: 'warning',
        complaintId: complaint._id,
        complaintCode: complaint.complaintId,
      });
    }

    return res.json({
      success: true,
      message: `Complaint ${complaint.complaintId} returned to worker for further work.`,
      complaint,
    });
  } catch (err) {
    next(err);
  }
}
