import mongoose from 'mongoose';

const memorySchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    character: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Character',
      required: true,
      index: true,
    },
    content: {
      type: String,
      required: [true, 'Memory content is required'],
      maxlength: 4000,
    },
    type: {
      type: String,
      enum: ['fact', 'preference', 'event', 'summary', 'custom'],
      default: 'custom',
    },
    importance: { type: Number, min: 0, max: 1, default: 0.5 },
    source: { type: String, enum: ['call', 'manual'], default: 'manual' },
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Conversation',
      default: null,
    },
  },
  { timestamps: true }
);

memorySchema.index({ owner: 1, character: 1, createdAt: -1 });
memorySchema.index({ owner: 1, character: 1, importance: -1 });

memorySchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.model('Memory', memorySchema);
