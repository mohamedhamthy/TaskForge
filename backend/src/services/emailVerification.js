import { createHash, randomBytes } from "node:crypto";
import { sendEmailVerification } from "./email.js";

export const hashVerificationToken = (token) =>
  createHash("sha256").update(token).digest("hex");

export async function issueEmailVerification(user) {
  const token = randomBytes(32).toString("base64url");
  user.emailVerificationTokenHash = hashVerificationToken(token);
  user.emailVerificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await user.save();

  const origin = (
    process.env.FRONTEND_URL ||
    process.env.CLIENT_ORIGIN?.split(",")[0] ||
    "http://127.0.0.1:5173"
  )
    .trim()
    .replace(/\/+$/, "");
  try {
    const delivery = await sendEmailVerification({
      to: user.email,
      url: `${origin}/?verifyEmail=${encodeURIComponent(token)}`,
    });
    return delivery.sent;
  } catch (error) {
    console.error("Email verification delivery failed:", error.name);
    return false;
  }
}
