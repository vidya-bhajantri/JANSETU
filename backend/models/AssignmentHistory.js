import mongoose from 'mongoose';

const assignmentHistorySchema = new mongoose.Schema(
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
    assignedAt: {
      type: Date,
      default: null,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    deadline: {
      type: Date,
      default: null,
    },
    previousWorkerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    action: {
      type: String,
      enum: ['ASSIGNED', 'REASSIGNED', 'ACCEPTED', 'DEADLINE_UPDATED', 'COMPLETED', 'OVERDUE'],
      required: true,
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    timestamp: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    versionKey: false,
  }
);

export const AssignmentHistory = mongoose.model('AssignmentHistory', assignmentHistorySchema);
export default AssignmentHistory;
