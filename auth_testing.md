# Auth-Gated App Testing Playbook (Tangkap)

## Step 1: Create Test User & Session
```bash
mongosh --eval "
use('test_database');
var userId = 'test-user-' + Date.now();
var sessionToken = 'test_session_' + Date.now();
db.users.insertOne({
  user_id: userId,
  email: 'test.user.' + Date.now() + '@example.com',
  name: 'Test User',
  picture: 'https://via.placeholder.com/150',
  created_at: new Date().toISOString()
});
db.user_sessions.insertOne({
  user_id: userId,
  session_token: sessionToken,
  expires_at: new Date(Date.now() + 7*24*60*60*1000),
  created_at: new Date()
});
print('Session token: ' + sessionToken);
print('User ID: ' + userId);
"
```

## Step 2: Test Backend API
```bash
# Auth check
curl -X GET "$REACT_APP_BACKEND_URL/api/auth/me" \
  -H "Authorization: Bearer YOUR_SESSION_TOKEN"

# Create note (triggers extraction)
curl -X POST "$REACT_APP_BACKEND_URL/api/notes" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_SESSION_TOKEN" \
  -d '{"content_text":"Pak Budi minta laporan Q1 selesai Jumat. Ide: bonus referral 10%."}'

# List inbox items
curl -X GET "$REACT_APP_BACKEND_URL/api/items?status=inbox" \
  -H "Authorization: Bearer YOUR_SESSION_TOKEN"
```

## Step 3: Browser Testing
```python
await page.context.add_cookies([{
    "name": "session_token",
    "value": "YOUR_SESSION_TOKEN",
    "domain": "your-app.com",
    "path": "/",
    "httpOnly": True,
    "secure": True,
    "sameSite": "None"
}])
await page.goto("https://your-app.com/capture")
```

## Checklist
- User document has `user_id` field (custom UUID; MongoDB's `_id` is separate)
- Session `user_id` matches user's `user_id` exactly
- All queries use `{"_id": 0}` projection
- Backend queries use `user_id` (not `_id` / `id`)
- `/api/auth/me` returns user data, NOT 401
- Dashboard route `/capture` loads without redirect to `/login`
