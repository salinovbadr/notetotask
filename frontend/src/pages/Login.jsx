import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

// REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
export default function Login() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cream">
        <div className="tk-overline tk-cursor">LOADING</div>
      </div>
    );
  }
  if (user) return <Navigate to="/capture" replace />;

  const handleGoogle = () => {
    const redirectUrl = window.location.origin + "/capture";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  return (
    <div className="min-h-screen grid md:grid-cols-2 bg-cream">
      {/* Left: form */}
      <div className="flex flex-col justify-between p-10 sm:p-16">
        <div className="flex items-center gap-3">
          <span className="tk-overline">TANGKAP · v0.1</span>
        </div>

        <div className="max-w-md">
          <div className="tk-overline mb-6">PERSONAL CAPTURE &amp; AI TRIAGE</div>
          <h1 className="font-serif text-5xl sm:text-6xl leading-[1.05] tracking-tight text-ink">
            Capture<br/>
            <span className="italic text-terracotta">everything.</span><br/>
            Triage in seconds.
          </h1>
          <p className="mt-8 text-ink-2 text-base sm:text-lg leading-relaxed">
            A quiet notebook for a noisy day. Drop raw notes from meetings, chats,
            or your own head — Claude turns them into clean, structured items you
            can actually act on.
          </p>

          <button
            onClick={handleGoogle}
            data-testid="google-signin-btn"
            className="mt-12 inline-flex items-center gap-3 px-6 py-3 bg-ink text-paper font-mono text-xs uppercase tracking-[0.18em] hover:bg-terracotta transition-colors duration-200 border border-ink"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#FFFFFF" d="M21.35 11.1H12v3.2h5.35c-.23 1.46-1.7 4.3-5.35 4.3-3.22 0-5.85-2.66-5.85-5.95s2.63-5.95 5.85-5.95c1.83 0 3.06.78 3.76 1.45l2.57-2.48C16.78 4.2 14.6 3.25 12 3.25 6.99 3.25 2.95 7.3 2.95 12.3S6.99 21.35 12 21.35c6.92 0 9.45-4.86 9.45-7.36 0-.5-.05-.88-.1-1.19z"/>
            </svg>
            <span>Continue with Google</span>
          </button>

          <div className="mt-6 tk-overline">YOUR DATA STAYS PRIVATE TO YOUR ACCOUNT</div>
        </div>

        <div className="flex items-center justify-between text-ink-3 font-mono text-[11px] uppercase tracking-wider">
          <span>02 / 26</span>
          <span>BUILT WITH EMERGENT</span>
        </div>
      </div>

      {/* Right: editorial texture */}
      <div className="hidden md:block relative overflow-hidden border-l border-line">
        <img
          src="https://static.prod-images.emergentagent.com/jobs/82164140-c2cf-4ee7-9eec-e231a36a636d/images/0724d856b9f81cf30d8a1debacfc84f295660ae250f8b71a236f142f631a1419.png"
          alt="Tangkap editorial texture"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-cream/15 mix-blend-multiply" />
        <div className="absolute bottom-12 left-12 right-12">
          <div className="tk-overline text-ink mb-3">"</div>
          <p className="font-serif text-2xl sm:text-3xl text-ink leading-snug">
            Three notebooks, one inbox, zero lost ideas.
          </p>
          <div className="tk-overline mt-6">— ON BEING A HEAD OF BUSINESS UNIT</div>
        </div>
      </div>
    </div>
  );
}
