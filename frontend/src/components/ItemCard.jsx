import React, { useState } from "react";
import api from "../lib/api";
import { toast } from "sonner";
import { Check, Pencil, Trash2, ChevronDown, ChevronUp, Save, X, Link as LinkIcon } from "lucide-react";

export const Badge = ({ children, variant = "default" }) => {
  const cls =
    variant === "urgent"
      ? "bg-ink text-paper border-ink"
      : variant === "highlight"
      ? "bg-terracotta-soft text-terracotta border-terracotta/40"
      : "border-line text-ink-2 bg-transparent";
  return (
    <span className={`px-2 py-0.5 border font-mono text-[10px] uppercase tracking-[0.16em] ${cls}`}>{children}</span>
  );
};

export default function ItemCard({ item, onChange, onDelete, mode = "inbox" }) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ ...item });
  const [rawNote, setRawNote] = useState(null);
  const [busy, setBusy] = useState(false);

  const update = async (patch) => {
    setBusy(true);
    try {
      const { data } = await api.patch(`/items/${item.id}`, patch);
      onChange?.(data);
      return data;
    } catch (e) {
      toast.error("Update failed");
    } finally { setBusy(false); }
  };

  const accept = async () => { await update({ status: "accepted" }); toast.success("Moved to active"); };
  const discard = async () => { await update({ status: "discarded" }); onDelete?.(item.id); };
  const markDone = async () => { await update({ status: "completed" }); };
  const reopen = async () => { await update({ status: "accepted" }); };
  const remove = async () => {
    setBusy(true);
    try { await api.delete(`/items/${item.id}`); onDelete?.(item.id); toast.success("Deleted"); }
    catch { toast.error("Delete failed"); }
    finally { setBusy(false); }
  };

  const saveEdit = async () => {
    const patch = {
      title: draft.title,
      description: draft.description,
      type: draft.type,
      priority: draft.priority,
      suggested_due_date: draft.suggested_due_date,
      tags: typeof draft.tags === "string"
        ? draft.tags.split(",").map(s => s.trim()).filter(Boolean)
        : draft.tags,
    };
    const data = await update(patch);
    if (data) { setEditing(false); toast.success("Saved"); }
  };

  const loadSource = async () => {
    if (rawNote) return;
    try {
      const { data } = await api.get(`/notes/${item.raw_note_id}`);
      setRawNote(data.note);
    } catch { toast.error("Could not load source"); }
  };

  const isDone = item.status === "completed";

  return (
    <article
      className={`bg-paper border border-line transition-colors ${isDone ? "opacity-60" : "hover:bg-white"}`}
      data-testid={`item-card-${item.id}`}
    >
      <div className="p-6">
        {/* Top row: badges + actions */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center flex-wrap gap-2">
            <Badge>{item.type}</Badge>
            <Badge variant={item.priority === "high" ? "urgent" : "default"}>{item.priority}</Badge>
            {item.suggested_due_date && (
              <span className="font-mono text-[11px] uppercase tracking-wider text-ink-3">
                DUE · {item.suggested_due_date}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {mode === "inbox" && !editing && (
              <>
                <IconBtn label="Accept" onClick={accept} testid={`accept-${item.id}`}><Check size={15} strokeWidth={1.6}/></IconBtn>
                <IconBtn label="Edit" onClick={() => setEditing(true)} testid={`edit-${item.id}`}><Pencil size={14} strokeWidth={1.6}/></IconBtn>
                <IconBtn label="Discard" onClick={discard} testid={`discard-${item.id}`}><Trash2 size={14} strokeWidth={1.6}/></IconBtn>
              </>
            )}
            {mode === "tasks" && !editing && (
              <>
                {!isDone ? (
                  <IconBtn label="Mark done" onClick={markDone} testid={`done-${item.id}`}><Check size={15} strokeWidth={1.6}/></IconBtn>
                ) : (
                  <IconBtn label="Reopen" onClick={reopen} testid={`reopen-${item.id}`}><Check size={15} strokeWidth={1.6}/></IconBtn>
                )}
                <IconBtn label="Edit" onClick={() => setEditing(true)} testid={`edit-${item.id}`}><Pencil size={14} strokeWidth={1.6}/></IconBtn>
                <IconBtn label="Delete" onClick={remove} testid={`delete-${item.id}`}><Trash2 size={14} strokeWidth={1.6}/></IconBtn>
              </>
            )}
            {editing && (
              <>
                <IconBtn label="Save" onClick={saveEdit} testid={`save-${item.id}`}><Save size={14} strokeWidth={1.6}/></IconBtn>
                <IconBtn label="Cancel" onClick={() => { setEditing(false); setDraft({ ...item }); }} testid={`cancel-${item.id}`}><X size={14} strokeWidth={1.6}/></IconBtn>
              </>
            )}
          </div>
        </div>

        {/* Body */}
        {!editing ? (
          <>
            <h3 className={`mt-3 font-serif text-xl text-ink leading-snug ${isDone ? "line-through" : ""}`}>{item.title}</h3>
            {item.description && (
              <p className="mt-2 text-ink-2 leading-relaxed">{item.description}</p>
            )}
          </>
        ) : (
          <div className="mt-4 space-y-3">
            <input
              value={draft.title || ""}
              onChange={e => setDraft({ ...draft, title: e.target.value })}
              className="w-full bg-cream border border-line px-3 py-2 font-serif text-lg focus:outline-none focus:border-ink"
              data-testid={`edit-title-${item.id}`}
            />
            <textarea
              value={draft.description || ""}
              onChange={e => setDraft({ ...draft, description: e.target.value })}
              rows={3}
              className="w-full bg-cream border border-line px-3 py-2 text-sm focus:outline-none focus:border-ink"
              placeholder="Description"
              data-testid={`edit-desc-${item.id}`}
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Select label="TYPE" value={draft.type} onChange={v => setDraft({ ...draft, type: v })} options={["task","feedback","idea","info"]} testid={`edit-type-${item.id}`}/>
              <Select label="PRIORITY" value={draft.priority} onChange={v => setDraft({ ...draft, priority: v })} options={["high","medium","low"]} testid={`edit-priority-${item.id}`}/>
              <FieldInput label="DUE" type="date" value={draft.suggested_due_date || ""} onChange={v => setDraft({ ...draft, suggested_due_date: v })} testid={`edit-due-${item.id}`}/>
              <FieldInput label="TAGS" value={Array.isArray(draft.tags) ? draft.tags.join(", ") : draft.tags || ""} onChange={v => setDraft({ ...draft, tags: v })} testid={`edit-tags-${item.id}`}/>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="mt-5 pt-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center flex-wrap gap-3">
            {(item.tags || []).slice(0,5).map(t => (
              <span key={t} className="font-mono text-[10px] uppercase tracking-wider text-ink-3">#{t}</span>
            ))}
            {item.source_context && (
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-4 italic">
                · {item.source_context}
              </span>
            )}
          </div>
          <button
            onClick={() => { setExpanded(e => !e); if (!expanded) loadSource(); }}
            className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-3 hover:text-terracotta transition-colors"
            data-testid={`expand-${item.id}`}
          >
            <LinkIcon size={11} strokeWidth={1.5}/>
            <span>{expanded ? "HIDE SOURCE" : "VIEW SOURCE"}</span>
            {expanded ? <ChevronUp size={12} strokeWidth={1.5}/> : <ChevronDown size={12} strokeWidth={1.5}/>}
          </button>
        </div>

        {expanded && (
          <div className="mt-4 bg-cream border border-line p-4 animate-fade-in">
            <div className="tk-overline mb-2">RAW NOTE</div>
            <p className="font-serif text-base leading-relaxed text-ink-2 whitespace-pre-wrap">
              {rawNote ? renderHighlighted(rawNote.content_text, item.raw_excerpt) : "Loading…"}
            </p>
          </div>
        )}
      </div>
    </article>
  );
}

function renderHighlighted(text, excerpt) {
  if (!excerpt || !text) return text;
  const idx = text.toLowerCase().indexOf(excerpt.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span className="tk-highlight">{text.slice(idx, idx + excerpt.length)}</span>
      {text.slice(idx + excerpt.length)}
    </>
  );
}

const IconBtn = ({ children, onClick, label, testid }) => (
  <button
    onClick={onClick}
    title={label}
    aria-label={label}
    data-testid={testid}
    className="w-8 h-8 inline-flex items-center justify-center border border-line bg-transparent text-ink-2 hover:text-terracotta hover:border-ink transition-colors"
  >{children}</button>
);

const FieldInput = ({ label, value, onChange, type = "text", testid }) => (
  <label className="block">
    <span className="tk-overline block mb-1">{label}</span>
    <input
      type={type}
      value={value}
      onChange={e => onChange(e.target.value)}
      data-testid={testid}
      className="w-full bg-cream border border-line px-2 py-1.5 text-sm font-mono focus:outline-none focus:border-ink"
    />
  </label>
);

const Select = ({ label, value, onChange, options, testid }) => (
  <label className="block">
    <span className="tk-overline block mb-1">{label}</span>
    <select
      value={value || ""}
      onChange={e => onChange(e.target.value)}
      data-testid={testid}
      className="w-full bg-cream border border-line px-2 py-1.5 text-sm font-mono uppercase focus:outline-none focus:border-ink"
    >
      {options.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  </label>
);
