import React, { useEffect, useRef, useState } from "react";
import api from "../lib/api";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Sparkles, ArrowRight } from "lucide-react";

const SAMPLE = `e.g. "Meeting with Pak Budi tadi pagi — minta laporan Q1 selesai Jumat depan, Sarah follow-up ke vendor printing, ide baru: kasih bonus referral 10% untuk client lama. High prio: revisi deck investor sebelum Senin."`;

export default function Capture() {
  const [text, setText] = useState("");
  const [savedNoteId, setSavedNoteId] = useState(null);
  const [status, setStatus] = useState("idle"); // idle|saving|extracting|done|error
  const [items, setItems] = useState([]);
  const [error, setError] = useState(null);
  const taRef = useRef(null);
  const debounceRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    taRef.current?.focus();
  }, []);

  const save = async (force = false) => {
    if (!text.trim()) return;
    if (status === "saving" || status === "extracting") return;
    setStatus("saving");
    setError(null);
    try {
      const { data } = await api.post("/notes", { content_text: text });
      setSavedNoteId(data.id);
      setStatus("extracting");
      pollExtraction(data.id);
    } catch (e) {
      setStatus("error");
      setError("Could not save. Try again.");
      toast.error("Failed to save note");
    }
  };

  const pollExtraction = async (noteId) => {
    let tries = 0;
    const max = 30;
    const tick = async () => {
      tries++;
      try {
        const { data } = await api.get(`/notes/${noteId}`);
        if (data.note.extraction_status === "completed") {
          setItems(data.items || []);
          setStatus("done");
          toast.success(`Extracted ${data.items?.length || 0} item(s)`);
          return;
        }
        if (data.note.extraction_status === "failed") {
          setStatus("error");
          setError(data.note.error || "Extraction failed");
          return;
        }
      } catch {}
      if (tries < max) setTimeout(tick, 1000);
      else { setStatus("error"); setError("Extraction timed out"); }
    };
    setTimeout(tick, 1500);
  };

  // Auto-save after 2s pause (only first time)
  useEffect(() => {
    if (savedNoteId) return;
    if (!text.trim()) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => save(), 2000);
    return () => debounceRef.current && clearTimeout(debounceRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const handleKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      save(true);
    }
  };

  const newCapture = () => {
    setText("");
    setSavedNoteId(null);
    setStatus("idle");
    setItems([]);
    setError(null);
    setTimeout(() => taRef.current?.focus(), 50);
  };

  return (
    <div className="max-w-3xl mx-auto px-6 sm:px-12 py-12 sm:py-20">
      {/* Header */}
      <div className="flex items-center justify-between mb-10">
        <div>
          <div className="tk-overline">01 · CAPTURE</div>
          <h1 className="font-serif text-4xl sm:text-5xl tracking-tight mt-2">
            What's on your mind?
          </h1>
        </div>
        <div className="hidden sm:block tk-overline text-right">
          <div>{new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</div>
          <div className="mt-1 text-ink-4">CMD/CTRL + ENTER · SAVE</div>
        </div>
      </div>

      {/* Notebook */}
      <div className="bg-paper border border-line p-8 sm:p-12 min-h-[420px] flex flex-col" data-testid="capture-notebook">
        <textarea
          ref={taRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={!!savedNoteId}
          placeholder={SAMPLE}
          className="tk-textarea flex-1 min-h-[320px]"
          data-testid="capture-textarea"
        />

        {/* Status row */}
        <div className="flex items-center justify-between mt-6 pt-6 border-t border-line">
          <div className="tk-overline" data-testid="capture-status">
            {status === "idle" && <span>READY · TYPE OR PASTE</span>}
            {status === "saving" && <span className="tk-cursor">SAVING</span>}
            {status === "extracting" && <span className="tk-cursor text-terracotta">CLAUDE IS READING YOUR NOTE</span>}
            {status === "done" && <span className="text-terracotta">EXTRACTED · {items.length} ITEM{items.length !== 1 ? "S" : ""}</span>}
            {status === "error" && <span className="text-destructive">ERROR · {error}</span>}
          </div>

          {status === "idle" && (
            <button
              onClick={() => save(true)}
              disabled={!text.trim()}
              className="inline-flex items-center gap-2 bg-ink text-paper px-5 py-2.5 font-mono text-xs uppercase tracking-[0.18em] hover:bg-terracotta transition-colors disabled:opacity-30 disabled:hover:bg-ink"
              data-testid="capture-save-btn"
            >
              <Sparkles size={14} strokeWidth={1.5} />
              <span>Triage</span>
            </button>
          )}

          {status === "error" && (
            <button onClick={() => savedNoteId && api.post(`/extract/${savedNoteId}`).then(() => { setStatus("extracting"); pollExtraction(savedNoteId); })}
              className="font-mono text-xs uppercase tracking-wider text-terracotta hover:underline"
              data-testid="capture-retry-btn">
              RETRY
            </button>
          )}
        </div>
      </div>

      {/* Extraction preview */}
      {status === "done" && (
        <div className="mt-12 animate-fade-in">
          <div className="flex items-center justify-between mb-6">
            <div className="tk-overline">02 · YOUR INBOX</div>
            <button
              onClick={newCapture}
              className="font-mono text-xs uppercase tracking-[0.18em] text-ink-2 hover:text-terracotta"
              data-testid="capture-new-btn"
            >+ New capture</button>
          </div>

          <div className="space-y-3">
            {items.length === 0 ? (
              <div className="bg-paper border border-line p-8 text-ink-3 italic">
                No items extracted from this note. Maybe it was just a thought.
              </div>
            ) : (
              items.map((it, i) => (
                <div key={it.id} className="bg-paper border border-line p-6 hover:bg-white transition-colors" data-testid={`capture-item-${i}`}>
                  <div className="flex items-center gap-2 mb-3">
                    <Badge>{it.type}</Badge>
                    <Badge variant={it.priority === "high" ? "urgent" : "default"}>{it.priority}</Badge>
                    {it.suggested_due_date && (
                      <span className="font-mono text-[11px] uppercase tracking-wider text-ink-3">
                        DUE · {it.suggested_due_date}
                      </span>
                    )}
                  </div>
                  <h3 className="font-serif text-xl text-ink leading-snug">{it.title}</h3>
                  {it.description && <p className="mt-2 text-ink-2 leading-relaxed">{it.description}</p>}
                  <div className="mt-4 pt-4 border-t border-line flex flex-wrap items-center gap-2">
                    {(it.tags || []).map(t => (
                      <span key={t} className="font-mono text-[10px] uppercase tracking-wider text-ink-3">#{t}</span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-8 flex justify-end">
            <Link to="/inbox" className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.18em] text-ink hover:text-terracotta transition-colors" data-testid="capture-go-inbox">
              <span>Go to inbox</span><ArrowRight size={14} strokeWidth={1.5} />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function Badge({ children, variant = "default" }) {
  const cls =
    variant === "urgent"
      ? "bg-ink text-paper border-ink"
      : variant === "highlight"
      ? "bg-terracotta-soft text-terracotta border-terracotta/40"
      : "border-line text-ink-2 bg-transparent";
  return (
    <span className={`px-2 py-0.5 border font-mono text-[10px] uppercase tracking-[0.16em] ${cls}`}>{children}</span>
  );
}
