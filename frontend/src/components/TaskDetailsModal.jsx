import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import Avatar from "./ui/Avatar";
import Button from "./ui/Button";

export default function TaskDetailsModal({
  selectedTask,
  loading,
  comments,
  activity,
  commentDraft,
  setCommentDraft,
  savingComment,
  onAddComment,
  currentUserId,
  canEditTask,
  savingTaskEdit,
  onSaveTask,
  canDeleteTask,
  deletingTask,
  onDeleteTask,
  deletingCommentId,
  onDeleteComment,
  onClose,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => ({
    title: selectedTask.title || "",
    description: selectedTask.description || "",
    priority: selectedTask.priority || "MEDIUM",
    dueDate: selectedTask.dueDate
      ? String(selectedTask.dueDate).slice(0, 10)
      : "",
  }));

  const updateDraft = (event) =>
    setDraft((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }));

  const saveDraft = async (event) => {
    event.preventDefault();
    const saved = await onSaveTask({
      ...draft,
      dueDate: draft.dueDate || null,
    });
    if (saved) setEditing(false);
  };
  const startEditing = () => {
    setDraft({
      title: selectedTask.title || "",
      description: selectedTask.description || "",
      priority: selectedTask.priority || "MEDIUM",
      dueDate: selectedTask.dueDate
        ? String(selectedTask.dueDate).slice(0, 10)
        : "",
    });
    setEditing(true);
  };

  return (
    <div
      className="modal-backdrop dark:[background:rgba(5,_7,_10,_0.74)]"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="[width:min(100%,_860px)] [max-height:min(88vh,_760px)] [overflow:auto] [padding:26px] [border:1px_solid_var(--line)] [border-radius:11px] bg-paper [box-shadow:0_24px_80px_rgba(31,_37,_52,_0.2)] max-[650px]:[padding:19px] dark:text-ink dark:border-line dark:bg-paper">
        <div className="flex items-start justify-between gap-3 max-[650px]:flex-wrap [&_h2]:[margin:0] [&_h2]:[font:600_20px_'Space_Grotesk']">
          <div>
            <p className="[font-size:10px] uppercase [letter-spacing:0.12em] text-coral font-bold [margin:0_0_9px]">
              TASK DETAILS
            </p>
            <h2>{loading ? "Loading task..." : selectedTask.title}</h2>
          </div>
          <div className="flex items-center gap-2 max-[650px]:ml-auto">
            {canEditTask && (
              <button
                type="button"
                className="action-button border border-line"
                disabled={savingTaskEdit}
                onClick={() => (editing ? setEditing(false) : startEditing())}
              >
                <Pencil size={14} /> {editing ? "Cancel edit" : "Edit task"}
              </button>
            )}
            {canDeleteTask && (
              <button
                type="button"
                className="action-button border border-line text-rose-700"
                disabled={deletingTask}
                onClick={onDeleteTask}
              >
                {deletingTask ? "Deleting..." : "Delete task"}
              </button>
            )}
            <button
              type="button"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-md border-0 text-muted [background:transparent] [font-size:24px] [line-height:1] hover:bg-canvas"
              onClick={onClose}
              aria-label="Close task details"
            >
              ×
            </button>
          </div>
        </div>
        {loading ? (
          <p className="text-muted [font-size:10px]">
            Loading comments and activity...
          </p>
        ) : (
          <>
            {editing && (
              <form
                className="my-5 grid gap-3 rounded-lg border border-line bg-canvas p-4"
                onSubmit={saveDraft}
              >
                <label className="grid gap-1 text-xs font-medium text-muted">
                  Task title
                  <input
                    name="title"
                    minLength="2"
                    maxLength="180"
                    required
                    value={draft.title}
                    onChange={updateDraft}
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium text-muted">
                  Description
                  <textarea
                    name="description"
                    maxLength="5000"
                    rows="3"
                    value={draft.description}
                    onChange={updateDraft}
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium text-muted">
                  Priority
                  <select
                    name="priority"
                    value={draft.priority}
                    onChange={updateDraft}
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Critical</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-medium text-muted">
                  Due date
                  <input
                    name="dueDate"
                    type="date"
                    value={draft.dueDate}
                    onChange={updateDraft}
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={savingTaskEdit}
                    onClick={() => setEditing(false)}
                  >
                    Cancel
                  </Button>
                  <Button disabled={savingTaskEdit}>
                    {savingTaskEdit ? "Saving..." : "Save task"}
                  </Button>
                </div>
              </form>
            )}
            <p className="[margin:20px_0] [color:#77747a] text-xs [line-height:1.6] dark:text-muted">
              {selectedTask.description || "No description added."}
            </p>
            <div className="grid [grid-template-columns:repeat(3,_1fr)] [gap:1px] [overflow:hidden] [border:1px_solid_var(--line)] [border-radius:7px] [background:var(--line)] [&_div]:[min-height:58px] [&_div]:[padding:11px] [&_div]:bg-paper [&_span]:[display:block] [&_strong]:[display:block] [&_span]:text-muted [&_span]:[font-size:9px] [&_strong]:[margin-top:5px] [&_strong]:[font-size:11px] [&_strong]:[text-transform:capitalize] max-[650px]:[grid-template-columns:repeat(2,_1fr)]">
              <div>
                <span>Assignee</span>
                <strong>{selectedTask.assignee?.name || "Unassigned"}</strong>
              </div>
              <div>
                <span>Priority</span>
                <strong>{selectedTask.priority}</strong>
              </div>
              <div>
                <span>Due date</span>
                <strong>
                  {selectedTask.dueDate
                    ? new Date(selectedTask.dueDate).toLocaleDateString()
                    : "No due date"}
                </strong>
              </div>
              <div>
                <span>Status</span>
                <strong>{selectedTask.status.replace("_", " ")}</strong>
              </div>
              <div>
                <span>Created by</span>
                <strong>{selectedTask.createdBy?.name || "Unknown"}</strong>
              </div>
              <div>
                <span>Updated</span>
                <strong>
                  {new Date(selectedTask.updatedAt).toLocaleDateString()}
                </strong>
              </div>
            </div>
            <div className="grid [grid-template-columns:1.1fr_0.9fr] [gap:28px] [margin-top:26px] [&_h3]:flex [&_h3]:items-center [&_h3]:[gap:7px] [&_h3]:[margin:0_0_14px] [&_h3]:[font:600_13px_'Space_Grotesk'] [&_h3_span]:grid [&_h3_span]:place-items-center [&_h3_span]:[min-width:18px] [&_h3_span]:[height:18px] [&_h3_span]:[border-radius:50%] [&_h3_span]:[color:#e8796b] [&_h3_span]:[background:#fff0ed] [&_h3_span]:[font:600_9px_'DM_Sans'] max-[650px]:[grid-template-columns:1fr] max-[650px]:[gap:24px]">
              <div>
                <h3>
                  Comments <span>{comments.length}</span>
                </h3>
                <div className="[max-height:210px] [overflow:auto]">
                  {comments.length ? (
                    comments.map((comment) => (
                      <div
                        className="flex items-start gap-2 [padding:10px_0] [border-top:1px_solid_#f0f0ec] [&_p]:[margin:0] [&_p]:[color:#77747a] [&_p]:[font-size:10px] [&_p]:[line-height:1.45] [&_strong]:[display:block] [&_strong]:text-ink [&_strong]:[font-size:10px] [&_small]:[display:block] [&_small]:[margin-top:4px] [&_small]:[color:#aaa8a6] [&_small]:[font-size:9px]"
                        key={comment._id}
                      >
                        <Avatar
                          as="div"
                          name={comment.user?.name?.slice(0, 2) || "?"}
                        />
                        <p>
                          <strong>{comment.user?.name || "Member"}</strong>
                          {comment.content}
                          <small>
                            {new Date(comment.createdAt).toLocaleString()}
                          </small>
                        </p>
                        {String(comment.user?._id || comment.user) ===
                          currentUserId && (
                          <button
                            type="button"
                            className="ml-auto rounded p-1 text-muted hover:text-rose-700"
                            aria-label="Delete your comment"
                            disabled={deletingCommentId === comment._id}
                            onClick={() => onDeleteComment(comment)}
                          >
                            {deletingCommentId === comment._id ? (
                              "…"
                            ) : (
                              <Trash2 size={13} />
                            )}
                          </button>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="text-muted [font-size:10px]">
                      No comments yet.
                    </p>
                  )}
                </div>
                <form
                  className="flex [gap:7px] [margin-top:13px] [&_input]:min-w-0 [&_input]:flex-1 [&_input]:[padding:9px_10px] [&_input]:[border:1px_solid_var(--line)] [&_input]:[border-radius:6px] [&_input]:[outline:0] [&_input]:[font-size:10px]"
                  onSubmit={onAddComment}
                >
                  <input
                    aria-label="Add a comment"
                    value={commentDraft}
                    onChange={(event) => setCommentDraft(event.target.value)}
                    placeholder="Add a comment..."
                  />
                  <Button disabled={savingComment}>
                    {savingComment ? "..." : "Comment"}
                  </Button>
                </form>
              </div>
              <div>
                <h3>
                  Activity History <span>{activity.length}</span>
                </h3>
                <div className="[max-height:210px] [overflow:auto]">
                  {activity.length ? (
                    activity.map((item) => (
                      <div
                        className="[&_p]:[margin:0] [&_p]:[color:#77747a] [&_p]:[font-size:10px] [&_p]:[line-height:1.45] [&_small]:[display:block] [&_small]:[margin-top:4px] [&_small]:[color:#aaa8a6] [&_small]:[font-size:9px] relative flex [gap:9px] [padding:0_0_14px] [&_>_span]:[width:7px] [&_>_span]:[height:7px] [&_>_span]:[margin-top:4px] [&_>_span]:[border-radius:50%] [&_>_span]:[background:var(--coral)] [&_>_span]:[box-shadow:0_0_0_3px_#fff0ed] [&_strong]:text-ink"
                        key={item._id}
                      >
                        <span></span>
                        <p>
                          <strong>{item.user?.name || "Member"}</strong>{" "}
                          {item.action}
                          <small>
                            {new Date(item.createdAt).toLocaleString()}
                          </small>
                        </p>
                      </div>
                    ))
                  ) : (
                    <p className="text-muted [font-size:10px]">
                      No activity yet.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
