import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import Gig from "@/models/Gig";
import Application from "@/models/Application";
import { getCurrentUser } from "@/lib/auth";
import { notify } from "@/lib/notify";
import { countAccepted, startWork } from "@/lib/hiring";

// PATCH /api/applications/:id   body: { "status": "accepted" | "rejected" }
export async function PATCH(req, { params }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid application id" }, { status: 400 });
    }

    const { status } = await req.json().catch(() => ({}));
    if (!["accepted", "rejected"].includes(status)) {
      return NextResponse.json({ error: "Status must be accepted or rejected" }, { status: 400 });
    }

    await connectDB();
    const application = await Application.findById(id);
    if (!application) return NextResponse.json({ error: "Application not found" }, { status: 404 });

    const gig = await Gig.findById(application.gig);
    if (!gig || gig.postedBy.toString() !== user._id.toString()) {
      return NextResponse.json({ error: "Not your gig" }, { status: 403 });
    }
    if (application.status !== "pending") {
      return NextResponse.json({ error: "This application is already decided" }, { status: 400 });
    }
    if (gig.status !== "open") {
      return NextResponse.json({ error: "Hiring is closed for this gig" }, { status: 400 });
    }

    const slots = gig.slots || 1;

    if (status === "accepted") {
      const taken = await countAccepted(gig._id);
      if (taken >= slots) {
        return NextResponse.json({ error: "All spots for this gig are filled" }, { status: 400 });
      }

      application.status = "accepted";
      await application.save();

      // Guard against two accepts landing at the same moment
      const after = await countAccepted(gig._id);
      if (after > slots) {
        application.status = "pending";
        await application.save();
        return NextResponse.json({ error: "All spots for this gig are filled" }, { status: 409 });
      }

      await notify(application.student, {
        type: "accepted",
        message: `You were selected for "${gig.title}"!`,
        link: `/gigs/${gig._id}`,
      });

      // Last spot filled: close hiring and reject everyone still waiting
      if (after >= slots) await startWork(gig);

      return NextResponse.json({
        application,
        gigStatus: gig.status,
        accepted: after,
        slots,
      });
    }

    // rejected
    application.status = "rejected";
    await application.save();
    await notify(application.student, {
      type: "rejected",
      message: `Your application for "${gig.title}" was not selected`,
      link: `/gigs/${gig._id}`,
    });

    return NextResponse.json({ application, gigStatus: gig.status });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

// DELETE /api/applications/:id  (student withdraws their own pending application)
export async function DELETE(req, { params }) {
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
    if (application.student.toString() !== user._id.toString()) {
      return NextResponse.json({ error: "Not your application" }, { status: 403 });
    }
    if (application.status !== "pending") {
      return NextResponse.json({ error: "Only pending applications can be withdrawn" }, { status: 400 });
    }

    await application.deleteOne();
    return NextResponse.json({ message: "Application withdrawn" });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}