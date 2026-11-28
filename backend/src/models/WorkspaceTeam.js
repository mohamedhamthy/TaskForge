import mongoose from "mongoose";

const workspaceTeamSchema = new mongoose.Schema(
  {
    workspace: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    lead: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    members: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true },
);

workspaceTeamSchema.index({ workspace: 1, lead: 1 });
workspaceTeamSchema.index({ workspace: 1, members: 1 });

export default mongoose.model("WorkspaceTeam", workspaceTeamSchema);
