import { useEffect, useState } from "react";
import { useAuthStore } from "../store/auth";
import { api } from "../services/api";

export function EmailVerification({ token }) {
  const { user, initialize } = useAuthStore();
  const [status, setStatus] = useState("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    api
      .verifyEmail(token)
      .then(async ({ data }) => {
        if (!active) return;
        const url = new URL(window.location.href);
        url.searchParams.delete("verifyEmail");
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
        setMessage("Your email address has been verified.");
        setStatus("success");
        if (user?.email.toLowerCase() === data.email.toLowerCase())
          await initialize();
      })
      .catch((error) => {
        if (!active) return;
        setMessage(error.message);
        setStatus("error");
      });
    return () => {
      active = false;
    };
  }, [initialize, token, user?.email]);

  return (
    <main className="grid min-h-screen place-items-center bg-canvas p-6 text-ink">
      <section className="w-full max-w-md rounded-xl border border-line bg-paper p-6 shadow-lg">
        <h1 className="font-display text-xl font-semibold">Email verification</h1>
        <p className="mt-3 text-sm text-muted" role={status === "error" ? "alert" : "status"}>
          {status === "loading" ? "Verifying your email address…" : message}
        </p>
        {status !== "loading" && (
          <a className="action-button mt-5 inline-flex bg-navy text-white" href="/">
            Continue to TaskForge
          </a>
        )}
      </section>
    </main>
  );
}

export function EmailVerificationPrompt({ user }) {
  const { logout } = useAuthStore();
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const resend = async () => {
    setLoading(true);
    setMessage("");
    try {
      const { data } = await api.resendEmailVerification();
      setMessage(
        data.emailSent
          ? "A new verification email has been sent."
          : "Email delivery is unavailable. Contact your administrator or try again later.",
      );
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-canvas p-6 text-ink">
      <section className="w-full max-w-md rounded-xl border border-line bg-paper p-6 shadow-lg">
        <h1 className="font-display text-xl font-semibold">Verify your email</h1>
        <p className="mt-3 text-sm text-muted">
          Verify <strong>{user.email}</strong> to access your TaskForge workspace.
        </p>
        {message && (
          <p className="mt-4 text-sm text-muted" role="status">
            {message}
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            className="action-button bg-navy text-white"
            disabled={loading}
            onClick={resend}
          >
            {loading ? "Sending…" : "Resend verification email"}
          </button>
          <button
            className="action-button border border-line bg-paper text-ink"
            onClick={() => logout()}
          >
            Sign out
          </button>
        </div>
      </section>
    </main>
  );
}
