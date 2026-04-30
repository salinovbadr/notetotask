import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import api from "../lib/api";
import { LogOut, Search } from "lucide-react";

const navItems = [
  { to: "/capture", label: "CAPTURE", index: "01" },
  { to: "/inbox", label: "INBOX", index: "02" },
  { to: "/tasks", label: "ACTIVE", index: "03" },
  { to: "/settings", label: "SETTINGS", index: "04" },
];

export default function Layout() {
  const { user, logout, loading } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState({ inbox: 0, active: 0, completed: 0, notes: 0 });

  useEffect(() => {
    if (!user) return;
    api.get("/stats").then(({ data }) => setStats(data)).catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!loading && !user) navigate("/login", { replace: true });
  }, [user, loading, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cream">
        <div className="tk-overline tk-cursor">LOADING</div>
      </div>
    );
  }
  if (!user) return null;

  return (
    <div className="min-h-screen flex bg-cream">
      {/* Sidebar */}
      <aside className="hidden md:flex flex-col w-72 border-r border-line bg-cream sticky top-0 h-screen">
        <div className="px-8 py-8 border-b border-line">
          <div className="tk-overline">TANGKAP · v0.1</div>
          <div className="font-serif text-3xl tracking-tight mt-1">tangkap<span className="text-terracotta">.</span></div>
        </div>

        <nav className="flex-1 px-4 py-6">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              data-testid={`nav-${item.label.toLowerCase()}`}
              className={({ isActive }) =>
                `group flex items-center justify-between px-4 py-3 my-1 font-mono text-xs uppercase tracking-[0.18em] transition-colors duration-150 ${
                  isActive
                    ? "bg-paper text-ink border-l-2 border-terracotta"
                    : "text-ink-3 hover:text-ink border-l-2 border-transparent"
                }`
              }
            >
              <span className="flex items-center gap-3">
                <span className="text-ink-4">{item.index}</span>
                <span>{item.label}</span>
              </span>
              {item.label === "INBOX" && stats.inbox > 0 && (
                <span className="px-2 py-0.5 text-[10px] bg-terracotta text-paper rounded-sm" data-testid="inbox-count">
                  {stats.inbox}
                </span>
              )}
              {item.label === "ACTIVE" && stats.active > 0 && (
                <span className="px-2 py-0.5 text-[10px] border border-line text-ink-2 rounded-sm">
                  {stats.active}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="px-8 py-6 border-t border-line">
          <div className="flex items-center gap-3">
            {user.picture ? (
              <img src={user.picture} alt={user.name} className="w-9 h-9 rounded-full border border-line" />
            ) : (
              <div className="w-9 h-9 rounded-full bg-paper border border-line flex items-center justify-center font-serif">
                {user.name?.charAt(0) || "?"}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="font-medium text-sm truncate" data-testid="user-name">{user.name}</div>
              <div className="text-[11px] text-ink-3 font-mono truncate">{user.email}</div>
            </div>
            <button
              onClick={logout}
              data-testid="logout-btn"
              className="text-ink-3 hover:text-terracotta transition-colors"
              title="Logout"
            >
              <LogOut size={16} strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile top nav */}
      <header className="md:hidden fixed top-0 inset-x-0 z-30 bg-cream border-b border-line">
        <div className="flex items-center justify-between px-5 h-14">
          <div className="font-serif text-xl">tangkap<span className="text-terracotta">.</span></div>
          <button onClick={logout} className="tk-overline">SIGN OUT</button>
        </div>
        <div className="flex border-t border-line">
          {navItems.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({isActive}) => `flex-1 text-center py-2 font-mono text-[10px] uppercase tracking-wider ${isActive ? 'text-terracotta border-t-2 border-terracotta' : 'text-ink-3'}`}
            >{item.label}</NavLink>
          ))}
        </div>
      </header>

      <main className="flex-1 min-w-0 pt-28 md:pt-0">
        <Outlet />
      </main>
    </div>
  );
}
