import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Gig from "@/models/Gig";
import Application from "@/models/Application";
import { getCurrentUser } from "@/lib/auth";

// DELETE /api/me/history  ->  clear the club's whole history in one go.
// Completed gigs with a hired student still to be paid are kept.
export async function DELETE() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
    if (user.role !== "club") {
      return NextResponse.json({ error: "Only clubs have a history" }, { status: 403 });
    }
    await connectDB();

    const gigs = await Gig.find({
      postedBy: user._id,
      status: "completed",
      hiddenByClub: { $ne: true },
    }).select("budgetType budgetAmount");

    const removable = [];
    let kept = 0;
    for (const g of gigs) {
      let due = 0;
      if (g.budgetType === "paid" && g.budgetAmount > 0) {
        due = await Application.countDocuments({
          gig: g._id,
          status: "accepted",
          paymentStatus: { $nin: ["paid", "received"] },
        });
      }
      if (due > 0) kept += 1;
      else removable.push(g._id);
    }

    if (removable.length > 0) {
      await Gig.updateMany({ _id: { $in: removable } }, { $set: { hiddenByClub: true } });
    }

    return NextResponse.json({ removed: removable.length, kept });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}