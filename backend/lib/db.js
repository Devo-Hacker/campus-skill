import mongoose from "mongoose";
import Review from "@/models/Review";

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  throw new Error("Please define MONGODB_URI in .env.local");
}

let cached = global.mongoose;
if (!cached) {
  cached = global.mongoose = { conn: null, promise: null, synced: false };
}

export async function connectDB() {
  if (cached.conn) return cached.conn;

  if (!cached.promise) {
    cached.promise = mongoose.connect(MONGODB_URI).then((m) => m);
  }

  try {
    cached.conn = await cached.promise;
  } catch (err) {
    cached.promise = null;
    throw err;
  }

  // Runs once per server start. Reviews are now unique per gig AND student
  // (a gig can hire several students), so the old "one review per gig"
  // index has to be replaced.
  if (!cached.synced) {
    cached.synced = true;
    try {
      await Review.syncIndexes();
    } catch (err) {
      console.error("Review index sync failed:", err.message);
    }
  }

  return cached.conn;
}