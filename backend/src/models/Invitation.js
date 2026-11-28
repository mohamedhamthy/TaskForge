import mongoose from "mongoose";

const invitationSchema = new mongoose.Schema(
  {
    workspace: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true,
      index: true,
    },
    email: { type: String, required: true, lowercase: true, trim: true },
    role: {
      type: String,
      enum: ["ADMIN", "TEAM_LEAD", "MEMBER"],
      default: "MEMBER",
    },
    tokenHash: { type: String, required: true, unique: true, select: false },
    status: {
      type: String,
      enum: ["PENDING", "ACCEPTED", "EXPIRED", "REVOKED"],
      default: "PENDING",
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    acceptedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    acceptedAt: Date,
    expiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: true },
);

invitationSchema.index(
  { workspace: 1, email: 1 },
  { unique: true, partialFilterExpression: { status: "PENDING" } },
);

export default mongoose.model("Invitation", invitationSchema);
