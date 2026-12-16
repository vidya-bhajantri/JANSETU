import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import Complaint, { COMPLAINT_CATEGORIES, COMPLAINT_STATUSES } from '../models/Complaint.js';
import ComplaintHistory from '../models/ComplaintHistory.js';
import PenaltyRequest from '../models/PenaltyRequest.js';
import User from '../models/User.js';
import { checkOverdueAssignments } from '../services/overdueService.js';

function cleanStr(val, maxLen = 200) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export async function getAdminDashboard(_req, res, next) {
  try {
    const [
      totalComplaints,
      pendingComplaints,
      inProgressComplaints,
      resolvedComplaints,
      overdueComplaints,
      awaitingVerification,
      totalWorkers,
      pendingPenalties,
      recentHistory,
    ] = await Promise.all([
      Complaint.countDocuments(),
      Complaint.countDocuments({ status: { $in: ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'ASSIGNED'] } }),
      Complaint.countDocuments({ status: { $in: ['ACCEPTED', 'IN_PROGRESS'] } }),
      Complaint.countDocuments({ status: 'RESOLVED' }),
      Complaint.countDocuments({ status: 'OVERDUE' }),
      Complaint.countDocuments({ status: 'COMPLETED' }),
      User.countDocuments({ role: 'worker' }),
      PenaltyRequest.countDocuments({
        status: { $in: ['PENDING_REVIEW', 'EXPLANATION_SUBMITTED', 'MORE_INFO_REQUESTED'] },
      }),
      ComplaintHistory.find()
        .populate('updatedBy', 'name role')
        .sort({ timestamp: -1 })
        .limit(15)
        .lean(),
    ]);

    res.json({
      success: true,
      kpis: {
        totalComplaints,
        pendingComplaints,
        inProgressComplaints,
        resolvedComplaints,
        overdueComplaints,
        awaitingVerification,
        totalWorkers,
        pendingPenalties,
      },
      recentActivity: recentHistory,
    });
  } catch (err) {
    next(err);
  }
}

export async function getAdminComplaints(req, res, next) {
  try {
    const query = {};

    const status = cleanStr(req.query.status, 40).toUpperCase();
    if (status && status !== 'ALL' && COMPLAINT_STATUSES.includes(status)) {
      query.status = status;
    }

    const category = cleanStr(req.query.category, 80);
    if (category && category !== 'ALL' && COMPLAINT_CATEGORIES.includes(category)) {
      query.category = category;
    }

    const location = cleanStr(req.query.location, 100);
    if (location) {
      const escaped = location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      query.$and = query.$and || [];
      query.$and.push({ $or: [{ location: regex }, { city: regex }, { district: regex }] });
    }

    const search = cleanStr(req.query.search, 100);
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      query.$and = query.$and || [];
      query.$and.push({ $or: [{ complaintId: regex }, { title: regex }, { description: regex }] });
    }

    const dateFrom = cleanStr(req.query.dateFrom, 32);
    const dateTo = cleanStr(req.query.dateTo, 32);
    if (dateFrom || dateTo) {
      query.createdAt = {};
      if (dateFrom) {
        const d = new Date(dateFrom);
        if (!Number.isNaN(d.getTime())) query.createdAt.$gte = d;
      }
      if (dateTo) {
        const d = new Date(dateTo);
        if (!Number.isNaN(d.getTime())) {
          d.setUTCHours(23, 59, 59, 999);
          query.createdAt.$lte = d;
        }
      }
      if (Object.keys(query.createdAt).length === 0) delete query.createdAt;
    }

    const complaints = await Complaint.find(query)
      .populate('citizenId', 'name email phone')
      .populate('assignedWorker', 'name email phone department')
      .populate('acceptedBy', 'name email phone department')
      .populate('verifiedBy', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, complaints });
  } catch (err) {
    next(err);
  }
}

export async function getAdminWorkers(_req, res, next) {
  try {
    const workers = await User.find({ role: 'worker' }).select('-passwordHash').sort({ createdAt: -1 }).lean();
    const complaints = await Complaint.find({
      $or: [{ assignedWorker: { $ne: null } }, { acceptedBy: { $ne: null } }],
    })
      .select('assignedWorker acceptedBy status completedAt expectedCompletion overdueAt')
      .lean();

    const penalties = await PenaltyRequest.find().select('workerId status approvedFine').lean();

    const workerMetrics = workers.map((w) => {
      const wid = w._id.toString();
      const assigned = complaints.filter(
        (c) => c.assignedWorker?.toString() === wid || c.acceptedBy?.toString() === wid
      );
      const completed = assigned.filter((c) => ['COMPLETED', 'RESOLVED'].includes(c.status));
      const resolved = assigned.filter((c) => c.status === 'RESOLVED');
      const active = assigned.filter((c) => ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS'].includes(c.status));
      const overdue = assigned.filter((c) => c.status === 'OVERDUE');
      const onTimeResolved = completed.filter(
        (c) => c.completedAt && c.expectedCompletion && new Date(c.completedAt) <= new Date(c.expectedCompletion)
      );
      const workerPenalties = penalties.filter((p) => p.workerId?.toString() === wid);
      const approvedFines = workerPenalties
        .filter((p) => p.status === 'FINE_APPROVED')
        .reduce((sum, p) => sum + (p.approvedFine || 0), 0);

      const onTimeRate =
        completed.length > 0 ? Math.round((onTimeResolved.length / completed.length) * 100) : 100;

      return {
        ...w,
        id: wid,
        metrics: {
          totalAssignments: assigned.length,
          activeAssignments: active.length,
          completedCount: completed.length,
          resolvedCount: resolved.length,
          overdueCount: overdue.length,
          onTimeRate,
          penaltyCases: workerPenalties.length,
          approvedFines,
        },
      };
    });

    res.json({ success: true, workers: workerMetrics });
  } catch (err) {
    next(err);
  }
}

export async function createWorkerAccount(req, res, next) {
  try {
    const name = cleanStr(req.body.name, 100);
    const email = cleanStr(req.body.email, 160).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const phone = cleanStr(req.body.phone, 20);
    const address = cleanStr(req.body.address, 250);
    const department = cleanStr(req.body.department, 100);
    const requestedRole = cleanStr(req.body.role, 20).toLowerCase();
    const role = requestedRole === 'admin' ? 'admin' : 'worker';

    if (name.length < 2) {
      return res.status(400).json({ success: false, message: 'Name must be at least 2 characters.' });
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
    }

    const exists = await User.findOne({ email });
    if (exists) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name,
      email,
      passwordHash,
      phone,
      address,
      department: department || 'Field Operations',
      role,
      isActive: true,
    });

    res.status(201).json({
      success: true,
      message: `${role === 'admin' ? 'Administrator' : 'Field Worker'} account created for ${user.name}.`,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function toggleWorkerStatus(req, res, next) {
  try {
    const rawId = cleanStr(req.params.id, 64);
    if (!mongoose.Types.ObjectId.isValid(rawId)) {
      return res.status(400).json({ success: false, message: 'Invalid worker ID.' });
    }

    const worker = await User.findOne({ _id: rawId, role: 'worker' });
    if (!worker) {
      return res.status(404).json({ success: false, message: 'Worker account not found.' });
    }

    worker.isActive = !worker.isActive;
    await worker.save();

    res.json({
      success: true,
      message: `Worker ${worker.name} is now ${worker.isActive ? 'active' : 'inactive'}.`,
      worker: worker.toSafeJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function getOverdueComplaints(_req, res, next) {
  try {
    const overdueComplaints = await Complaint.find({ status: 'OVERDUE' })
      .populate('citizenId', 'name email phone')
      .populate('assignedWorker', 'name email phone department')
      .populate('acceptedBy', 'name email phone department')
      .sort({ overdueAt: 1 })
      .lean();

    const complaintIds = overdueComplaints.map((c) => c._id);
    const penalties = await PenaltyRequest.find({ complaintId: { $in: complaintIds } })
      .populate('workerId', 'name email department')
      .sort({ createdAt: -1 })
      .lean();

    const penaltyByComplaint = new Map();
    for (const p of penalties) {
      const key = p.complaintId.toString();
      if (!penaltyByComplaint.has(key)) penaltyByComplaint.set(key, p);
    }

    const enriched = overdueComplaints.map((c) => ({
      ...c,
      penaltyCase: penaltyByComplaint.get(c._id.toString()) || null,
    }));

    res.json({ success: true, overdueComplaints: enriched });
  } catch (err) {
    next(err);
  }
}

export async function triggerOverdueCheck(_req, res, next) {
  try {
    const result = await checkOverdueAssignments();
    res.json({
      success: true,
      message: `Overdue sweep completed (${result.newlyOverdue} newly overdue, ${result.refreshedDurations} durations updated).`,
      result,
    });
  } catch (err) {
    next(err);
  }
}

export async function getAdminAnalytics(_req, res, next) {
  try {
    const [byCategory, byStatus, byLocation, allComplaints] = await Promise.all([
      Complaint.aggregate([
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Complaint.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Complaint.aggregate([
        { $group: { _id: '$city', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ]),
      Complaint.find().select('createdAt status assignedWorker acceptedBy').populate('assignedWorker', 'name').lean(),
    ]);

    const now = new Date();
    const monthBuckets = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
      monthBuckets.push({ key, label, submitted: 0, resolved: 0, overdue: 0 });
    }

    const bucketMap = new Map(monthBuckets.map((b) => [b.key, b]));
    for (const c of allComplaints) {
      const dt = new Date(c.createdAt);
      const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      const bucket = bucketMap.get(key);
      if (bucket) {
        bucket.submitted += 1;
        if (c.status === 'RESOLVED') bucket.resolved += 1;
        if (c.status === 'OVERDUE') bucket.overdue += 1;
      }
    }

    const workers = await User.find({ role: 'worker' }).select('name department').lean();
    const workerPerformance = workers.map((w) => {
      const wid = w._id.toString();
      const mine = allComplaints.filter(
        (c) => c.assignedWorker?._id?.toString() === wid || c.acceptedBy?.toString() === wid
      );
      return {
        name: w.name,
        department: w.department || 'Field Operations',
        total: mine.length,
        resolved: mine.filter((c) => ['COMPLETED', 'RESOLVED'].includes(c.status)).length,
        inProgress: mine.filter((c) => ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS'].includes(c.status)).length,
        overdue: mine.filter((c) => c.status === 'OVERDUE').length,
      };
    });

    res.json({
      success: true,
      analytics: {
        complaintsByCategory: byCategory.map((item) => ({ category: item._id, count: item.count })),
        statusDistribution: byStatus.map((item) => ({ status: item._id, count: item.count })),
        locationWiseComplaints: byLocation.map((item) => ({ city: item._id || 'Unspecified', count: item.count })),
        monthlyTrends: monthBuckets,
        workerPerformance,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getActivityLog(_req, res, next) {
  try {
    const history = await ComplaintHistory.find()
      .populate('updatedBy', 'name role')
      .sort({ timestamp: -1 })
      .limit(60)
      .lean();

    res.json({ success: true, history });
  } catch (err) {
    next(err);
  }
}
