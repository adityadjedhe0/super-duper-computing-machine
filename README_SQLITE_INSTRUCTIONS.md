# SQLite Backend Added (server/)

What I added:
- `server/` — an Express backend using SQLite (no external DB required).
- `auth.html` — a simple standalone page to register/login/save/view data (for quick testing).
- `.env.example` in `server/` with environment variables to set.

How to run the backend:
1. Open a terminal and `cd server`
2. Run `npm install` (this will install dependencies listed in server/package.json)
3. Copy `.env.example` to `.env` and edit if you want (e.g. `DB_FILE` or `PORT`)
4. Run `npm start`
   - Server will create `server/data/sqlite.db` automatically and set up tables.
   - Default port is 5000.

How to test the frontend quickly:
- After starting server, open `auth.html` in your browser (if server is on a different origin, edit the `API` variable in auth.html to `http://localhost:5000`).
- Register a user, login, save data, view data.

Notes about your original React app:
- I did not modify your original `index.tsx` React app to avoid breaking existing functionality (it is complex and uses third-party libs).
- I created a small standalone `auth.html` to provide a working login + save example that connects to the new server (SQLite) instantly.
- If you want, I can now integrate the React UI directly into `index.tsx` (add a login component and API calls) — but that requires careful edits to avoid breaking existing features. Tell me and I'll patch `index.tsx` directly.

Files added:
- server/
  - package.json
  - server.js
  - db.js
  - routes/auth.js
  - routes/data.js
  - .env.example
- auth.html
- README_SQLITE_INSTRUCTIONS.md

