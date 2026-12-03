import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import User from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler, validate } from "../middleware/validate.js";
import { passwordSchema } from "../validation/password.js";
import {
  hashVerificationToken,
  issueEmailVerification,
} from "../services/emailVerification.js";

const router = Router();
const registration = z
  .object({
    name: z.string().trim().min(1, "Full name is required").max(80),
    email: z
      .string()
      .trim()
      .max(254)
      .email()
      .transform((email) => email.toLowerCase()),
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Confirm your password").max(100),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });
const credentials = z.object({
  email: z
    .string()
    .trim()
    .max(254)
    .email()
    .transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(100),
});
const passwordChange = z
  .object({
    currentPassword: z.string().min(1).max(100),
    newPassword: passwordSchema,
  })
  .refine((values) => values.currentPassword !== values.newPassword, {
    path: ["newPassword"],
    message: "New password must differ from the current password",
  });
const tokenFor = (user) =>
  jwt.sign(
    { userId: user._id.toString(), tokenVersion: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: "7d" },
  );
const safeUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  avatar: user.avatar,
  mustChangePassword: user.mustChangePassword,
  emailVerified: Boolean(user.emailVerifiedAt),
});

router.post(
  "/register",
  validate(registration),
  asyncHandler(async (req, res) => {
    const passwordHash = await bcrypt.hash(req.body.password, 12);
    let user;
    try {
      user = await User.create({
        name: req.body.name,
        email: req.body.email,
        passwordHash,
        emailVerifiedAt: null,
      });
    } catch (error) {
      if (error.code === 11000 && error.keyPattern?.email) {
        return res
          .status(409)
          .json({ success: false, message: "Email is already registered" });
      }
      throw error;
    }
    const emailSent = await issueEmailVerification(user);
    res.status(201).json({
      success: true,
      message: emailSent
        ? "Registration successful. Verify your email before signing in."
        : "Registration successful, but the verification email could not be sent. Sign in later to request another.",
      data: { user: safeUser(user), token: tokenFor(user), emailSent },
    });
  }),
);

router.post(
  "/verify-email",
  validate(z.object({ token: z.string().min(1).max(200) })),
  asyncHandler(async (req, res) => {
    const user = await User.findOneAndUpdate(
      {
        emailVerificationTokenHash: hashVerificationToken(req.body.token),
        emailVerificationExpiresAt: { $gt: new Date() },
        emailVerifiedAt: null,
      },
      {
        $set: { emailVerifiedAt: new Date() },
        $unset: {
          emailVerificationTokenHash: "",
          emailVerificationExpiresAt: "",
        },
      },
      { new: true },
    ).select("email");
    if (!user)
      return res.status(410).json({
        success: false,
        message: "This verification link is invalid, expired, or already used",
      });
    res.json({
      success: true,
      message: "Email address verified",
      data: { email: user.email },
    });
  }),
);

router.post(
  "/email-verification/resend",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "Account not found" });
    const emailSent = user.emailVerifiedAt
      ? false
      : await issueEmailVerification(user);
    res.json({
      success: true,
      message: user.emailVerifiedAt
        ? "This email address is already verified"
        : emailSent
          ? "A new verification email has been sent"
          : "The verification email could not be sent. Try again later.",
      data: { emailSent },
    });
  }),
);

router.post(
  "/login",
  validate(credentials),
  asyncHandler(async (req, res) => {
    const user = await User.findOne({ email: req.body.email }).select(
      "+passwordHash",
    );
    if (!user || !(await bcrypt.compare(req.body.password, user.passwordHash)))
      return res
        .status(401)
        .json({ success: false, message: "Incorrect email or password" });
    res.json({
      success: true,
      message: "Login Successful!",
      data: { user: safeUser(user), token: tokenFor(user) },
    });
  }),
);

router.post(
  "/change-password",
  requireAuth,
  validate(passwordChange),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select("+passwordHash");
    if (
      !user ||
      !(await bcrypt.compare(req.body.currentPassword, user.passwordHash))
    )
      return res
        .status(400)
        .json({ success: false, message: "Current password is incorrect" });
    user.passwordHash = await bcrypt.hash(req.body.newPassword, 12);
    user.mustChangePassword = false;
    user.tokenVersion += 1;
    await user.save();
    res.json({
      success: true,
      data: { user: safeUser(user), token: tokenFor(user) },
    });
  }),
);

router.get("/me", requireAuth, (req, res) =>
  res.json({ success: true, data: { user: safeUser(req.user) } }),
);
router.post(
  "/logout",
  requireAuth,
  asyncHandler(async (req, res) => {
    await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
    res.status(204).send();
  }),
);
export default router;
