import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import Gig from "@/models/Gig";
import Application from "@/models/Application";
import { getCurrentUser } from "@/lib/auth";
import { notify } from "@/lib/notify";

// POST /api/applications/:id/confirm   (the paid student confirms they got the money)
export async function POST(req, { params }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid application id" }, { status: 400 });
    }

    await connectDB();
    const updated = await Application.findOneAndUpdate(
      { _id: id, student: user._id, status: "accepted", paymentStatus: "paid" },
      { $set: { paymentStatus: "received", receivedAt: new Date() } },
      { new: true }
    );
    if (!updated) {
      return NextResponse.json({ error: "There is no payment to confirm" }, { status: 400 });
    }

    const gig = await Gig.findById(updated.gig).select("title postedBy");
    if (gig) {
      await notify(gig.postedBy, {
        type: "received",
        message: `${user.name} confirmed the payment for "${gig.title}"`,
        link: `/manage/${gig._id}`,
      });
    }

    return NextResponse.json({ application: updated });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}