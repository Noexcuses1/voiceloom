import mongoose from 'mongoose';

const groupSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Group name is required'],
      trim: true,
      maxlength: 60,
    },
    description: { type: String, trim: true, maxlength: 200, default: '' },
    avatarColor: { type: String, default: '' },

    // Ordered list of character references. A character may belong to many
    // groups; membership here is a reference, not a copy.
    members: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Character',
      },
    ],
  },
  { timestamps: true }
);

groupSchema.index({ owner: 1, updatedAt: -1 });

groupSchema.methods.toJSON = function () {
  const obj = this.toObject({ virtuals: true });
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.model('Group', groupSchema);
