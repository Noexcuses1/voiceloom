import mongoose from 'mongoose';

const groupMessageSchema = new mongoose.Schema(
  {
    speaker: { type: String, enum: ['user', 'assistant'], required: true },
    character: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Character',
      default: null,
    },
    characterName: { type: String, default: '' },
    content: { type: String, default: '' },
    audioDataUri: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const groupConversationSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
      index: true,
    },
    // Subset of group members participating in this conversation.
    participants: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Character',
      },
    ],
    title: { type: String, default: 'Group conversation' },
    status: {
      type: String,
      enum: ['active', 'ended'],
      default: 'active',
    },
    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date, default: null },
    messages: { type: [groupMessageSchema], default: [] },
  },
  { timestamps: true }
);

groupConversationSchema.index({ owner: 1, startedAt: -1 });
groupConversationSchema.index({ owner: 1, group: 1 });

groupConversationSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.model('GroupConversation', groupConversationSchema);
