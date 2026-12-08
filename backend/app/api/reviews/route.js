import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import Gig from "@/models/Gig";
import Application from "@/models/Application";
import Review from "@/models/Review";
import { getCurrentUser } from "@/lib/auth";
import { notify } from "@/lib/notify";

// POST /api/reviews   body: { gigId, studentId, rating, comment }
// The club reviews one of the students it hired. studentId can be left out
// when the gig hired exactly one student.
export async function POST(req) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

    const { gigId, studentId, rating, comment } = await req.json().catch(() => ({}));
    if (!mongoose.Types.ObjectId.isValid(gigId)) {
      return NextResponse.json({ error: "Invalid gig id" }, { status: 400 });
    }
    const r = Number(rating);
    if (!Number.isInteger(r) || r < 1 || r > 5) {
      return NextResponse.json({ error: "Rating must be 1 to 5" }, { status: 400 });
    }

    await connectDB();
    const gig = await Gig.findById(gigId);
    if (!gig) return NextResponse.json({ error: "Gig not found" }, { status: 404 });
    if (gig.postedBy.toString() !== user._id.toString()) {
      return NextResponse.json({ error: "Not your gig" }, { status: 403 });
    }
    if (gig.status !== "completed") {
      return NextResponse.json({ error: "Gig must be completed first" }, { status: 400 });
    }

    const hired = await Application.find({ gig: gigId, status: "accepted" }).select("student");
    let targetId = studentId;
    if (!targetId) {
      if (hired.length === 1) targetId = hired[0].student.toString();
      else {
        return NextResponse.json({ error: "Choose which student to review" }, { status: 400 });
      }
    }
    if (!hired.some((h) => h.student.toString() === String(targetId))) {
      return NextResponse.json({ error: "That student was not hired for this gig" }, { status: 400 });
    }

    const review = await Review.create({
      gig: gigId,
      reviewer: user._id,
      student: targetId,
      rating: r,
      comment: comment ? String(comment).slice(0, 500) : "",
    });

    await notify(targetId, {
      type: "reviewed",
      message: `${user.clubName || user.name} rated you ${r}/5 for "${gig.title}"`,
      link: `/students/${targetId}`,
    });

    return NextResponse.json({ review }, { status: 201 });
  } catch (err) {
    if (err.code === 11000) {
      return NextResponse.json({ error: "You already reviewed this student for this gig" }, { status: 409 });
    }
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}