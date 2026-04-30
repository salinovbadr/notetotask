"""Tangkap backend API end-to-end tests (pytest)."""
import io
import time
import uuid
import requests
import pytest


# ------------- Health & Auth -------------
def test_health(api_client, base_url):
    r = api_client.get(f"{base_url}/api/")
    assert r.status_code == 200
    assert r.json() == {"service": "tangkap", "status": "ok"}


def test_auth_me_unauthenticated(api_client, base_url):
    r = api_client.get(f"{base_url}/api/auth/me")
    assert r.status_code == 401


def test_auth_me_with_bearer(auth_client, test_session, base_url):
    r = auth_client.get(f"{base_url}/api/auth/me")
    assert r.status_code == 200
    data = r.json()
    assert data["user_id"] == test_session["user_id"]
    assert data["email"] == test_session["email"]
    assert "_id" not in data


def test_auth_invalid_token(api_client, base_url):
    r = api_client.get(
        f"{base_url}/api/auth/me",
        headers={"Authorization": "Bearer not-a-real-token"},
    )
    assert r.status_code == 401


# ------------- Stats (initial) -------------
def test_stats_initial(auth_client, base_url):
    r = auth_client.get(f"{base_url}/api/stats")
    assert r.status_code == 200
    s = r.json()
    for key in ("inbox", "active", "completed", "notes"):
        assert key in s and isinstance(s[key], int)


# ------------- Note creation + AI extraction (the heavy one) -------------
@pytest.fixture(scope="module")
def created_note_with_extraction(request):
    """Module-scoped: create note once, poll for extraction completion, share across tests."""
    import os
    BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")

    # Create a dedicated session for module scope
    from datetime import datetime, timezone, timedelta
    from pymongo import MongoClient
    mc = MongoClient(os.environ["MONGO_URL"])
    db = mc[os.environ["DB_NAME"]]
    suffix = uuid.uuid4().hex[:8]
    user_id = f"TEST_user_{suffix}"
    token = f"TEST_sess_{suffix}_{int(time.time())}"
    email = f"TEST_{suffix}@example.com"
    db.users.insert_one({
        "user_id": user_id, "email": email, "name": "Test User",
        "picture": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    db.user_sessions.insert_one({
        "user_id": user_id, "session_token": token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
        "created_at": datetime.now(timezone.utc),
    })

    headers = {"Content-Type": "application/json", "Authorization": f"Bearer {token}"}

    note_payload = {
        "content_text": (
            "Meeting notes 2026-01-15: Pak Budi asked me to finish Q1 report by Friday. "
            "Idea: launch a 10% referral bonus next quarter. "
            "Client feedback from Sarah: dashboard loads too slowly on mobile. "
            "Note for reference: new office address is 123 Jalan Merdeka."
        )
    }
    r = requests.post(f"{BASE_URL}/api/notes", json=note_payload, headers=headers, timeout=30)
    assert r.status_code == 200, f"create note failed: {r.status_code} {r.text}"
    note = r.json()
    assert note["extraction_status"] in {"pending", "processing", "completed"}
    assert "_id" not in note
    note_id = note["id"]

    # Poll up to 60s for completion
    deadline = time.time() + 60
    final = None
    while time.time() < deadline:
        rr = requests.get(f"{BASE_URL}/api/notes/{note_id}", headers=headers, timeout=30)
        assert rr.status_code == 200
        body = rr.json()
        status = body["note"]["extraction_status"]
        if status in ("completed", "failed"):
            final = body
            break
        time.sleep(2)

    yield {
        "user_id": user_id, "token": token, "headers": headers,
        "note_id": note_id, "final": final,
    }

    # cleanup
    db.users.delete_many({"user_id": user_id})
    db.user_sessions.delete_many({"user_id": user_id})
    db.raw_notes.delete_many({"user_id": user_id})
    db.extracted_items.delete_many({"user_id": user_id})
    db.files.delete_many({"user_id": user_id})
    mc.close()


def test_extraction_completes(created_note_with_extraction):
    final = created_note_with_extraction["final"]
    assert final is not None, "Extraction did not finish in time"
    assert final["note"]["extraction_status"] == "completed", f"status={final['note']['extraction_status']} error={final['note'].get('error')}"
    items = final["items"]
    assert isinstance(items, list)
    assert len(items) >= 1, "Expected Claude to extract at least one item"
    for it in items:
        assert "_id" not in it
        for k in ("id", "type", "title", "priority", "raw_excerpt", "status"):
            assert k in it, f"missing field {k} in item"
        assert it["status"] == "inbox"
        assert it["type"] in {"task", "feedback", "idea", "info"}
        assert it["priority"] in {"high", "medium", "low"}


def test_list_inbox_items(created_note_with_extraction, base_url):
    h = created_note_with_extraction["headers"]
    r = requests.get(f"{base_url}/api/items?status=inbox", headers=h, timeout=30)
    assert r.status_code == 200
    items = r.json()
    assert isinstance(items, list)
    assert len(items) >= 1
    assert all("_id" not in it for it in items)
    assert all(it["status"] == "inbox" for it in items)


def test_accept_item_moves_out_of_inbox(created_note_with_extraction, base_url):
    h = created_note_with_extraction["headers"]
    inbox = requests.get(f"{base_url}/api/items?status=inbox", headers=h, timeout=30).json()
    assert inbox, "no inbox items to accept"
    item_id = inbox[0]["id"]
    r = requests.patch(f"{base_url}/api/items/{item_id}", json={"status": "accepted"}, headers=h, timeout=30)
    assert r.status_code == 200
    updated = r.json()
    assert updated["status"] == "accepted"

    # Verify persisted
    accepted = requests.get(f"{base_url}/api/items?status=accepted", headers=h, timeout=30).json()
    assert any(x["id"] == item_id for x in accepted)
    inbox_after = requests.get(f"{base_url}/api/items?status=inbox", headers=h, timeout=30).json()
    assert not any(x["id"] == item_id for x in inbox_after)


def test_update_item_fields(created_note_with_extraction, base_url):
    h = created_note_with_extraction["headers"]
    items = requests.get(f"{base_url}/api/items", headers=h, timeout=30).json()
    assert items
    item_id = items[0]["id"]
    payload = {
        "title": "TEST_updated title",
        "priority": "high",
        "tags": ["test", "updated"],
        "suggested_due_date": "2026-12-31",
    }
    r = requests.patch(f"{base_url}/api/items/{item_id}", json=payload, headers=h, timeout=30)
    assert r.status_code == 200
    body = r.json()
    assert body["title"] == "TEST_updated title"
    assert body["priority"] == "high"
    assert body["tags"] == ["test", "updated"]
    assert body["suggested_due_date"] == "2026-12-31"

    # GET to confirm persistence (search by id via list endpoint)
    items2 = requests.get(f"{base_url}/api/items", headers=h, timeout=30).json()
    found = next((x for x in items2 if x["id"] == item_id), None)
    assert found is not None
    assert found["title"] == "TEST_updated title"


def test_delete_item(created_note_with_extraction, base_url):
    h = created_note_with_extraction["headers"]
    items = requests.get(f"{base_url}/api/items", headers=h, timeout=30).json()
    assert items
    # Delete the last item to keep search test data
    item_id = items[-1]["id"]
    r = requests.delete(f"{base_url}/api/items/{item_id}", headers=h, timeout=30)
    assert r.status_code == 200
    assert r.json().get("ok") is True

    # Verify gone
    items_after = requests.get(f"{base_url}/api/items", headers=h, timeout=30).json()
    assert not any(x["id"] == item_id for x in items_after)

    # Delete again -> 404
    r2 = requests.delete(f"{base_url}/api/items/{item_id}", headers=h, timeout=30)
    assert r2.status_code == 404


def test_search(created_note_with_extraction, base_url):
    h = created_note_with_extraction["headers"]
    # Search for a token unlikely to be elsewhere
    r = requests.get(f"{base_url}/api/search", params={"q": "Budi"}, headers=h, timeout=30)
    assert r.status_code == 200
    data = r.json()
    assert "items" in data and "notes" in data
    # At minimum the raw note we created should match (contains "Pak Budi")
    assert len(data["notes"]) >= 1
    assert all("_id" not in n for n in data["notes"])
    assert all("_id" not in i for i in data["items"])


def test_retry_extraction(created_note_with_extraction, base_url):
    h = created_note_with_extraction["headers"]
    note_id = created_note_with_extraction["note_id"]
    r = requests.post(f"{base_url}/api/extract/{note_id}", headers=h, timeout=30)
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True and body["note_id"] == note_id

    # Poll briefly for completion (re-runs Claude)
    deadline = time.time() + 60
    final_status = None
    while time.time() < deadline:
        rr = requests.get(f"{base_url}/api/notes/{note_id}", headers=h, timeout=30)
        assert rr.status_code == 200
        st = rr.json()["note"]["extraction_status"]
        if st in ("completed", "failed"):
            final_status = st
            break
        time.sleep(2)
    assert final_status == "completed", f"retry extraction did not complete (status={final_status})"


def test_stats_after_activity(created_note_with_extraction, base_url):
    h = created_note_with_extraction["headers"]
    r = requests.get(f"{base_url}/api/stats", headers=h, timeout=30)
    assert r.status_code == 200
    s = r.json()
    assert s["notes"] >= 1
    # We accepted one item earlier (then retry extraction recreated inbox items)
    assert (s["inbox"] + s["active"] + s["completed"]) >= 1


# ------------- Upload / files -------------
def test_upload_and_serve_file(test_session, base_url):
    token = test_session["session_token"]
    # Tiny 1x1 PNG
    png_bytes = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc\xf8\xcf"
        b"\xc0\x00\x00\x00\x03\x00\x01,\xcc\xa6\xab\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    files = {"file": ("test.png", io.BytesIO(png_bytes), "image/png")}
    headers = {"Authorization": f"Bearer {token}"}  # no content-type so multipart works
    r = requests.post(f"{base_url}/api/upload", files=files, headers=headers, timeout=60)
    if r.status_code == 500 and "Storage" in r.text:
        pytest.skip(f"Object storage unavailable: {r.text}")
    assert r.status_code == 200, f"upload failed: {r.status_code} {r.text}"
    body = r.json()
    assert "path" in body and "size" in body
    path = body["path"]

    # Fetch via ?auth= query (no cookie)
    r2 = requests.get(f"{base_url}/api/files/{path}", params={"auth": token}, timeout=60)
    assert r2.status_code == 200
    assert r2.headers.get("content-type", "").startswith("image/")
    assert len(r2.content) > 0

    # No auth -> 401
    r3 = requests.get(f"{base_url}/api/files/{path}", timeout=60)
    assert r3.status_code == 401


# ------------- Logout -------------
def test_logout_with_cookie(mongo_db, base_url):
    """Cookie-based logout should delete the session."""
    from datetime import datetime, timezone, timedelta
    suffix = uuid.uuid4().hex[:8]
    user_id = f"TEST_user_{suffix}"
    token = f"TEST_sess_logout_{suffix}"
    mongo_db.users.insert_one({
        "user_id": user_id, "email": f"TEST_lo_{suffix}@e.com", "name": "Lo",
        "picture": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    mongo_db.user_sessions.insert_one({
        "user_id": user_id, "session_token": token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
        "created_at": datetime.now(timezone.utc),
    })
    try:
        s = requests.Session()
        s.cookies.set("session_token", token)
        # Pre-check: /me works with cookie
        r = s.get(f"{base_url}/api/auth/me", timeout=30)
        assert r.status_code == 200

        r = s.post(f"{base_url}/api/auth/logout", timeout=30)
        assert r.status_code == 200
        assert r.json().get("ok") is True

        # Session should be gone in DB
        assert mongo_db.user_sessions.find_one({"session_token": token}) is None

        # New request with same token (Bearer) -> 401
        r2 = requests.get(
            f"{base_url}/api/auth/me",
            headers={"Authorization": f"Bearer {token}"}, timeout=30,
        )
        assert r2.status_code == 401
    finally:
        mongo_db.users.delete_many({"user_id": user_id})
        mongo_db.user_sessions.delete_many({"session_token": token})
