import mongoose from 'mongoose';

const transcriptEntrySchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const callSessionSchema = new mongoose.Schema(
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
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Conversation',
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: ['in-progress', 'completed', 'aborted', 'failed'],
      default: 'in-progress',
    },
    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date, default: null },
    durationSeconds: { type: Number, default: 0 },

    provider: { type: String, default: 'elevenlabs' },
    providerAgentId: { type: String, default: '' },
    providerConversationId: { type: String, default: '' },

    transcript: { type: [transcriptEntrySchema], default: [] },
    error: { type: String, default: '' },
  },
  { timestamps: true }
);

callSessionSchema.index({ owner: 1, startedAt: -1 });
callSessionSchema.index({ owner: 1, character: 1 });

callSessionSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.model('CallSession', callSessionSchema);
