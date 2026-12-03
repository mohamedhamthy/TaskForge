import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Columns3,
  FolderOpen,
  LayoutGrid,
  ListTodo,
  Settings,
  Sparkles,
  Users,
} from "lucide-react";

const steps = [
  {
    title: "Welcome to TaskForge",
    description:
      "TaskForge brings your projects, tasks, and team activity together in one workspace. Take a quick tour to see where to plan work and track progress.",
    icon: Sparkles,
  },
  {
    title: "Your dashboard",
    description:
      "The Overview brings together task summaries, project and team counts, and recent activity so you can see what needs attention.",
    icon: LayoutGrid,
  },
  {
    title: "Projects",
    description:
      "Create projects for your work, then view their progress and related tasks. Project controls depend on your workspace role.",
    icon: FolderOpen,
  },
  {
    title: "Tasks",
    description:
      "Create tasks inside a project, add details, assign a teammate, choose a priority and due date, and move work through its status.",
    icon: ListTodo,
  },
  {
    title: "Board and List views",
    description:
      "Use the Board to follow tasks through each status, or switch to List for a compact table of your work.",
    icon: Columns3,
  },
  {
    title: "Team management",
    description:
      "See workspace members and roles. Depending on your role, you can manage members and organize teams and team leads.",
    icon: Users,
  },
  {
    title: "Notifications and activity",
    description:
      "The notification bell shows updates for you. Project and task activity panels help you see what changed and when.",
    icon: Bell,
  },
  {
    title: "Profile and settings",
    description:
      "Your account details and password controls are available in Settings. You can return to this guide there whenever you need.",
    icon: Settings,
  },
];

export default function UserGuide({ onComplete, onSkip }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const skipButtonRef = useRef(null);
  const dialogRef = useRef(null);
  const step = steps[stepIndex];
  const StepIcon = step.icon;

  useEffect(() => {
    skipButtonRef.current?.focus();
  }, []);

  const dismiss = async (handler) => {
    if (saving) return;
    setSaving(true);
    setSaveError("");
    try {
      await handler();
    } catch (error) {
      setSaveError(
        error.message || "Unable to save your guide progress. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      dismiss(onSkip);
      return;
    }
    if (event.key !== "Tab") return;
    const buttons = dialogRef.current?.querySelectorAll(
      "button:not(:disabled)",
    );
    if (!buttons?.length) return;
    const firstButton = buttons[0];
    const lastButton = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === firstButton) {
      event.preventDefault();
      lastButton.focus();
    } else if (!event.shiftKey && document.activeElement === lastButton) {
      event.preventDefault();
      firstButton.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-navy/70 p-3 sm:p-6">
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-guide-title"
        aria-describedby="user-guide-description"
        onKeyDown={handleKeyDown}
        className="grid max-h-[calc(100dvh-24px)] w-full max-w-4xl grid-cols-1 overflow-hidden rounded-2xl border border-line bg-paper text-ink shadow-2xl dark:border-line dark:bg-paper md:min-h-[470px] md:grid-cols-[230px_minmax(0,1fr)]"
      >
        <aside className="hidden flex-col justify-between bg-navy p-7 text-white md:flex">
          <div>
            <div className="mb-10 flex items-center gap-2 text-sm font-bold">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/10">
                <Sparkles size={18} />
              </span>
              TaskForge
            </div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">
              Your quick tour
            </p>
            <h2 className="mt-3 font-display text-2xl font-semibold leading-tight">
              Make your work flow.
            </h2>
            <p className="mt-3 text-sm leading-6 text-white/75">
              Get to know the tools that help your team plan and finish work.
            </p>
          </div>
          <p className="text-xs text-white/60">A little guide to get you started.</p>
        </aside>

        <div className="flex min-h-0 flex-col">
          <header className="flex min-h-14 items-center justify-between gap-3 border-b border-line px-5 dark:border-line sm:px-7">
            <span className="text-sm font-bold text-ink md:hidden">
              TaskForge guide
            </span>
            <span className="hidden text-xs font-semibold text-muted md:inline">
              GETTING STARTED
            </span>
            <button
              ref={skipButtonRef}
              type="button"
              disabled={saving}
              onClick={() => dismiss(onSkip)}
              className="min-h-11 rounded-lg px-3 text-sm font-semibold text-muted hover:bg-canvas hover:text-ink disabled:opacity-60"
            >
              {saving ? "Saving..." : "Skip guide"}
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-8 sm:py-7">
            <div className="mb-5 flex items-center justify-between gap-4">
              <p className="m-0 text-xs font-bold uppercase tracking-[0.12em] text-coral">
                Step {stepIndex + 1} of {steps.length}
              </p>
              <div
                className="flex min-w-24 flex-1 gap-1.5"
                role="progressbar"
                aria-label="Guide progress"
                aria-valuemin={1}
                aria-valuemax={steps.length}
                aria-valuenow={stepIndex + 1}
                aria-valuetext={`Step ${stepIndex + 1} of ${steps.length}`}
              >
                {steps.map((item, index) => (
                  <span
                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                      index <= stepIndex ? "bg-coral" : "bg-canvas"
                    }`}
                    aria-hidden="true"
                    key={item.title}
                  />
                ))}
              </div>
            </div>
            <div className="mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-coral/10 text-coral sm:mb-6 sm:h-16 sm:w-16">
              <StepIcon size={28} aria-hidden="true" />
            </div>
            <h2
              id="user-guide-title"
              className="m-0 font-display text-2xl font-semibold leading-tight tracking-tight text-ink sm:text-3xl"
            >
              {step.title}
            </h2>
            <p
              id="user-guide-description"
              className="mb-0 mt-3 max-w-xl text-sm leading-6 text-muted sm:mt-4 sm:text-base sm:leading-7"
            >
              {step.description}
            </p>
            {saveError && (
              <p
                className="mt-5 break-words rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200"
                role="alert"
              >
                {saveError}
              </p>
            )}
          </div>

          <footer className="flex min-h-[76px] items-center justify-between gap-3 border-t border-line px-5 py-3 dark:border-line sm:px-8">
            <button
              type="button"
              disabled={stepIndex === 0 || saving}
              onClick={() => setStepIndex((current) => Math.max(0, current - 1))}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-paper px-3 text-sm font-semibold text-ink hover:border-coral disabled:cursor-not-allowed disabled:opacity-40 sm:px-4"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Previous
            </button>
            {stepIndex < steps.length - 1 ? (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  setStepIndex((current) =>
                    Math.min(steps.length - 1, current + 1),
                  )
                }
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-navy px-4 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-60 sm:px-5"
              >
                Next <ArrowRight size={16} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => dismiss(onComplete)}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-navy px-4 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-60 sm:px-5"
              >
                {saving ? "Saving..." : "Finish guide"}
                {!saving && <ArrowRight size={16} aria-hidden="true" />}
              </button>
            )}
          </footer>
        </div>
      </section>
    </div>
  );
}
