import mongoose from 'mongoose';

const characterSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Character name is required'],
      trim: true,
      maxlength: 60,
    },
    tagline: { type: String, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 1000 },
    category: { type: String, trim: true, maxlength: 40, default: '' },
    gender: { type: String, trim: true, maxlength: 30, default: '' },
    relationship: { type: String, trim: true, maxlength: 60, default: '' },

    avatarUrl: { type: String, default: '' },
    avatarColor: { type: String, default: '' },

    personalityInstructions: { type: String, default: '' },
    backgroundInformation: { type: String, default: '' },
    behaviourRules: { type: String, default: '' },
    communicationStyle: { type: String, default: '' },
    emotionalCharacteristics: { type: String, default: '' },
    relationshipWithUser: { type: String, default: '' },
    greeting: { type: String, default: '' },

    voice: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voice',
      default: null,
    },

    // Optional premade/shared ElevenLabs voice (no cloning required).
    premadeVoiceId: { type: String, default: '' },
    premadeVoiceName: { type: String, default: '' },

    providerAgentId: { type: String, default: '' },
    agentPromptHash: { type: String, default: '' },

    isFavorite: { type: Boolean, default: false },
    isArchived: { type: Boolean, default: false },
    inFamily: { type: Boolean, default: false },

    memoryConfig: {
      enabled: { type: Boolean, default: true },
      maxMemories: { type: Number, default: 200 },
    },
  },
  { timestamps: true }
);

characterSchema.index({ owner: 1, isArchived: 1 });
characterSchema.index({ owner: 1, inFamily: 1 });

// Total words across all long-form personality fields (used by UI/validation).
characterSchema.virtual('personalityWordCount').get(function () {
  const fields = [
    this.personalityInstructions,
    this.backgroundInformation,
    this.behaviourRules,
    this.communicationStyle,
    this.emotionalCharacteristics,
    this.relationshipWithUser,
    this.description,
    this.greeting,
  ];
  const text = fields.filter(Boolean).join(' ');
  return text.trim() ? text.trim().split(/\s+/).length : 0;
});

characterSchema.methods.toJSON = function () {
  const obj = this.toObject({ virtuals: true });
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

// The ElevenLabs voice id that should be used when this character speaks,
// preferring a cloned voice over an assigned premade voice.
characterSchema.virtual('effectiveVoiceId').get(function () {
  return this.voice?.providerVoiceId || this.premadeVoiceId || '';
});

export default mongoose.model('Character', characterSchema);
