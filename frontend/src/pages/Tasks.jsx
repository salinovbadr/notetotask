import React, { useEffect, useMemo, useState } from "react";
import api from "../lib/api";
import ItemCard from "../components/ItemCard";
import { Search, Filter as FilterIcon } from "lucide-react";

const TYPES = ["all", "task", "feedback", "idea", "info"];
const PRIORITIES = ["all", "high", "medium", "low"];
const SORTS = [
  { id: "created_desc", label: "NEWEST" },
  { id: "due_asc", label: "DUE DATE" },
  { id: "priority", label: "PRIORITY" },
];
const STATUSES = [
  { id: "accepted", label: "ACTIVE" },
  { id: "completed", label: "DONE" },
];

export default function Tasks() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState("accepted");
  const [type, setType] = useState("all");
  const [priority, setPriority] = useState("all");
  const [sort, setSort] = useState("created_desc");
  const [query, setQuery] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const params = { status: statusTab, sort };
      if (type !== "all") params.type = type;
      if (priority !== "all") params.priority = priority;
      const { data } = await api.get("/items", { params });
      setItems(data);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [statusTab, type, priority, sort]);

  const filtered = useMemo(() => {
    if (!query.trim()) return items;
    const q = query.toLowerCase();
    return items.filter(i =>
      (i.title || "").toLowerCase().includes(q) ||
      (i.description || "").toLowerCase().includes(q) ||
      (i.tags || []).some(t => t.toLowerCase().includes(q))
    );
  }, [items, query]);

  const handleChange = (updated) => {
    if (updated.status !== statusTab) {
      setItems(prev => prev.filter(i => i.id !== updated.id));
    } else {
      setItems(prev => prev.map(i => i.id === updated.id ? updated : i));
    }
  };
  const handleDelete = (id) => setItems(prev => prev.filter(i => i.id !== id));

  return (
    <div className="max-w-5xl mx-auto px-6 sm:px-12 py-12 sm:py-16">
      <header className="border-b border-line pb-6 mb-8">
        <div className="flex items-end justify-between flex-wrap gap-4">
          <div>
            <div className="tk-overline">03 · ACTIVE</div>
            <h1 className="font-serif text-4xl sm:text-5xl tracking-tight mt-2">Tasks</h1>
          </div>
          <div className="flex items-center gap-1">
            {STATUSES.map(s => (
              <button
                key={s.id}
                onClick={() => setStatusTab(s.id)}
                data-testid={`tab-${s.id}`}
                className={`px-4 py-2 font-mono text-xs uppercase tracking-[0.18em] border ${statusTab === s.id ? "bg-ink text-paper border-ink" : "border-line text-ink-2 hover:border-ink"}`}
              >{s.label}</button>
            ))}
          </div>
        </div>
      </header>

      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center gap-3 mb-8 pb-4 border-b border-line">
        <div className="flex items-center gap-2 flex-1 min-w-[220px]">
          <Search size={14} strokeWidth={1.5} className="text-ink-3" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search title, description, tags…"
            className="flex-1 bg-transparent border-b border-line py-1.5 text-sm focus:outline-none focus:border-ink"
            data-testid="tasks-search"
          />
        </div>
        <Filter label="TYPE" value={type} onChange={setType} options={TYPES} testid="filter-type"/>
        <Filter label="PRIORITY" value={priority} onChange={setPriority} options={PRIORITIES} testid="filter-priority"/>
        <Filter label="SORT" value={sort} onChange={setSort} options={SORTS.map(s => s.id)} labels={SORTS} testid="filter-sort"/>
      </div>

      {loading ? (
        <div className="tk-overline tk-cursor">LOADING</div>
      ) : filtered.length === 0 ? (
        <div className="bg-paper border border-line p-12 text-center">
          <h3 className="font-serif text-2xl tracking-tight">Nothing here.</h3>
          <p className="mt-2 text-ink-2">{query ? "No matches for your search." : `No ${statusTab === "accepted" ? "active" : "completed"} tasks yet.`}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map(it => (
            <ItemCard key={it.id} item={it} mode="tasks" onChange={handleChange} onDelete={handleDelete}/>
          ))}
        </div>
      )}
    </div>
  );
}

function Filter({ label, value, onChange, options, labels, testid }) {
  return (
    <label className="flex items-center gap-2">
      <span className="tk-overline">{label}</span>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        data-testid={testid}
        className="bg-cream border border-line px-2 py-1.5 font-mono text-xs uppercase focus:outline-none focus:border-ink"
      >
        {options.map(o => {
          const lbl = labels?.find(l => l.id === o)?.label || o;
          return <option key={o} value={o}>{lbl}</option>;
        })}
      </select>
    </label>
  );
}
