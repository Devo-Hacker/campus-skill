import mongoose from "mongoose";

const ReviewSchema = new mongoose.Schema(
  {
    gig: { type: mongoose.Schema.Types.ObjectId, ref: "Gig", required: true },
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: "", maxlength: 500 },
  },
  { timestamps: true }
);

// One review per hired student per gig
ReviewSchema.index({ gig: 1, student: 1 }, { unique: true });

export default mongoose.models.Review || mongoose.model("Review", ReviewSchema);