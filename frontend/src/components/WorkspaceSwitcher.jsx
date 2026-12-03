import { useRef, useState } from "react";
import { Check, ChevronDown, Plus, X } from "lucide-react";

import { api } from "../services/api";

export default function WorkspaceSwitcher({
  teams,
  activeTeam,
  canCreateWorkspace,
  canManageWorkspace,
  createWorkspaceOpen,
  onSelect,
  onCreated,
  onUpdated,
  onOpenCreateWorkspace,
  onCloseCreateWorkspace,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [weekStartsOn, setWeekStartsOn] = useState("1");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const savingRef = useRef(false);

  const saveWorkspace = async (event) => {
    event.preventDefault();

    if (savingRef.current) return;
    if (!name.trim()) {
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError("");

    try {
      const workspaceData = {
        name: name.trim(),
        description: description.trim(),
        logoUrl: logoUrl.trim(),
        settings: {
          timezone: timezone.trim(),
          weekStartsOn: Number(weekStartsOn),
        },
      };
      const response = editOpen
        ? await api.updateTeam(activeTeam._id, workspaceData)
        : await api.createTeam(workspaceData);
      if (editOpen) onUpdated(response.data);
      else onCreated(response.data);
      setName("");
      setDescription("");
      setLogoUrl("");
      setTimezone("UTC");
      setWeekStartsOn("1");
      onCloseCreateWorkspace();
      setEditOpen(false);
      setMenuOpen(false);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <>
      <div className="relative [margin-bottom:26px]">
        <button
          className="flex items-center [gap:9px] [margin-bottom:26px] [padding:9px] [border:1px_solid_var(--line)] [border-radius:9px] text-xs [&_>_svg]:[margin-left:auto] [&_>_svg]:text-muted [&_b]:[display:block] [&_small]:[display:block] [&_small]:text-muted [&_small]:[font-size:10px] [&_small]:[margin-top:2px] max-[760px]:[&_>_svg]:[display:none] max-[760px]:justify-center max-[760px]:[padding:6px] dark:text-ink dark:border-line dark:bg-paper dark:[&_>_svg]:text-muted"
          type="button"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {activeTeam?.logoUrl ? (
            <img className="h-[26px] w-[26px] rounded-md object-cover" src={activeTeam.logoUrl} alt="" />
          ) : (
            <span className="[width:26px] [height:26px] [border-radius:7px] grid place-items-center [color:#fff] [background:#596479] font-bold">
              {activeTeam?.name?.slice(0, 1).toUpperCase() || "W"}
            </span>
          )}
          <span className="flex-1 min-w-0 [&_b]:[overflow:hidden] [&_b]:[text-overflow:ellipsis] [&_b]:[white-space:nowrap] dark:[&_small]:text-muted">
            <b>{activeTeam?.name || "Select a workspace"}</b>
            <small>Workspace</small>
          </span>
          <ChevronDown size={15} />
        </button>

        {menuOpen && (
          <div
            className="absolute [z-index:20] [top:calc(100%_+_7px)] [left:0] grid [gap:4px] w-full [padding:7px] [border:1px_solid_var(--line)] [border-radius:8px] bg-paper [box-shadow:var(--shadow)] dark:text-ink dark:border-line dark:bg-paper"
            role="menu"
          >
            <p className="[margin:3px_7px_5px] text-muted [font-size:9px] font-bold uppercase">
              Your workspaces
            </p>
            {canManageWorkspace && activeTeam && (
              <button
                className="w-full rounded-md px-2 py-2 text-left text-xs text-ink hover:bg-canvas"
                type="button"
                role="menuitem"
                onClick={() => {
                  setName(activeTeam.name || "");
                  setDescription(activeTeam.description || "");
                  setLogoUrl(activeTeam.logoUrl || "");
                  setTimezone(activeTeam.settings?.timezone || "UTC");
                  setWeekStartsOn(String(activeTeam.settings?.weekStartsOn ?? 1));
                  setError("");
                  setMenuOpen(false);
                  onCloseCreateWorkspace();
                  setEditOpen(true);
                }}
              >
                Workspace settings
              </button>
            )}
            {teams.map((team) => (
              <button
                className="flex items-center gap-2 w-full [min-height:36px] [padding:6px_8px] border-0 [border-radius:5px] text-ink [background:transparent] text-left [font:inherit] [font-size:11px] [&:hover]:[background:#f7f0ee] [&_>_svg]:[margin-left:auto] [&_>_svg]:text-coral dark:[&:hover]:text-ink dark:[&:hover]:[background:#37343a]"
                key={team._id}
                role="menuitem"
                type="button"
                onClick={() => {
                  onSelect(team._id);
                  setMenuOpen(false);
                }}
              >
                <span className="grid [flex:0_0_24px] place-items-center [width:24px] [height:24px] [border-radius:6px] [color:#fff] [background:#596479] [font-size:10px] font-bold">
                  {team.name.slice(0, 1).toUpperCase()}
                </span>
                <span>{team.name}</span>
                {team._id === activeTeam?._id && <Check size={15} />}
              </button>
            ))}
            {canCreateWorkspace && (
              <button
                className="flex items-center gap-2 w-full [min-height:36px] [padding:6px_8px] border-0 [border-radius:5px] text-ink [background:transparent] text-left [font:inherit] [font-size:11px] [&:hover]:[background:#f7f0ee] [margin-top:4px] [border-top:1px_solid_var(--line)] [border-radius:0_0_5px_5px] text-coral dark:[&:hover]:text-ink dark:[&:hover]:[background:#37343a] dark:border-line"
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenCreateWorkspace();
                  setEditOpen(false);
                  setName("");
                  setDescription("");
                  setLogoUrl("");
                  setTimezone("UTC");
                  setWeekStartsOn("1");
                  setError("");
                }}
              >
                <Plus size={15} />
                Create workspace
              </button>
            )}
          </div>
        )}
      </div>

      {(createWorkspaceOpen || editOpen) && (
        <div
          className="modal-backdrop dark:[background:rgba(5,_7,_10,_0.74)]"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              onCloseCreateWorkspace();
              setEditOpen(false);
            }
          }}
        >
          <form
            className="modal-form dark:text-ink dark:border-line dark:bg-paper"
            onSubmit={saveWorkspace}
          >
            <div className="flex items-start justify-between [&_h2]:[margin:0] [&_h2]:[font:600_20px_'Space_Grotesk']">
              <div>
                <p className="[font-size:10px] uppercase [letter-spacing:0.12em] text-coral font-bold [margin:0_0_9px]">
                  {editOpen ? "WORKSPACE SETTINGS" : "NEW WORKSPACE"}
                </p>
                <h2>{editOpen ? "Workspace settings" : "Create workspace"}</h2>
              </div>
              <button
                type="button"
                className="border-0 text-muted [background:transparent] [font-size:24px] [line-height:1]"
                aria-label="Close dialog"
                disabled={saving}
                onClick={() => {
                  onCloseCreateWorkspace();
                  setEditOpen(false);
                }}
              >
                <X size={17} />
              </button>
            </div>
            <label>
              Workspace name
              <input
                autoFocus
                required
                maxLength="100"
                minLength="2"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Product Studio"
              />
            </label>
            <label>
              Description
              <textarea
                maxLength="500"
                rows="3"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What is this workspace for?"
              />
            </label>
            <label>
              Workspace logo URL (optional)
              <input
                type="url"
                maxLength="2048"
                value={logoUrl}
                onChange={(event) => setLogoUrl(event.target.value)}
                placeholder="https://example.com/logo.png"
              />
            </label>
            <label>
              Time zone
              <input
                required
                maxLength="100"
                value={timezone}
                onChange={(event) => setTimezone(event.target.value)}
                placeholder="UTC"
              />
            </label>
            <label>
              Week starts on
              <select
                value={weekStartsOn}
                onChange={(event) => setWeekStartsOn(event.target.value)}
              >
                <option value="1">Monday</option>
                <option value="0">Sunday</option>
                <option value="6">Saturday</option>
              </select>
            </label>
            {error && (
              <p
                className="[margin:0] [color:#a94c43] [font-size:10px] dark:[color:#ffaaa0]"
                role="alert"
              >
                {error}
              </p>
            )}
            <div className="flex [justify-content:end] gap-2 [margin-top:5px]">
              <button
                type="button"
                className="action-button [color:#77747a] [border:1px_solid_var(--line)] [background:#fffefa] dark:text-ink dark:border-line dark:[background:#30333a] dark:[&:hover]:[background:#3a3d45]"
                disabled={saving}
                onClick={() => {
                  onCloseCreateWorkspace();
                  setEditOpen(false);
                }}
              >
                Cancel
              </button>
              <button
                className="action-button [color:#fff] bg-navy [box-shadow:0_4px_10px_rgba(36,_44,_61,_0.17)]"
                disabled={saving}
              >
                {saving ? "Saving..." : editOpen ? "Save settings" : "Create workspace"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
