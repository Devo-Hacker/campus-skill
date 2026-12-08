import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import Gig from "@/models/Gig";
import Application from "@/models/Application";
import Review from "@/models/Review";
import { getCurrentUser } from "@/lib/auth";
import { notify } from "@/lib/notify";
import { startOfToday } from "@/lib/dates";

// POST /api/gigs/:id/apply  (students only)
export async function POST(req, { params }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
    if (user.role !== "student") {
      return NextResponse.json({ error: "Only students can apply" }, { status: 403 });
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid gig id" }, { status: 400 });
    }

    const { message, portfolioLink } = await req.json().catch(() => ({}));
    if (!message || !String(message).trim()) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    await connectDB();
    const gig = await Gig.findById(id);
    if (!gig) return NextResponse.json({ error: "Gig not found" }, { status: 404 });
    if (gig.status !== "open") {
      return NextResponse.json({ error: "This gig is no longer open" }, { status: 400 });
    }
    if (new Date(gig.deadline) < startOfToday()) {
      return NextResponse.json({ error: "The deadline for this gig has passed" }, { status: 400 });
    }

    const application = await Application.create({
      gig: id,
      student: user._id,
      message: String(message).trim(),
      portfolioLink: portfolioLink || "",
    });

    await notify(gig.postedBy, {
      type: "applied",
      message: `${user.name} applied to "${gig.title}"`,
      link: `/manage/${gig._id}`,
    });

    return NextResponse.json({ application }, { status: 201 });
  } catch (err) {
    if (err.code === 11000) {
      return NextResponse.json({ error: "You already applied to this gig" }, { status: 409 });
    }
    if (err.name === "ValidationError") {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// GET /api/gigs/:id/apply  (the club that owns the gig sees applicants,
// together with each hired student's review and payment status)
export async function GET(req, { params }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid gig id" }, { status: 400 });
    }

    await connectDB();
    const gig = await Gig.findById(id);
    if (!gig) return NextResponse.json({ error: "Gig not found" }, { status: 404 });
    if (gig.postedBy.toString() !== user._id.toString()) {
      return NextResponse.json({ error: "Not your gig" }, { status: 403 });
    }

    const [applications, reviews] = await Promise.all([
      Application.find({ gig: id })
        .populate("student", "name email skills bio portfolio upiId")
        .sort({ createdAt: -1 }),
      Review.find({ gig: id }).select("student rating comment createdAt"),
    ]);

    const reviewByStudent = Object.fromEntries(reviews.map((r) => [r.student.toString(), r]));

    const result = applications.map((a) => {
      const obj = a.toObject();
      const sid = a.student?._id?.toString();
      obj.review = sid && reviewByStudent[sid]
        ? {
            rating: reviewByStudent[sid].rating,
            comment: reviewByStudent[sid].comment,
            createdAt: reviewByStudent[sid].createdAt,
          }
        : null;
      return obj;
    });

    return NextResponse.json({ applications: result });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}