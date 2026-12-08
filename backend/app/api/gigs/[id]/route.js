import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import Gig from "@/models/Gig";
import Application from "@/models/Application";
import { getCurrentUser } from "@/lib/auth";
import { notify } from "@/lib/notify";
import { countAccepted, startWork } from "@/lib/hiring";

const PAID = ["paid", "received"];

export async function GET(req, { params }) {
  try {
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid gig id" }, { status: 400 });
    }

    await connectDB();
    const gig = await Gig.findById(id)
      .populate("postedBy", "name clubName email")
      .populate("hiredStudent", "name email");
    if (!gig) return NextResponse.json({ error: "Gig not found" }, { status: 404 });

    const user = await getCurrentUser(); // may be null (public page)

    const [applicantsCount, acceptedApps] = await Promise.all([
      Application.countDocuments({ gig: id }),
      Application.find({ gig: id, status: "accepted" }).populate("student", "name"),
    ]);
    const hired = acceptedApps
      .filter((a) => a.student)
      .map((a) => ({ _id: a.student._id, name: a.student.name }));

    let myApplication = null;
    if (user && user.role === "student") {
      myApplication = await Application.findOne({ gig: id, student: user._id }).select(
        "status createdAt paymentStatus paidAmount paymentRef paidAt receivedAt"
      );
    }

    return NextResponse.json({
      gig: { ...gig.toObject(), slots: gig.slots || 1 },
      applicantsCount,
      acceptedCount: hired.length,
      hired,
      myApplication,
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// PATCH /api/gigs/:id  (owner club only). One action per request:
//   { slots: 3 }                      change how many students are needed (while open)
//   { status: "in-progress" }         close hiring and start work
//   { status: "completed" }           mark the work as completed
export async function PATCH(req, { params }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid gig id" }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));

    await connectDB();
    const gig = await Gig.findById(id);
    if (!gig) return NextResponse.json({ error: "Gig not found" }, { status: 404 });
    if (gig.postedBy.toString() !== user._id.toString()) {
      return NextResponse.json({ error: "Not your gig" }, { status: 403 });
    }

    // --- change the number of students needed ---
    if (body.slots !== undefined) {
      if (gig.status !== "open") {
        return NextResponse.json({ error: "Spots can only be changed while hiring is open" }, { status: 400 });
      }
      const n = Number(body.slots);
      if (!Number.isInteger(n) || n < 1 || n > 20) {
        return NextResponse.json({ error: "Students needed must be between 1 and 20" }, { status: 400 });
      }
      const accepted = await countAccepted(gig._id);
      if (n < accepted) {
        return NextResponse.json(
          { error: `You have already accepted ${accepted} students` },
          { status: 400 }
        );
      }
      gig.slots = n;
      await gig.save();
      // Lowering the spots to the number already accepted means the gig is full
      if (accepted >= n && accepted > 0) await startWork(gig);
      return NextResponse.json({ gig });
    }

    // --- close hiring and start work ---
    if (body.status === "in-progress") {
      if (gig.status !== "open") {
        return NextResponse.json({ error: "Hiring is already closed" }, { status: 400 });
      }
      const accepted = await countAccepted(gig._id);
      if (accepted < 1) {
        return NextResponse.json({ error: "Accept at least one student first" }, { status: 400 });
      }
      await startWork(gig);
      return NextResponse.json({ gig });
    }

    // --- mark as completed ---
    if (body.status === "completed") {
      if (gig.status !== "in-progress") {
        return NextResponse.json({ error: "Only in-progress gigs can be completed" }, { status: 400 });
      }
      gig.status = "completed";
      await gig.save();

      const hired = await Application.find({ gig: gig._id, status: "accepted" }).select("student");
      await Promise.all(
        hired.map((a) =>
          notify(a.student, {
            type: "completed",
            message: `"${gig.title}" was marked as completed`,
            link: "/dashboard",
          })
        )
      );
      return NextResponse.json({ gig });
    }

    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// DELETE /api/gigs/:id  (owner club)
//   open gig       -> deleted for good, applicants are notified
//   completed gig  -> removed from the club's history (data is kept so student
//                     ratings stay fair). Blocked while a hired student is unpaid.
//   in-progress    -> not allowed
export async function DELETE(req, { params }) {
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

    if (gig.status === "in-progress") {
      return NextResponse.json(
        { error: "A gig in progress can't be deleted. Mark it as completed first." },
        { status: 400 }
      );
    }

    if (gig.status === "completed") {
      if (gig.hiddenByClub) return NextResponse.json({ message: "Already removed from history" });

      if (gig.budgetType === "paid" && gig.budgetAmount > 0) {
        const due = await Application.countDocuments({
          gig: gig._id,
          status: "accepted",
          paymentStatus: { $nin: PAID },
        });
        if (due > 0) {
          return NextResponse.json(
            { error: `Pay ${due} hired student${due > 1 ? "s" : ""} before removing this gig from history` },
            { status: 400 }
          );
        }
      }

      gig.hiddenByClub = true;
      await gig.save();
      return NextResponse.json({ message: "Removed from history" });
    }

    // open gig: delete for good
    const people = await Application.find({
      gig: id,
      status: { $in: ["pending", "accepted"] },
    }).select("student");
    await Promise.all(
      people.map((a) =>
        notify(a.student, {
          type: "cancelled",
          message: `"${gig.title}" was cancelled by the club`,
          link: "/dashboard",
        })
      )
    );
    await Application.deleteMany({ gig: id });
    await gig.deleteOne();

    return NextResponse.json({ message: "Gig deleted" });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}