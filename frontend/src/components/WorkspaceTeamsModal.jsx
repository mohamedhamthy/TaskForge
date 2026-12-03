import { useCallback, useEffect, useMemo, useState } from "react";
import { Trash2, X } from "lucide-react";
import { api } from "../services/api";

const userId = (user) => String(user?._id || user || "");

export default function WorkspaceTeamsModal({
  workspaceId,
  currentUserId,
  role,
  members,
  tasks = [],
  onClose,
}) {
  const [teams, setTeams] = useState([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [lead, setLead] = useState("");
  const [memberChoices, setMemberChoices] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const isWorkspaceAdmin = ["OWNER", "ADMIN"].includes(role);
  const availableLeads = useMemo(
    () => members.filter((member) => member.role === "TEAM_LEAD"),
    [members],
  );

  const loadTeams = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.workspaceTeams(workspaceId);
      setTeams(data || []);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    let active = true;
    api
      .workspaceTeams(workspaceId)
      .then(({ data }) => {
        if (active) {
          setTeams(data || []);
          setError("");
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [workspaceId]);

  const createTeam = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.createWorkspaceTeam(workspaceId, {
        name: name.trim(),
        description: description.trim(),
        lead: lead || null,
        members: [],
      });
      setName("");
      setDescription("");
      setLead("");
      await loadTeams();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const updateLead = async (teamId, nextLead) => {
    setSaving(true);
    setError("");
    try {
      await api.assignWorkspaceTeamLead(workspaceId, teamId, nextLead);
      await loadTeams();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const addMember = async (teamId) => {
    const memberId = memberChoices[teamId];
    if (!memberId) return;
    setSaving(true);
    setError("");
    try {
      await api.addWorkspaceTeamMember(workspaceId, teamId, memberId);
      setMemberChoices((current) => ({ ...current, [teamId]: "" }));
      await loadTeams();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const removeMember = async (teamId, memberId) => {
    setSaving(true);
    setError("");
    try {
      await api.removeWorkspaceTeamMember(workspaceId, teamId, memberId);
      await loadTeams();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteTeam = async (team) => {
    if (!window.confirm(`Delete the team "${team.name}"?`)) return;
    setSaving(true);
    setError("");
    try {
      await api.deleteWorkspaceTeam(workspaceId, team._id);
      setTeams((current) => current.filter((entry) => entry._id !== team._id));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop dark:[background:rgba(5,_7,_10,_0.74)]"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        className="[width:min(100%,_720px)] [max-height:85vh] [overflow:auto] [padding:24px] [border:1px_solid_var(--line)] [border-radius:10px] bg-paper [box-shadow:0_24px_80px_rgba(31,_37,_52,_0.2)] dark:text-ink dark:border-line dark:bg-paper"
        role="dialog"
        aria-modal="true"
        aria-labelledby="workspace-teams-title"
      >
        <header className="flex items-start justify-between">
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-coral">
              WORKSPACE MANAGEMENT
            </p>
            <h2
              id="workspace-teams-title"
              className="font-display text-xl font-semibold"
            >
              Teams and team leads
            </h2>
          </div>
          <button
            type="button"
            className="text-muted"
            aria-label="Close teams"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </header>

        {isWorkspaceAdmin && (
          <form
            className="mt-5 grid gap-3 rounded-lg border border-line bg-canvas p-4"
            onSubmit={createTeam}
          >
            <h3 className="font-display text-sm font-semibold">
              Create a team
            </h3>
            <label className="grid gap-1 text-xs text-muted">
              Team name
              <input
                required
                minLength="2"
                maxLength="100"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="grid gap-1 text-xs text-muted">
              Description
              <textarea
                maxLength="500"
                rows="2"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <label className="grid gap-1 text-xs text-muted">
              Team lead
              <select
                value={lead}
                onChange={(event) => setLead(event.target.value)}
              >
                <option value="">Assign later</option>
                {availableLeads.map((member) => (
                  <option key={userId(member.user)} value={userId(member.user)}>
                    {member.user?.name || member.user?.email || "Team lead"}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="action-button w-fit bg-navy text-white"
              disabled={saving}
            >
              {saving ? "Saving..." : "Create team"}
            </button>
          </form>
        )}

        {error && (
          <p className="mt-3 text-sm text-rose-700" role="alert">
            {error}
          </p>
        )}
        {loading ? (
          <p className="mt-5 text-sm text-muted" role="status">
            Loading teams...
          </p>
        ) : teams.length ? (
          <div className="mt-5 grid gap-3">
            {teams.map((team) => {
              const teamLeadId = userId(team.lead);
              const canManageTeam =
                isWorkspaceAdmin || teamLeadId === currentUserId;
              const teamMemberIds = new Set((team.members || []).map(userId));
              const teamTasks = tasks.filter(
                (task) => String(task.teamId) === team._id,
              );
              const completedTasks = teamTasks.filter(
                (task) => task.status === "done",
              ).length;
              const availableMembers = members.filter(
                (member) => !teamMemberIds.has(userId(member.user)),
              );
              return (
                <article
                  className="rounded-lg border border-line p-4"
                  key={team._id}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold">
                        {team.name}
                      </h3>
                      {team.description && (
                        <p className="mt-1 text-sm text-muted">
                          {team.description}
                        </p>
                      )}
                      <p className="mt-2 text-xs text-muted">
                        {completedTasks} of {teamTasks.length} visible tasks
                        completed
                      </p>
                    </div>
                    {isWorkspaceAdmin && (
                      <button
                        type="button"
                        className="action-button border border-line"
                        aria-label={`Delete ${team.name}`}
                        disabled={saving}
                        onClick={() => deleteTeam(team)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                  {isWorkspaceAdmin ? (
                    <label className="mt-3 grid gap-1 text-xs text-muted">
                      Team lead
                      <select
                        value={teamLeadId}
                        disabled={saving}
                        onChange={(event) => {
                          if (event.target.value)
                            updateLead(team._id, event.target.value);
                        }}
                      >
                        <option value="">No lead assigned</option>
                        {availableLeads.map((member) => (
                          <option
                            key={userId(member.user)}
                            value={userId(member.user)}
                          >
                            {member.user?.name ||
                              member.user?.email ||
                              "Team lead"}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <p className="mt-2 text-xs text-muted">
                      Lead: {team.lead?.name || "Not assigned"}
                    </p>
                  )}
                  <div className="mt-3">
                    <h4 className="text-xs font-semibold text-ink">Members</h4>
                    <ul className="mt-1 divide-y divide-line">
                      {(team.members || []).map((member) => {
                        const id = userId(member);
                        return (
                          <li
                            className="flex items-center justify-between gap-2 py-2 text-sm"
                            key={id}
                          >
                            <span>
                              {member.name || member.email || "Team member"}
                              {id === teamLeadId ? " · Lead" : ""}
                            </span>
                            {canManageTeam && id !== teamLeadId && (
                              <button
                                type="button"
                                className="text-xs text-muted hover:text-rose-700"
                                disabled={saving}
                                onClick={() => removeMember(team._id, id)}
                              >
                                Remove
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    {canManageTeam && availableMembers.length > 0 && (
                      <div className="mt-2 flex gap-2">
                        <select
                          className="min-w-0 flex-1"
                          aria-label={`Choose a member for ${team.name}`}
                          value={memberChoices[team._id] || ""}
                          onChange={(event) =>
                            setMemberChoices((current) => ({
                              ...current,
                              [team._id]: event.target.value,
                            }))
                          }
                        >
                          <option value="">Add workspace member</option>
                          {availableMembers.map((member) => (
                            <option
                              key={userId(member.user)}
                              value={userId(member.user)}
                            >
                              {member.user?.name ||
                                member.user?.email ||
                                "Team member"}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="action-button border border-line"
                          disabled={saving || !memberChoices[team._id]}
                          onClick={() => addMember(team._id)}
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="mt-5 text-sm text-muted">
            No teams have been created for this workspace.
          </p>
        )}
      </section>
    </div>
  );
}
