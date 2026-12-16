import mongoose from 'mongoose';

export const COMPLAINT_CATEGORIES = [
  'Water Leakage',
  'Drainage Problems',
  'Road Damage',
  'Garbage Collection',
  'Streetlight Problems',
  'Public Sanitation',
  'Public Infrastructure',
  'Other Civic Issues',
];

export const COMPLAINT_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

export const COMPLAINT_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'ASSIGNED',
  'ACCEPTED',
  'IN_PROGRESS',
  'OVERDUE',
  'COMPLETED',
  'RESOLVED',
];

const progressUpdateSchema = new mongoose.Schema(
  {
    description: { type: String, required: true, trim: true, maxlength: 1000 },
    images: [{ type: String }],
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    timestamp: { type: Date, default: () => new Date() },
  },
  { _id: true }
);

const deadlineRevisionSchema = new mongoose.Schema(
  {
    previousDeadline: { type: Date, default: null },
    newDeadline: { type: Date, required: true },
    reason: { type: String, trim: true, maxlength: 500, default: '' },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    changedAt: { type: Date, default: () => new Date() },
  },
  { _id: true }
);

const complaintSchema = new mongoose.Schema(
  {
    complaintId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    citizenId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Complaint title is required'],
      trim: true,
      minlength: 4,
      maxlength: 160,
    },
    description: {
      type: String,
      required: [true, 'Detailed description is required'],
      trim: true,
      minlength: 10,
      maxlength: 2500,
    },
    category: {
      type: String,
      enum: COMPLAINT_CATEGORIES,
      required: true,
      index: true,
    },
    location: {
      type: String,
      required: [true, 'Location is required'],
      trim: true,
      maxlength: 250,
    },
    district: {
      type: String,
      required: [true, 'District is required'],
      trim: true,
      maxlength: 100,
      index: true,
    },
    city: {
      type: String,
      required: [true, 'City is required'],
      trim: true,
      maxlength: 100,
      index: true,
    },
    images: {
      type: [String],
      default: [],
    },
    priority: {
      type: String,
      enum: COMPLAINT_PRIORITIES,
      default: 'Medium',
      index: true,
    },
    status: {
      type: String,
      enum: COMPLAINT_STATUSES,
      default: 'SUBMITTED',
      index: true,
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: '',
    },
    assignedWorker: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    assignedAt: {
      type: Date,
      default: null,
    },
    acceptedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    originalExpectedCompletion: {
      type: Date,
      default: null,
    },
    expectedCompletion: {
      type: Date,
      default: null,
      index: true,
    },
    deadlineRevisions: {
      type: [deadlineRevisionSchema],
      default: [],
    },
    upcomingAlertSent: {
      type: Boolean,
      default: false,
    },
    overdueAt: {
      type: Date,
      default: null,
      index: true,
    },
    overdueDurationMinutes: {
      type: Number,
      default: 0,
    },
    progressUpdates: {
      type: [progressUpdateSchema],
      default: [],
    },
    completedAt: {
      type: Date,
      default: null,
    },
    resolutionReport: {
      type: String,
      trim: true,
      maxlength: 3000,
      default: '',
    },
    completionImages: {
      type: [String],
      default: [],
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    verificationRemarks: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

complaintSchema.index({ status: 1, expectedCompletion: 1 });
complaintSchema.index({ createdAt: -1 });
complaintSchema.index({ city: 1, district: 1 });

export const Complaint = mongoose.model('Complaint', complaintSchema);
export default Complaint;
