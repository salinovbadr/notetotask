"""
Tangkap MVP — Personal Capture & AI Triage Tool
Backend: FastAPI + MongoDB + Emergent (Auth, LLM, Object Storage)
"""
from fastapi import FastAPI, APIRouter, HTTPException, Request, Response, UploadFile, File, Header, Query, Depends
from fastapi.responses import Response as FResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import json
import logging
import uuid
import asyncio
import requests
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Any, Dict
from datetime import datetime, timezone, timedelta

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# ------------- Config -------------
MONGO_URL = os.environ['MONGO_URL']
DB_NAME = os.environ['DB_NAME']
EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY')
APP_NAME = "tangkap"
STORAGE_URL = "https://integrations.emergentagent.com/objstore/api/v1/storage"
EMERGENT_AUTH_SESSION_URL = "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data"

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

app = FastAPI(title="Tangkap API")
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# ------------- Object Storage helpers -------------
storage_key: Optional[str] = None


def init_storage() -> Optional[str]:
    global storage_key
    if storage_key:
        return storage_key
    if not EMERGENT_LLM_KEY:
        logger.warning("EMERGENT_LLM_KEY not set; storage disabled")
        return None
    try:
        resp = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": EMERGENT_LLM_KEY}, timeout=30)
        resp.raise_for_status()
        storage_key = resp.json()["storage_key"]
        logger.info("Storage initialized")
        return storage_key
    except Exception as e:
        logger.error(f"Storage init failed: {e}")
        return None


def put_object(path: str, data: bytes, content_type: str) -> Dict[str, Any]:
    key = init_storage()
    if not key:
        raise HTTPException(status_code=500, detail="Storage unavailable")
    resp = requests.put(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key, "Content-Type": content_type},
        data=data, timeout=120,
    )
    resp.raise_for_status()
    return resp.json()


def get_object(path: str):
    key = init_storage()
    if not key:
        raise HTTPException(status_code=500, detail="Storage unavailable")
    resp = requests.get(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key}, timeout=60,
    )
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")


# ------------- Models -------------
class User(BaseModel):
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None
    created_at: str


class RawNote(BaseModel):
    id: str
    user_id: str
    content_text: str
    content_images: List[str] = []
    extraction_status: str  # pending|processing|completed|failed
    created_at: str
    error: Optional[str] = None


class ExtractedItem(BaseModel):
    id: str
    raw_note_id: str
    user_id: str
    type: str  # task|feedback|idea|info
    title: str
    description: Optional[str] = None
    source_context: Optional[str] = None
    suggested_due_date: Optional[str] = None
    priority: str  # high|medium|low
    tags: List[str] = []
    mentioned_people: List[str] = []
    raw_excerpt: str
    status: str  # inbox|accepted|completed|discarded
    created_at: str
    updated_at: str


class CreateNoteIn(BaseModel):
    content_text: str
    content_images: List[str] = []


class UpdateItemIn(BaseModel):
    type: Optional[str] = None
    title: Optional[str] = None
    description: Optional[str] = None
    suggested_due_date: Optional[str] = None
    priority: Optional[str] = None
    tags: Optional[List[str]] = None
    status: Optional[str] = None


# ------------- Auth helpers -------------
async def get_current_user(request: Request) -> User:
    # Check cookie first, then Authorization header
    token = request.cookies.get("session_token")
    if not token:
        auth = request.headers.get("authorization") or request.headers.get("Authorization")
        if auth and auth.lower().startswith("bearer "):
            token = auth.split(" ", 1)[1]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")

    expires_at = session.get("expires_at")
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at and expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Session expired")

    user_doc = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user_doc:
        raise HTTPException(status_code=401, detail="User not found")
    return User(**user_doc)


# ------------- Auth routes -------------
@api_router.post("/auth/process")
async def auth_process(request: Request, response: Response):
    body = await request.json()
    session_id = body.get("session_id")
    if not session_id:
        raise HTTPException(status_code=400, detail="session_id required")

    # Exchange session_id with Emergent auth
    try:
        r = requests.get(EMERGENT_AUTH_SESSION_URL, headers={"X-Session-ID": session_id}, timeout=15)
        r.raise_for_status()
        data = r.json()
    except Exception as e:
        logger.error(f"Auth exchange failed: {e}")
        raise HTTPException(status_code=401, detail="Auth exchange failed")

    email = data.get("email")
    name = data.get("name")
    picture = data.get("picture")
    session_token = data.get("session_token")
    if not (email and session_token):
        raise HTTPException(status_code=400, detail="Invalid auth response")

    # Upsert user
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": name, "picture": picture}},
        )
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id,
            "email": email,
            "name": name,
            "picture": picture,
            "created_at": datetime.now(timezone.utc).isoformat(),
        })

    # Persist session (7 days)
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    await db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": expires_at,
        "created_at": datetime.now(timezone.utc),
    })

    # Set httpOnly cookie
    response.set_cookie(
        key="session_token",
        value=session_token,
        max_age=7 * 24 * 60 * 60,
        httponly=True,
        secure=True,
        samesite="none",
        path="/",
    )
    return {
        "user_id": user_id,
        "email": email,
        "name": name,
        "picture": picture,
    }


@api_router.get("/auth/me")
async def auth_me(user: User = Depends(get_current_user)):
    return user.model_dump()


@api_router.post("/auth/logout")
async def auth_logout(request: Request, response: Response):
    token = request.cookies.get("session_token")
    if token:
        await db.user_sessions.delete_many({"session_token": token})
    response.delete_cookie("session_token", path="/")
    return {"ok": True}


# ------------- AI extraction -------------
EXTRACTION_SYSTEM_PROMPT = """You are an expert at extracting structured action items from raw, messy notes captured by a busy professional. The note may be in Bahasa Indonesia, English, or mixed.

Rules:
1. Output MUST be ONLY a valid JSON array of objects — no prose, no markdown fences, nothing else.
2. ONE raw note can yield 0 to many items. Typical: 1-5.
3. Do NOT invent information that is not in the input.
4. Output language should match the input language (ID or EN).
5. Each item MUST include the field "raw_excerpt" — a short verbatim quote from the input that this item is derived from.
6. Use the provided current date for relative due-date calculation (e.g., "besok" => tomorrow).

Each item object schema:
{
  "type": "task" | "feedback" | "idea" | "info",
  "title": "concise title (max ~80 chars)",
  "description": "optional 1-2 sentence elaboration or null",
  "source_context": "1-line description of what kind of note this is (e.g., 'meeting notes', 'WhatsApp chat with client', 'email from boss', 'standup recap')",
  "suggested_due_date": "ISO date YYYY-MM-DD or null",
  "priority": "high" | "medium" | "low",
  "tags": ["array", "of", "short", "lowercase", "tags"],
  "mentioned_people": ["array of person names"],
  "raw_excerpt": "verbatim quote from input"
}

Type guidance:
- "task": something actionable, an item to do
- "feedback": comments/feedback from someone else needing review
- "idea": brainstorming, future ideas
- "info": reference info worth remembering, not actionable

Return [] (empty array) if the note contains no extractable items.
"""


async def run_extraction(note_id: str, user_id: str, content_text: str):
    """Background task: call Claude, save extracted items, update note status."""
    try:
        await db.raw_notes.update_one(
            {"id": note_id}, {"$set": {"extraction_status": "processing"}}
        )

        from emergentintegrations.llm.chat import LlmChat, UserMessage
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"extract-{note_id}",
            system_message=EXTRACTION_SYSTEM_PROMPT,
        ).with_model("anthropic", "claude-sonnet-4-5-20250929")

        today_iso = datetime.now(timezone.utc).date().isoformat()
        user_text = (
            f"CURRENT_DATE: {today_iso}\n\n"
            f"RAW NOTE:\n---\n{content_text}\n---\n\n"
            "Return ONLY a JSON array."
        )
        msg = UserMessage(text=user_text)
        response_text = await chat.send_message(msg)

        # Parse JSON — strip markdown fences if any
        txt = (response_text or "").strip()
        if txt.startswith("```"):
            # remove fences
            txt = txt.strip("`")
            if txt.lower().startswith("json"):
                txt = txt[4:].strip()
            # trailing ``` if any
            if txt.endswith("```"):
                txt = txt[:-3].strip()
        # Find first '[' and last ']' to be safe
        start = txt.find("[")
        end = txt.rfind("]")
        if start != -1 and end != -1:
            txt = txt[start : end + 1]
        items_data = json.loads(txt)
        if not isinstance(items_data, list):
            items_data = []

        now_iso = datetime.now(timezone.utc).isoformat()
        docs = []
        for it in items_data:
            doc = {
                "id": str(uuid.uuid4()),
                "raw_note_id": note_id,
                "user_id": user_id,
                "type": it.get("type") or "info",
                "title": (it.get("title") or "Untitled")[:200],
                "description": it.get("description"),
                "source_context": it.get("source_context"),
                "suggested_due_date": it.get("suggested_due_date"),
                "priority": it.get("priority") or "medium",
                "tags": it.get("tags") or [],
                "mentioned_people": it.get("mentioned_people") or [],
                "raw_excerpt": it.get("raw_excerpt") or "",
                "status": "inbox",
                "created_at": now_iso,
                "updated_at": now_iso,
            }
            docs.append(doc)
        if docs:
            await db.extracted_items.insert_many(docs)

        await db.raw_notes.update_one(
            {"id": note_id},
            {"$set": {"extraction_status": "completed", "error": None}},
        )
        logger.info(f"Extraction completed for note {note_id}: {len(docs)} items")
    except Exception as e:
        logger.exception(f"Extraction failed for note {note_id}: {e}")
        await db.raw_notes.update_one(
            {"id": note_id},
            {"$set": {"extraction_status": "failed", "error": str(e)[:500]}},
        )


# ------------- Notes routes -------------
@api_router.post("/notes")
async def create_note(payload: CreateNoteIn, user: User = Depends(get_current_user)):
    note_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    doc = {
        "id": note_id,
        "user_id": user.user_id,
        "content_text": payload.content_text,
        "content_images": payload.content_images or [],
        "extraction_status": "pending",
        "created_at": now_iso,
        "error": None,
    }
    await db.raw_notes.insert_one(doc)

    # Kick off async extraction
    asyncio.create_task(run_extraction(note_id, user.user_id, payload.content_text))

    return {k: v for k, v in doc.items() if k != "_id"}


@api_router.get("/notes/{note_id}")
async def get_note(note_id: str, user: User = Depends(get_current_user)):
    note = await db.raw_notes.find_one({"id": note_id, "user_id": user.user_id}, {"_id": 0})
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    items = await db.extracted_items.find(
        {"raw_note_id": note_id, "user_id": user.user_id}, {"_id": 0}
    ).sort("created_at", 1).to_list(500)
    return {"note": note, "items": items}


@api_router.post("/extract/{note_id}")
async def retry_extract(note_id: str, user: User = Depends(get_current_user)):
    note = await db.raw_notes.find_one({"id": note_id, "user_id": user.user_id}, {"_id": 0})
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    # Delete previous items for this note (if any) before retry
    await db.extracted_items.delete_many({"raw_note_id": note_id, "user_id": user.user_id})
    await db.raw_notes.update_one({"id": note_id}, {"$set": {"extraction_status": "pending"}})
    asyncio.create_task(run_extraction(note_id, user.user_id, note["content_text"]))
    return {"ok": True, "note_id": note_id}


# ------------- Items routes -------------
@api_router.get("/items")
async def list_items(
    status: Optional[str] = Query(None),
    type: Optional[str] = Query(None),
    priority: Optional[str] = Query(None),
    tag: Optional[str] = Query(None),
    sort: Optional[str] = Query("created_desc"),
    user: User = Depends(get_current_user),
):
    q: Dict[str, Any] = {"user_id": user.user_id}
    if status:
        q["status"] = status
    if type:
        q["type"] = type
    if priority:
        q["priority"] = priority
    if tag:
        q["tags"] = tag

    sort_map = {
        "created_desc": ("created_at", -1),
        "created_asc": ("created_at", 1),
        "due_asc": ("suggested_due_date", 1),
        "priority": ("priority", 1),
    }
    sort_field, sort_dir = sort_map.get(sort, ("created_at", -1))

    items = await db.extracted_items.find(q, {"_id": 0}).sort(sort_field, sort_dir).to_list(1000)
    return items


@api_router.patch("/items/{item_id}")
async def update_item(item_id: str, payload: UpdateItemIn, user: User = Depends(get_current_user)):
    item = await db.extracted_items.find_one({"id": item_id, "user_id": user.user_id}, {"_id": 0})
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    update = {k: v for k, v in payload.model_dump(exclude_unset=True).items() if v is not None}
    if not update:
        return item
    update["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.extracted_items.update_one({"id": item_id}, {"$set": update})
    item.update(update)
    return item


@api_router.delete("/items/{item_id}")
async def delete_item(item_id: str, user: User = Depends(get_current_user)):
    res = await db.extracted_items.delete_one({"id": item_id, "user_id": user.user_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Item not found")
    return {"ok": True}


# ------------- Search -------------
@api_router.get("/search")
async def search(q: str = Query(..., min_length=1), user: User = Depends(get_current_user)):
    pattern = {"$regex": q, "$options": "i"}
    items = await db.extracted_items.find(
        {
            "user_id": user.user_id,
            "$or": [
                {"title": pattern},
                {"description": pattern},
                {"raw_excerpt": pattern},
                {"tags": pattern},
            ],
        },
        {"_id": 0},
    ).sort("created_at", -1).to_list(200)
    notes = await db.raw_notes.find(
        {"user_id": user.user_id, "content_text": pattern},
        {"_id": 0},
    ).sort("created_at", -1).to_list(50)
    return {"items": items, "notes": notes}


# ------------- Stats (used by sidebar/empty states) -------------
@api_router.get("/stats")
async def stats(user: User = Depends(get_current_user)):
    inbox_count = await db.extracted_items.count_documents({"user_id": user.user_id, "status": "inbox"})
    accepted_count = await db.extracted_items.count_documents({"user_id": user.user_id, "status": "accepted"})
    completed_count = await db.extracted_items.count_documents({"user_id": user.user_id, "status": "completed"})
    notes_count = await db.raw_notes.count_documents({"user_id": user.user_id})
    return {
        "inbox": inbox_count,
        "active": accepted_count,
        "completed": completed_count,
        "notes": notes_count,
    }


# ------------- Upload -------------
@api_router.post("/upload")
async def upload(file: UploadFile = File(...), user: User = Depends(get_current_user)):
    ext = (file.filename or "image.png").rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else "bin"
    safe_ext = ext if ext in {"png", "jpg", "jpeg", "gif", "webp"} else "bin"
    file_id = uuid.uuid4().hex
    path = f"{APP_NAME}/uploads/{user.user_id}/{file_id}.{safe_ext}"
    data = await file.read()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File too large (max 10MB)")
    content_type = file.content_type or "application/octet-stream"
    result = put_object(path, data, content_type)
    await db.files.insert_one({
        "id": str(uuid.uuid4()),
        "user_id": user.user_id,
        "storage_path": result["path"],
        "original_filename": file.filename,
        "content_type": content_type,
        "size": result.get("size", len(data)),
        "is_deleted": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return {"path": result["path"], "size": result.get("size", len(data))}


@api_router.get("/files/{path:path}")
async def serve_file(path: str, request: Request):
    # Auth: cookie or ?auth=token
    token = request.cookies.get("session_token") or request.query_params.get("auth")
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")
    record = await db.files.find_one({"storage_path": path, "is_deleted": False, "user_id": session["user_id"]}, {"_id": 0})
    if not record:
        raise HTTPException(status_code=404, detail="File not found")
    data, content_type = get_object(path)
    return FResponse(content=data, media_type=record.get("content_type") or content_type)


# ------------- Health -------------
@api_router.get("/")
async def root():
    return {"service": "tangkap", "status": "ok"}


# ------------- App wiring -------------
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    try:
        init_storage()
    except Exception as e:
        logger.error(f"Startup storage init failed: {e}")
    try:
        await db.extracted_items.create_index([("user_id", 1), ("status", 1), ("created_at", -1)])
        await db.raw_notes.create_index([("user_id", 1), ("created_at", -1)])
        await db.user_sessions.create_index("session_token", unique=True)
        await db.users.create_index("email", unique=True)
        await db.users.create_index("user_id", unique=True)
    except Exception as e:
        logger.warning(f"Index creation: {e}")


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
