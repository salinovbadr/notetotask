import React, { useEffect, useState } from "react";
import api from "../lib/api";
import ItemCard from "../components/ItemCard";
import { Link } from "react-router-dom";
import { Inbox as InboxIcon } from "lucide-react";

export default function Inbox() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/items", { params: { status: "inbox", sort: "created_desc" } });
      setItems(data);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const handleChange = (updated) => {
    if (updated.status !== "inbox") {
      setItems(prev => prev.filter(i => i.id !== updated.id));
    } else {
      setItems(prev => prev.map(i => i.id === updated.id ? updated : i));
    }
  };
  const handleDelete = (id) => setItems(prev => prev.filter(i => i.id !== id));

  return (
    <div className="max-w-4xl mx-auto px-6 sm:px-12 py-12 sm:py-16">
      <header className="flex items-end justify-between border-b border-line pb-6 mb-10">
        <div>
          <div className="tk-overline">02 · INBOX</div>
          <h1 className="font-serif text-4xl sm:text-5xl tracking-tight mt-2">Triage</h1>
          <p className="mt-3 text-ink-2 max-w-md">
            Items extracted by Claude. Accept the ones you'll actually do, edit
            anything that's off, discard the rest.
          </p>
        </div>
        <div className="hidden sm:block tk-overline text-right">
          <div data-testid="inbox-counter">{items.length} ITEM{items.length !== 1 ? "S" : ""}</div>
        </div>
      </header>

      {loading ? (
        <div className="tk-overline tk-cursor">LOADING</div>
      ) : items.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="space-y-4">
          {items.map(it => (
            <ItemCard key={it.id} item={it} mode="inbox" onChange={handleChange} onDelete={handleDelete} />
          ))}
        </div>
      )}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="bg-paper border border-line p-12 sm:p-16 text-center">
      <InboxIcon size={36} strokeWidth={1.2} className="mx-auto text-ink-3 mb-6"/>
      <h3 className="font-serif text-2xl tracking-tight">Inbox zero, again.</h3>
      <p className="mt-3 text-ink-2 max-w-md mx-auto">
        No items waiting for triage. Capture something new and Claude will sort
        it into structured items here.
      </p>
      <Link to="/capture" data-testid="empty-go-capture" className="inline-block mt-8 px-6 py-3 bg-ink text-paper font-mono text-xs uppercase tracking-[0.18em] hover:bg-terracotta transition-colors">
        + New capture
      </Link>
    </div>
  );
}
