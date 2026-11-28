import mongoose from "mongoose";

const teamMemberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    role: {
      type: String,
      enum: ["OWNER", "ADMIN", "TEAM_LEAD", "MEMBER"],
      default: "MEMBER",
    },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    logoUrl: { type: String, trim: true, maxlength: 2048, default: "" },
    settings: {
      timezone: { type: String, trim: true, maxlength: 100, default: "UTC" },
      weekStartsOn: { type: Number, min: 0, max: 6, default: 1 },
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    members: { type: [teamMemberSchema], default: [] },
  },
  { timestamps: true },
);

teamSchema.index({ "members.user": 1 });
export default mongoose.model("Team", teamSchema);
