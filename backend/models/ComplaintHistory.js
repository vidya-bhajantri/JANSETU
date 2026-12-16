import mongoose from 'mongoose';

const complaintHistorySchema = new mongoose.Schema(
  {
    complaintId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Complaint',
      required: true,
      index: true,
    },
    complaintCode: {
      type: String,
      trim: true,
      default: '',
    },
    previousStatus: {
      type: String,
      default: null,
    },
    newStatus: {
      type: String,
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorRole: {
      type: String,
      enum: ['citizen', 'admin', 'worker', 'system'],
      default: 'system',
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    timestamp: {
      type: Date,
      default: () => new Date(),
      index: true,
    },
  },
  {
    versionKey: false,
  }
);

export const ComplaintHistory = mongoose.model('ComplaintHistory', complaintHistorySchema);
export default ComplaintHistory;
