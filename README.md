# Chapters & Co.

Chapters & Co. is a library management and history assistant for members and librarians. It combines a live book catalogue, protected borrowing history, librarian reporting, and a conversational assistant backed by the library database.

## Technologies

- React and Vite for the responsive web application
- Node.js and Express for the API
- Neon PostgreSQL for library records
- Google's Gemini API through the server-side `@google/genai` client

## Main features

- **Book catalogue and search:** Books, authors, categories, and copy availability come from the Express API and Neon. Search uses the live catalogue.
- **Member sign-in and history:** Members sign in with their member number and password. Password hashes are stored in the database; the server establishes a short-lived, HttpOnly session. The server derives member identity from that session, so a member can access only their own borrowing history.
- **Librarian dashboard:** Librarian authorization protects live collection statistics, borrowing activity, overdue records, popular books, member lookup, and authorized member-history queries.
- **Gemini assistant:** Gemini runs on the backend and uses controlled read-only database tools for catalogue details, recommendations, availability, and authorized borrowing history. Library facts are based on returned database records.
- **Natural Chapter–Gemini conversation:** A separate panel starts automatically and alternates between Chapter and Gemini personas for up to three conversation pairs. Both personas use the configured Gemini integration; they are not independent AI models. Server-Sent Events (SSE) deliver messages incrementally, and the frontend reveals each message with a character-by-character typewriter effect. The conversation can be stopped by the user.

## Neon database

The application reuses the existing Neon project configured for Chapters & Co. The library schema and demonstration data were configured there for this application; this repository's `database/schema.sql` is a reference script and is not run by the app. The API reads the existing tables and views. Do not run schema or seed scripts against a populated database as part of ordinary setup.

## Local setup

1. Install Node.js and npm, then run `npm install` in the project folder.
2. Create a local `.env` file in the project root. Set the following variable names using your own authorized local configuration; keep the file private and out of Git:
   - `DATABASE_URL`
   - `GEMINI_API_KEY`
   - `LIBRARIAN_API_TOKEN`
   - `MEMBER_SESSION_SECRET`
   - `GEMINI_MODEL` (optional; the server has a default)
   - `API_PORT` (optional; the local API defaults to port 3001)
3. Start the API in one terminal with `npm run dev:api`.
4. Start the frontend in another terminal with `npm run dev`.
5. Open the local Vite address shown by the development server, usually `http://localhost:5173/`.

Vite forwards `/api` requests to the local Express server. Gemini and Neon credentials are read by the backend and must not be placed in frontend code.

## Verification

- `npm run test:api` runs the API and assistant tests, including authentication and controlled database-tool behavior. The automated tests use test doubles where configured and do not prove live service availability.
- `npm run build` builds the frontend for production.
- `npm run check:db` performs the project's configured read-only database checks and requires a valid local `DATABASE_URL`.

## Project layout

- `src/` — React interface and styles
- `server/` — Express API, authentication, Gemini integration, and tests
- `database/` — schema reference and demonstration seed script
- `scripts/` — local verification and maintenance tools
- `reports/` — project report and application screenshots
