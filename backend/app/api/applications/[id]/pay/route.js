import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import Gig from "@/models/Gig";
import Application from "@/models/Application";
import { getCurrentUser } from "@/lib/auth";
import { notify } from "@/lib/notify";

function makeRef() {
  return "DEMO-" + Math.random().toString(36).slice(2, 10).toUpperCase();
}

// POST /api/applications/:id/pay   (owner club marks a hired student as paid)
// This is a demo payment: no real money moves, it only records the payment.
export async function POST(req, { params }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid application id" }, { status: 400 });
    }

    await connectDB();
    const application = await Application.findById(id);
    if (!application) return NextResponse.json({ error: "Application not found" }, { status: 404 });

    const gig = await Gig.findById(application.gig);
    if (!gig || gig.postedBy.toString() !== user._id.toString()) {
      return NextResponse.json({ error: "Not your gig" }, { status: 403 });
    }
    if (application.status !== "accepted") {
      return NextResponse.json({ error: "Only hired students can be paid" }, { status: 400 });
    }
    if (gig.status !== "completed") {
      return NextResponse.json({ error: "Mark the gig as completed before paying" }, { status: 400 });
    }
    if (gig.budgetType !== "paid" || !(gig.budgetAmount > 0)) {
      return NextResponse.json({ error: "This gig has no payment" }, { status: 400 });
    }

    // Atomic: only one request can move this application from unpaid to paid
    const updated = await Application.findOneAndUpdate(
      { _id: id, status: "accepted", paymentStatus: { $nin: ["paid", "received"] } },
      {
        $set: {
          paymentStatus: "paid",
          paidAmount: gig.budgetAmount,
          paidAt: new Date(),
          paymentRef: makeRef(),
        },
      },
      { new: true }
    );
    if (!updated) {
      return NextResponse.json({ error: "This student is already paid" }, { status: 409 });
    }

    await notify(updated.student, {
      type: "paid",
      message: `${user.clubName || user.name} paid you ₹${gig.budgetAmount} for "${gig.title}" (demo payment)`,
      link: "/dashboard",
    });

    return NextResponse.json({ application: updated });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}