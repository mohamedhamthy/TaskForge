import { CalendarDays } from "lucide-react";
import EmptyState from "../ui/EmptyState";

const statuses = ["backlog", "todo", "progress", "review", "done"];
const statusLabel = (status) =>
  ({
    backlog: "Backlog",
    todo: "To do",
    progress: "In progress",
    review: "Review",
    done: "Done",
  })[status] || status;

export default function TaskList({
  tasks,
  onOpenTask,
  onMoveTask,
  canCompleteTasks,
}) {
  if (!tasks.length)
    return (
      <EmptyState
        icon={CalendarDays}
        title="No tasks to show"
        description="Try a different search, priority, or project."
      />
    );

  return (
    <div className="w-full overflow-x-auto rounded-lg border border-line bg-paper shadow-[var(--shadow-card)]">
      <table className="w-full min-w-[680px] border-collapse text-left text-sm">
        <thead className="bg-canvas text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="px-4 py-3 font-semibold">Task</th>
            <th className="px-4 py-3 font-semibold">Status</th>
            <th className="px-4 py-3 font-semibold">Priority</th>
            <th className="px-4 py-3 font-semibold">Assignee</th>
            <th className="px-4 py-3 font-semibold">Due date</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {tasks.map((task) => (
            <tr key={task.id} className="text-ink">
              <td className="max-w-[360px] px-4 py-3">
                <button
                  type="button"
                  className="block max-w-full truncate text-left font-semibold hover:text-coral focus-visible:outline-coral"
                  onClick={() => onOpenTask(task.id)}
                >
                  {task.title}
                </button>
                <span className="mt-1 block truncate text-xs text-muted">
                  {task.project}
                </span>
              </td>
              <td className="px-4 py-3">
                <select
                  aria-label={`Move ${task.title} to another column`}
                  className="max-w-36 rounded-md border border-line bg-field px-2 py-1.5 text-xs"
                  value={task.status}
                  onChange={(event) => onMoveTask(task.id, event.target.value)}
                >
                  {statuses
                    .filter(
                      (status) => status !== "done" || canCompleteTasks,
                    )
                    .map((status) => (
                      <option key={status} value={status}>
                        {statusLabel(status)}
                      </option>
                    ))}
                </select>
              </td>
              <td className="px-4 py-3 text-xs">{task.priority}</td>
              <td className="px-4 py-3 text-xs">{task.assignee}</td>
              <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">
                {task.due}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
