import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Gig from "@/models/Gig";
import Application from "@/models/Application";
import Review from "@/models/Review";
import { getCurrentUser } from "@/lib/auth";

const PAID = ["paid", "received"];

// The club's own gigs (active and history) with counts for the dashboard.
// Gigs the club removed from its history are left out.
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
    if (user.role !== "club") {
      return NextResponse.json({ error: "Only clubs have gigs to manage" }, { status: 403 });
    }
    await connectDB();

    const gigs = await Gig.find({ postedBy: user._id, hiddenByClub: { $ne: true } }).sort({
      createdAt: -1,
    });
    const ids = gigs.map((g) => g._id);

    const [appRows, reviewRows, acceptedApps] = await Promise.all([
      Application.aggregate([
        { $match: { gig: { $in: ids } } },
        {
          $group: {
            _id: "$gig",
            total: { $sum: 1 },
            pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
            accepted: { $sum: { $cond: [{ $eq: ["$status", "accepted"] }, 1, 0] } },
            paid: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$status", "accepted"] }, { $in: ["$paymentStatus", PAID] }] },
                  1,
                  0,
                ],
              },
            },
            amountPaid: {
              $sum: {
                $cond: [{ $in: ["$paymentStatus", PAID] }, { $ifNull: ["$paidAmount", 0] }, 0],
              },
            },
          },
        },
      ]),
      Review.aggregate([
        { $match: { gig: { $in: ids } } },
        { $group: { _id: "$gig", n: { $sum: 1 } } },
      ]),
      Application.find({ gig: { $in: ids }, status: "accepted" }).populate("student", "name"),
    ]);

    const appById = Object.fromEntries(appRows.map((r) => [r._id.toString(), r]));
    const reviewById = Object.fromEntries(reviewRows.map((r) => [r._id.toString(), r.n]));
    const hiredById = {};
    for (const a of acceptedApps) {
      if (!a.student) continue;
      const key = a.gig.toString();
      (hiredById[key] = hiredById[key] || []).push({ _id: a.student._id, name: a.student.name });
    }

    const result = gigs.map((g) => {
      const key = g._id.toString();
      const row = appById[key] || {};
      return {
        ...g.toObject(),
        slots: g.slots || 1,
        applicantsCount: row.total || 0,
        pendingCount: row.pending || 0,
        acceptedCount: row.accepted || 0,
        paidCount: row.paid || 0,
        amountPaid: row.amountPaid || 0,
        reviewsCount: reviewById[key] || 0,
        hired: hiredById[key] || [],
      };
    });

    return NextResponse.json({ gigs: result });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}