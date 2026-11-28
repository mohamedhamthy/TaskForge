import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { dynamicStyles } from "../../tailwindStyles.js";
import Avatar from "../ui/Avatar";

export default function DashboardInsights({
  canManageProjects,
  activityItems,
  projects,
  tasks,
  onCreateProject,
  onOpenMembers,
  onViewActivity,
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  const runAction = (action) => {
    setMenuOpen(false);
    action();
  };

  return (
    <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2 [[data-view=calendar]_&]:hidden">
      <div className="rounded-[var(--radius-md)] border border-line bg-paper p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center justify-between [&_h2]:m-0 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:tracking-tight [&_p]:mt-2 [&_p]:text-sm [&_p]:text-muted">
          <div>
            <h2>Recent activity</h2>
            <p>
              {projects[0]
                ? `Latest updates in ${projects[0].name}`
                : "Create a project to start tracking activity."}
            </p>
          </div>
          <button
            className="border-0 bg-transparent text-xs font-semibold text-coral hover:underline [&_span]:ml-1 [&_span]:text-sm"
            onClick={onViewActivity}
          >
            View all <span>→</span>
          </button>
        </div>
        <div className="[margin-top:21px]">
          {activityItems.slice(0, 3).map((item) => (
            <div
              className="flex gap-3 border-t border-line py-3 [&_p]:m-0 [&_p]:text-sm [&_p]:text-muted [&_strong]:font-semibold [&_strong]:text-ink [&_small]:mt-1 [&_small]:block [&_small]:text-xs [&_small]:text-muted"
              key={item._id}
            >
              <Avatar as="div" name={item.user?.name || "Team member"} />
              <p>
                <strong>{item.user?.name || "Team member"}</strong>{" "}
                {item.action}
                <small>{new Date(item.createdAt).toLocaleString()}</small>
              </p>
            </div>
          ))}
          {!activityItems.length && (
            <p className="border-t border-line py-3 text-sm text-muted">
              {projects.length
                ? "No activity recorded yet."
                : "Activity will appear here when your workspace has a project."}
            </p>
          )}
        </div>
      </div>
      <div className="rounded-[var(--radius-md)] border border-line bg-paper p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center justify-between [&_h2]:m-0 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:tracking-tight [&_p]:mt-2 [&_p]:text-sm [&_p]:text-muted">
          <div>
            <h2>Project progress</h2>
            <p>Across your active projects</p>
          </div>
          <div className="relative [&_>_button]:[cursor:pointer]">
            <button
              className="relative grid place-items-center border-0 [background:transparent] [color:#9b999b]"
              type="button"
              aria-label="More project progress actions"
              aria-expanded={menuOpen}
              aria-controls="progress-menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <MoreHorizontal size={17} />
            </button>
            {menuOpen && (
              <div
                className="absolute [z-index:5] [top:calc(100%_+_6px)] [right:0] grid [min-width:150px] [padding:5px] [border:1px_solid_var(--line)] [border-radius:7px] bg-paper [box-shadow:0_8px_24px_rgba(37,_36,_42,_0.12)] [&_button]:[padding:9px_10px] [&_button]:border-0 [&_button]:[border-radius:4px] [&_button]:text-ink [&_button]:[background:transparent] [&_button]:text-left [&_button]:[font:inherit] [&_button]:text-xs [&_button]:[cursor:pointer] [&_button:hover]:[background:var(--line)]"
                id="progress-menu"
              >
                {canManageProjects && (
                  <button
                    type="button"
                    onClick={() => runAction(onCreateProject)}
                  >
                    Create project
                  </button>
                )}
                <button type="button" onClick={() => runAction(onOpenMembers)}>
                  Team members
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="[margin-top:23px] space-y-5">
          {projects.slice(0, 3).map((project, index) => {
            const projectTasks = tasks.filter(
              (task) => task.projectId === project._id,
            );
            const completedTasks = projectTasks.filter(
              (task) => task.status === "done",
            ).length;
            const progress = projectTasks.length
              ? Math.round((completedTasks / projectTasks.length) * 100)
              : 0;
            const color = ["coral", "sky", "lilac"][index];

            return (
              <div key={project._id}>
                <div className="flex items-center gap-2 text-sm [&_b]:truncate [&_b]:font-medium [&_span:last-child]:ml-auto [&_span:last-child]:shrink-0 [&_span:last-child]:text-xs [&_span:last-child]:text-muted">
                  <span
                    className={`inline-block h-2 w-2 shrink-0 rounded-sm ${dynamicStyles.color[color]}`}
                  />
                  <b>{project.name}</b>
                  <span>{progress}%</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-canvas">
                  <span
                    className={`block h-full rounded-full ${dynamicStyles.color[color]}`}
                    style={{ width: `${progress}%` }}
                  />
                </div>
                {!projectTasks.length && (
                  <p className="mt-1 text-xs text-muted">No tasks yet</p>
                )}
              </div>
            );
          })}
          {!projects.length && (
            <p className="text-sm text-muted">
              Project progress will appear here after you create a project.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
