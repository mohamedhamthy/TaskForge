import {
  AlertTriangle,
  Check,
  Clock3,
  Layers,
  ListTodo,
  Users,
} from "lucide-react";
import StatCard from "../ui/StatCard";

export default function SummaryCards({
  totalTaskCount,
  completedCount,
  pendingCount,
  overdueCount,
  memberCount,
  teamCount,
}) {
  return (
    <section
      className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 [[data-view=calendar]_&]:hidden"
      aria-label="Workspace summary"
    >
      <StatCard
        icon={<ListTodo size={18} />}
        label="Total tasks"
        value={totalTaskCount}
        detail="Visible to you"
        iconClassName="bg-coral/10 text-coral"
      />
      <StatCard
        icon={<Check size={18} />}
        label="Completed"
        value={completedCount}
        detail="Completed work"
        iconClassName="bg-[var(--success-bg)] text-[var(--success-ink)]"
      />
      <StatCard
        icon={<Clock3 size={18} />}
        label="Pending"
        value={pendingCount}
        detail="Not completed"
        iconClassName="bg-[var(--priority-high-bg)] text-[var(--priority-high-ink)]"
      />
      <StatCard
        icon={<AlertTriangle size={18} />}
        label="Overdue"
        value={overdueCount}
        detail="Past deadline"
        iconClassName="bg-coral/10 text-coral"
      />
      <StatCard
        icon={<Users size={18} />}
        label="Members"
        value={memberCount}
        detail="Workspace people"
        iconClassName="bg-canvas text-[var(--role-lead)]"
      />
      <StatCard
        icon={<Layers size={18} />}
        label="Teams"
        value={teamCount}
        detail="Teams you can access"
        iconClassName="bg-[var(--success-bg)] text-[var(--success-ink)]"
      />
    </section>
  );
}
