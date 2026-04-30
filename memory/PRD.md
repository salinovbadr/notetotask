# Tangkap — Product Requirements Doc (Live)

## Problem Statement (original, verbatim)
"Please realize the html dan prd docx to web app ready to use in production, execute step by step"

Artifacts provided:
- `Tangkap Design _standalone_.html` — editorial hi-fi design canvas with cream paper / terracotta palette, Inter / Newsreader / JetBrains Mono fonts.
- `PRD_Tangkap_MVP_v0.1.docx` — full PRD (problem, goals, features, data model, API endpoints, AI prompt spec).

## Product Snapshot
**Tangkap** is a personal capture & AI-triage tool. The user drops raw notes (meeting recap, chat copy-paste, self-voice-memo transcript) and Claude extracts structured action items (task / feedback / idea / info) with priority, due date, tags, mentioned people, and a verbatim `raw_excerpt` for traceability.

## Architecture (as implemented)
- **Frontend**: React 19 + react-router-dom + Tailwind + shadcn/ui. Fonts: Inter (UI), Newsreader (serif headlines), JetBrains Mono (mono labels/tags).
- **Backend**: FastAPI + Motor (async MongoDB).
- **DB**: MongoDB collections — `users`, `user_sessions`, `raw_notes`, `extracted_items`, `files`.
- **Auth**: Emergent-managed Google OAuth (session_token cookie, 7d expiry, httpOnly + secure + sameSite=None).
- **AI**: Claude Sonnet 4.5 (`claude-sonnet-4-5-20250929`) via `emergentintegrations.llm.chat.LlmChat` with `EMERGENT_LLM_KEY`.
- **Object Storage**: Emergent Object Storage (`/objstore/api/v1/storage`), paths prefixed `tangkap/uploads/{user_id}/{uuid}.{ext}`. Files served through backend with cookie or `?auth=` query.

## User Personas
- **Primary**: Busy Head of Business Unit who captures notes across meetings/email/chat and needs them triaged into actions without friction.

## Core Requirements (static)
1. Quick capture: large auto-focus textarea, paste text/images, auto-save after 2s idle, Cmd/Ctrl+Enter save.
2. AI extraction: async pipeline; target <10s latency; retry on failure.
3. Inbox review: accept / edit inline / discard; expand to see raw note with highlighted excerpt.
4. Active tasks list: filter by type/priority/tags, sort by due/priority/created, mark done/edit/delete, search.
5. Auth: Google sign-in only; per-user isolation.
6. Settings: profile, activity stats, sign out.

## What's Been Implemented (2026-04-30)
### Backend (`/app/backend/server.py`)
- `POST /api/auth/process` — exchange Emergent session_id for session_token, upsert user, set httpOnly cookie.
- `GET /api/auth/me`, `POST /api/auth/logout`
- `POST /api/notes` (triggers async Claude extraction), `GET /api/notes/:id`, `POST /api/extract/:note_id` (retry).
- `GET /api/items` (filter by status/type/priority/tag + sort), `PATCH /api/items/:id`, `DELETE /api/items/:id`.
- `GET /api/search?q=` (regex across items + raw notes).
- `GET /api/stats` (inbox/active/completed/notes counts).
- `POST /api/upload`, `GET /api/files/{path:path}` (cookie or `?auth=` auth).
- Proper Mongo `_id` exclusion everywhere; timezone-aware datetimes; UUID user_id pattern.

### Frontend (`/app/frontend/src`)
- `App.js` + `AppRouter` with synchronous `session_id` fragment detection (race-condition-safe).
- `AuthContext`, `AuthCallback`, `Login` (split-screen hero with editorial texture).
- `Layout` with left sidebar (nav + stats + user chip + logout).
- Pages: `Capture`, `Inbox`, `Tasks`, `Settings`.
- `ItemCard` component with inline edit, accept/discard/done/reopen/delete, expandable source with highlighted `raw_excerpt`.
- Design-system tokens in `tailwind.config.js` (paper/cream/ink/terracotta/line) + `index.css` (Google Fonts, editorial grid bg, mono overline, highlight, custom pulse cursor).
- Toaster (sonner) themed to match (dark ink chip).

### Quality
- Backend: 15/15 pytest cases passing (live Claude extraction, object storage upload+serve, auth cookie logout, CRUD, search). Report: `/app/test_reports/iteration_1.json`.
- Frontend: visual verification of Login, Capture, Inbox, Tasks pages — matches design spec (editorial paper aesthetic, terracotta accent, restrained typography).

## Prioritized Backlog
### P1 (next)
- Image paste in Capture: wire clipboard image → `/api/upload` → attach URL to `content_images` on note save.
- Feed images into Claude prompt (multimodal) so screenshots also get extracted.
- Better inbox empty state illustration (use `empty_state_illustration` asset from design_guidelines).
- Edit mode for inbox items on Tasks list (currently status-only transitions when tab-switching).

### P2
- Global keyboard shortcut (PWA install + `Cmd+Shift+K` to open capture) as suggested by PRD.
- Export (CSV/JSON) of tasks.
- Weekly digest email (nice-to-have from PRD).
- Dark mode toggle (nice-to-have from PRD).
- Streaming extraction results (progressive card reveal) as Claude returns tokens.
- Server-side full-text index for faster search at scale.

### P3
- Team features (commented as Non-goals in MVP).
- Integrations (Slack, Notion) — deferred.

## Open Questions (from PRD)
- What counts as "heavy edit" for the 80% extraction quality metric?
- Strategy for >8K token notes (truncate vs. chunk).

## Next Actions
1. Wire clipboard image paste in Capture page (P1).
2. Add multimodal input to Claude prompt when note has images.
3. Ship keyboard shortcut + PWA manifest.
