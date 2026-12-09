import mongoose from 'mongoose';

const conversationSchema = new mongoose.Schema(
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
    title: { type: String, default: 'Conversation' },
    status: {
      type: String,
      enum: ['active', 'ended'],
      default: 'active',
    },
    providerConversationId: { type: String, default: '' },
    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date, default: null },
    messageCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

conversationSchema.index({ owner: 1, endedAt: -1 });
conversationSchema.index({ owner: 1, character: 1 });

conversationSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.model('Conversation', conversationSchema);
