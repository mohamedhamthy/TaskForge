import nodemailer from "nodemailer";

let transporter;
const escapeHtml = (value) =>
  value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);

function getTransporter() {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) return null;

  const port = Number(process.env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("SMTP_PORT must be a valid port");

  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (Boolean(user) !== Boolean(pass))
    throw new Error("SMTP_USER and SMTP_PASS must be configured together");

  transporter ||= nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    ...(user ? { auth: { user, pass } } : {}),
  });
  return transporter;
}

export async function sendWorkspaceInvitation({ to, workspaceName, url }) {
  const mailer = getTransporter();
  if (!mailer) return { sent: false, reason: "SMTP is not configured" };

  const from = process.env.SMTP_FROM?.trim();
  if (!from) throw new Error("SMTP_FROM is required when SMTP is configured");
  const safeWorkspaceName = escapeHtml(workspaceName);
  const safeUrl = escapeHtml(url);

  await mailer.sendMail({
    from,
    to,
    subject: `Invitation to join ${workspaceName} on TaskForge`,
    text: `You have been invited to join ${workspaceName} on TaskForge. Accept your invitation: ${url}`,
    html: `<p>You have been invited to join <strong>${safeWorkspaceName}</strong> on TaskForge.</p><p><a href="${safeUrl}">Accept invitation</a></p><p>This invitation expires in seven days.</p>`,
  });
  return { sent: true };
}

export async function sendEmailVerification({ to, url }) {
  const mailer = getTransporter();
  if (!mailer) return { sent: false, reason: "SMTP is not configured" };

  const from = process.env.SMTP_FROM?.trim();
  if (!from) throw new Error("SMTP_FROM is required when SMTP is configured");
  const safeUrl = escapeHtml(url);

  await mailer.sendMail({
    from,
    to,
    subject: "Verify your TaskForge email address",
    text: `Verify your TaskForge email address: ${url}\nThis link expires in 24 hours and can only be used once.`,
    html: `<p>Verify your TaskForge email address.</p><p><a href="${safeUrl}">Verify email</a></p><p>This link expires in 24 hours and can only be used once.</p>`,
  });
  return { sent: true };
}
