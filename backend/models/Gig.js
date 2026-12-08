import mongoose from "mongoose";

const GigSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ["design", "video", "photography", "coding", "writing", "social-media", "other"],
      required: true,
    },
    skillsRequired: [String],
    budgetType: { type: String, enum: ["paid", "unpaid", "certificate"], default: "unpaid" },
    // Amount PER STUDENT
    budgetAmount: { type: Number, default: 0, min: 0 },
    deadline: { type: Date, required: true },
    // How many students the club wants to hire
    slots: { type: Number, default: 1, min: 1, max: 20 },
    status: { type: String, enum: ["open", "in-progress", "completed"], default: "open" },
    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // First hired student (kept for older screens). The full list of hires
    // is the set of accepted applications for the gig.
    hiredStudent: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // "Deleted" from the club's history (data is kept so ratings stay fair)
    hiddenByClub: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export default mongoose.models.Gig || mongoose.model("Gig", GigSchema);