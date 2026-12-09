import mongoose from 'mongoose';

const voiceSchema = new mongoose.Schema(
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
      default: null,
      index: true,
    },
    name: { type: String, trim: true, default: '' },
    provider: { type: String, default: 'elevenlabs' },
    providerVoiceId: { type: String, default: '' },
    status: {
      type: String,
      enum: ['pending', 'processing', 'ready', 'failed'],
      default: 'pending',
    },
    consentConfirmed: { type: Boolean, default: false },
    consentNote: { type: String, default: '' },
    error: { type: String, default: '' },

    sourceFileName: { type: String, default: '' },
    sourceFormat: { type: String, default: '' },
    sourceDurationSec: { type: Number, default: 0 },
    sourceSizeBytes: { type: Number, default: 0 },
    sourceSampleRate: { type: Number, default: 0 },

    previewText: { type: String, default: '' },
  },
  { timestamps: true }
);

voiceSchema.index({ owner: 1, status: 1 });

voiceSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.model('Voice', voiceSchema);
