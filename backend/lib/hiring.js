import Application from "@/models/Application";
import { notify } from "@/lib/notify";

export function countAccepted(gigId) {
  return Application.countDocuments({ gig: gigId, status: "accepted" });
}

// Close hiring: everyone still pending is rejected (and told),
// and the gig moves to in-progress.
export async function startWork(gig) {
  const pending = await Application.find({ gig: gig._id, status: "pending" }).select("student");

  if (pending.length > 0) {
    await Application.updateMany(
      { _id: { $in: pending.map((p) => p._id) } },
      { status: "rejected" }
    );
    await Promise.all(
      pending.map((p) =>
        notify(p.student, {
          type: "rejected",
          message: `Hiring for "${gig.title}" is closed`,
          link: `/gigs/${gig._id}`,
        })
      )
    );
  }

  const first = await Application.findOne({ gig: gig._id, status: "accepted" })
    .sort({ updatedAt: 1 })
    .select("student");

  gig.status = "in-progress";
  if (first) gig.hiredStudent = first.student; // kept for older screens
  await gig.save();
}