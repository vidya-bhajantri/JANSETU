import mongoose from 'mongoose';

export const PENALTY_STATUSES = [
  'PENDING_REVIEW',
  'EXPLANATION_SUBMITTED',
  'MORE_INFO_REQUESTED',
  'FINE_APPROVED',
  'FINE_REJECTED',
  'EXTENSION_GRANTED',
  'CLOSED_NO_FINE',
];

const penaltyAuditEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, enum: ['admin', 'worker', 'system'], default: 'system' },
    notes: { type: String, trim: true, maxlength: 1500, default: '' },
    timestamp: { type: Date, default: () => new Date() },
  },
  { _id: true }
);

const penaltyRequestSchema = new mongoose.Schema(
  {
    complaintId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Complaint',
      required: true,
      index: true,
    },
    workerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    triggerDeadline: {
      type: Date,
      required: true,
    },
    acceptanceTimestamp: {
      type: Date,
      default: null,
    },
    originalDeadline: {
      type: Date,
      required: true,
    },
    overdueAt: {
      type: Date,
      required: true,
    },
    overdueDurationMinutes: {
      type: Number,
      default: 0,
    },
    overdueDuration: {
      type: String,
      trim: true,
      default: '',
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    supportingEvidence: {
      type: [String],
      default: [],
    },
    extensionRequested: {
      type: Boolean,
      default: false,
    },
    requestedNewDeadline: {
      type: Date,
      default: null,
    },
    proposedFine: {
      type: Number,
      min: 0,
      default: 500,
    },
    approvedFine: {
      type: Number,
      min: 0,
      default: 0,
    },
    status: {
      type: String,
      enum: PENALTY_STATUSES,
      default: 'PENDING_REVIEW',
      index: true,
    },
    adminDecision: {
      type: String,
      trim: true,
      maxlength: 1500,
      default: '',
    },
    adminFindings: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    auditTrail: {
      type: [penaltyAuditEntrySchema],
      default: [],
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
  }
);

penaltyRequestSchema.index({ complaintId: 1, triggerDeadline: 1 }, { unique: true });

export const PenaltyRequest = mongoose.model('PenaltyRequest', penaltyRequestSchema);
export default PenaltyRequest;
