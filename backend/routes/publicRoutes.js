import express from 'express';
import Complaint from '../models/Complaint.js';
import ComplaintHistory from '../models/ComplaintHistory.js';
import User from '../models/User.js';
import ContactInquiry from '../models/ContactInquiry.js';

const router = express.Router();

function cleanStr(val, maxLen = 500) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

router.get('/stats', async (_req, res, next) => {
  try {
    const [totalComplaints, resolvedComplaints, activeWorkers, registeredCitizens, inProgressCount] =
      await Promise.all([
        Complaint.countDocuments(),
        Complaint.countDocuments({ status: 'RESOLVED' }),
        User.countDocuments({ role: 'worker', isActive: true }),
        User.countDocuments({ role: 'citizen', isActive: true }),
        Complaint.countDocuments({ status: { $in: ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED'] } }),
      ]);

    const resolutionRate =
      totalComplaints > 0 ? Math.round((resolvedComplaints / totalComplaints) * 100) : 0;

    res.json({
      success: true,
      stats: {
        totalComplaints,
        resolvedComplaints,
        activeWorkers,
        registeredCitizens,
        inProgressCount,
        resolutionRate,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/track/:complaintId', async (req, res, next) => {
  try {
    const code = cleanStr(req.params.complaintId, 40).toUpperCase();
    if (!code) {
      return res.status(400).json({ success: false, message: 'Please enter a valid Complaint ID.' });
    }

    const complaint = await Complaint.findOne({ complaintId: code })
      .select('complaintId title category city district priority status createdAt expectedCompletion overdueAt completedAt verifiedAt')
      .lean();

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: `No complaint found matching ID "${code}". Verify the ID and try again.`,
      });
    }

    const history = await ComplaintHistory.find({ complaintId: complaint._id })
      .select('previousStatus newStatus actorRole remarks timestamp')
      .sort({ timestamp: 1 })
      .lean();

    res.json({ success: true, complaint, history });
  } catch (err) {
    next(err);
  }
});

router.post('/contact', async (req, res, next) => {
  try {
    const name = cleanStr(req.body.name, 100);
    const email = cleanStr(req.body.email, 160).toLowerCase();
    const subject = cleanStr(req.body.subject, 160);
    const message = cleanStr(req.body.message, 2000);

    if (name.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || subject.length < 3 || message.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Please provide your name, a valid email, a subject, and a message of at least 10 characters.',
      });
    }

    const inquiry = await ContactInquiry.create({ name, email, subject, message });
    res.status(201).json({
      success: true,
      message: 'Thank you for contacting JanSetu. Your inquiry has been logged by the Civic Helpdesk.',
      inquiryId: inquiry._id,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
