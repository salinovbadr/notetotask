"""Shared fixtures for Tangkap backend tests."""
import os
import time
import uuid
import requests
import pytest
from datetime import datetime, timezone, timedelta
from pymongo import MongoClient
from dotenv import load_dotenv
from pathlib import Path

# Load backend env (for MONGO_URL/DB_NAME) so tests can write seed data
load_dotenv(Path(__file__).resolve().parents[1] / ".env")

# Public base URL = REACT_APP_BACKEND_URL (used as user would see)
BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]


@pytest.fixture(scope="session")
def mongo_db():
    client = MongoClient(MONGO_URL)
    yield client[DB_NAME]
    client.close()


@pytest.fixture(scope="session")
def test_session(mongo_db):
    """Create a fake user + session in MongoDB and return session_token + user_id."""
    suffix = uuid.uuid4().hex[:8]
    user_id = f"TEST_user_{suffix}"
    session_token = f"TEST_sess_{suffix}_{int(time.time())}"
    email = f"TEST_{suffix}@example.com"

    mongo_db.users.insert_one({
        "user_id": user_id,
        "email": email,
        "name": "Test User",
        "picture": "https://via.placeholder.com/150",
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    mongo_db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
        "created_at": datetime.now(timezone.utc),
    })

    yield {"user_id": user_id, "session_token": session_token, "email": email}

    # Cleanup
    mongo_db.users.delete_many({"user_id": user_id})
    mongo_db.user_sessions.delete_many({"user_id": user_id})
    mongo_db.raw_notes.delete_many({"user_id": user_id})
    mongo_db.extracted_items.delete_many({"user_id": user_id})
    mongo_db.files.delete_many({"user_id": user_id})


@pytest.fixture
def api_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture
def auth_client(test_session):
    s = requests.Session()
    s.headers.update({
        "Content-Type": "application/json",
        "Authorization": f"Bearer {test_session['session_token']}",
    })
    return s


@pytest.fixture
def base_url():
    return BASE_URL
