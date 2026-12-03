import jwt from "jsonwebtoken";
import User from "../models/User.js";

export async function requireAuth(req, res, next) {
  let payload;
  try {
    const token = req.headers.authorization?.startsWith("Bearer ")
      ? req.headers.authorization.slice(7)
      : null;
    if (!token)
      return res
        .status(401)
        .json({ success: false, message: "Authentication required" });
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res
      .status(401)
      .json({ success: false, message: "Invalid or expired token" });
  }

  if (
    typeof payload.userId !== "string" ||
    !/^[a-f\d]{24}$/i.test(payload.userId)
  )
    return res
      .status(401)
      .json({ success: false, message: "Invalid or expired token" });

  req.user = await User.findById(payload.userId).select(
    "_id name email avatar tokenVersion mustChangePassword emailVerifiedAt",
  );
  if (!req.user)
    return res
      .status(401)
      .json({ success: false, message: "User no longer exists" });
  if (payload.tokenVersion !== req.user.tokenVersion)
    return res
      .status(401)
      .json({ success: false, message: "Token has been revoked" });
  const accountSetupRoutes = [
    "/me",
    "/logout",
    "/change-password",
    "/email-verification/resend",
  ];
  if (
    req.user.mustChangePassword &&
    (req.baseUrl !== "/api/auth" || !accountSetupRoutes.includes(req.path))
  ) {
    return res.status(403).json({
      success: false,
      message: "You must change your password before continuing",
      code: "PASSWORD_CHANGE_REQUIRED",
    });
  }
  if (
    !req.user.emailVerifiedAt &&
    (req.baseUrl !== "/api/auth" || !accountSetupRoutes.includes(req.path))
  ) {
    return res.status(403).json({
      success: false,
      message: "Verify your email address before continuing",
      code: "EMAIL_VERIFICATION_REQUIRED",
    });
  }
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.membership?.role))
      return res.status(403).json({
        success: false,
        message: "You do not have permission to perform this action",
      });
    next();
  };
}
