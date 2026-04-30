import React, { useEffect, useState } from "react";
import api from "../lib/api";
import { useAuth } from "../contexts/AuthContext";

export default function Settings() {
  const { user, logout } = useAuth();
  const [stats, setStats] = useState({ inbox: 0, active: 0, completed: 0, notes: 0 });

  useEffect(() => {
    api.get("/stats").then(({ data }) => setStats(data)).catch(() => {});
  }, []);

  return (
    <div className="max-w-3xl mx-auto px-6 sm:px-12 py-12 sm:py-16">
      <header className="border-b border-line pb-6 mb-10">
        <div className="tk-overline">04 · SETTINGS</div>
        <h1 className="font-serif text-4xl sm:text-5xl tracking-tight mt-2">Profile</h1>
      </header>

      <section className="bg-paper border border-line p-8 flex items-center gap-6">
        {user?.picture ? (
          <img src={user.picture} alt={user.name} className="w-16 h-16 rounded-full border border-line" />
        ) : (
          <div className="w-16 h-16 rounded-full bg-cream border border-line flex items-center justify-center font-serif text-2xl">
            {user?.name?.charAt(0)}
          </div>
        )}
        <div className="flex-1">
          <div className="font-serif text-2xl">{user?.name}</div>
          <div className="font-mono text-xs uppercase tracking-wider text-ink-3 mt-1">{user?.email}</div>
        </div>
        <button
          onClick={logout}
          data-testid="settings-logout"
          className="px-5 py-2.5 border border-ink font-mono text-xs uppercase tracking-[0.18em] hover:bg-ink hover:text-paper transition-colors"
        >Sign out</button>
      </section>

      <section className="mt-10">
        <div className="tk-overline mb-4">YOUR ACTIVITY</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-line">
          <Stat label="NOTES CAPTURED" value={stats.notes}/>
          <Stat label="IN INBOX" value={stats.inbox}/>
          <Stat label="ACTIVE" value={stats.active}/>
          <Stat label="COMPLETED" value={stats.completed}/>
        </div>
      </section>

      <section className="mt-12">
        <div className="tk-overline mb-4">ABOUT</div>
        <div className="bg-paper border border-line p-6 text-ink-2 leading-relaxed">
          <p>
            Tangkap is a quiet capture tool. It saves your raw thoughts and uses
            Claude (Anthropic, claude-sonnet-4-5) to extract structured items —
            tasks, feedback, ideas, info — that you can then triage and act on.
          </p>
          <p className="mt-3 font-mono text-xs uppercase tracking-wider text-ink-3">
            VERSION · 0.1 · MVP
          </p>
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="bg-paper p-6">
      <div className="tk-overline">{label}</div>
      <div className="mt-2 font-serif text-4xl tracking-tight">{value}</div>
    </div>
  );
}
