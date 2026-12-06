# StudyQuest — Technology Steering

## 1. Technology Stack

Use the following technology stack for StudyQuest.

### Frontend

- Next.js
- React
- TypeScript
- Tailwind CSS
- Lucide React for icons

### Local Database

- IndexedDB
- Dexie.js for database management

### Backend

- Cloudflare Workers
- Hono framework
- TypeScript
- Zod for request validation

### Cloud Database

- Cloudflare D1
- SQL migrations

### Hosting

- Cloudflare Pages for frontend hosting
- Cloudflare Workers for backend APIs

### Testing

- Vitest for unit tests
- Playwright for end-to-end testing

### Supporting Libraries

- Recharts for analytics charts
- date-fns for date calculations
- React Hook Form where appropriate

Use compatible stable versions of dependencies. Check compatibility before installation.

## 2. Architecture

Use a modular monorepo architecture.

Separate:

- Frontend application.
- Backend API.
- Local database services.
- Cloud database services.
- Business logic.
- Shared TypeScript types.
- Tests.

Keep frontend and backend responsibilities clearly separated.

## 3. Data Storage Rules

### IndexedDB — Private User Data

Use IndexedDB as the primary storage for:

- Study sessions.
- Subjects.
- Topics.
- Personal notes.
- Topic completion checkpoints.
- Exams.
- Personal study history.
- Detailed analytics.
- Local preferences.

Use Dexie.js for structured access, indexing and schema migrations.

All personal records must remain on the user's device by default.

### Cloudflare D1 — Shared Data

Use D1 for:

- User accounts.
- Unique usernames.
- Display names.
- Authentication sessions.
- Study groups.
- Group memberships.
- Minimal daily leaderboard summaries.
- XP transactions.

Never upload individual study sessions, topic notes, subjects, exams or detailed personal study records by default.

## 4. Backend Communication

Use a clearly defined API layer.

Requirements:

- Centralized API client.
- Typed request and response models.
- Consistent error handling.
- Zod validation.
- Authentication middleware.
- Secure session cookies.
- Explicit CORS configuration.

Never expose secret keys or private credentials to frontend code.

## 5. Authentication and Security

- Never store plaintext passwords.
- Use a strong password hashing algorithm.
- Generate cryptographically secure session tokens.
- Store only hashed session tokens in D1.
- Use HttpOnly cookies.
- Use Secure cookies in production.
- Configure appropriate SameSite behavior.
- Protect state-changing requests against CSRF.
- Validate all API inputs.
- Apply authentication and authorization checks.
- Apply appropriate rate limiting.
- Use parameterized SQL queries.

Never trust client-submitted XP values.

## 6. Study Calculations

Implement study calculations in reusable, independently testable modules.

Rules:

- Six hours equals 360 minutes.
- A qualifying day requires at least 360 study minutes.
- A qualifying day awards 10 XP.
- Seven consecutive qualifying days award an additional 50 XP.
- Repeat the bonus at every seven-day milestone.

Use consistent date and timezone handling.

Do not calculate the longest historical streak using only the current streak.

## 7. Focus Timer

Use timestamp-based countdown calculations rather than relying only on repeated interval counts.

Support:

- 30 minutes.
- 45 minutes.
- 60 minutes.
- 90 minutes.

Support pause, resume, reset and completion.

Ensure completed timers generate exactly one study session.

Handle browser refreshes and background-tab behavior correctly.

## 8. Progressive Web App

Implement:

- Web app manifest.
- Application icons.
- Service worker.
- Offline fallback.
- Installability.
- Appropriate caching.
- Update handling.

Local study features should work offline.

Authenticated API responses and private data must not be placed in shared caches.

## 9. Code Quality

- Use strict TypeScript.
- Avoid unnecessary `any`.
- Use reusable components.
- Keep functions focused.
- Follow consistent naming conventions.
- Handle loading, empty and error states.
- Validate external inputs.
- Document complex business logic.
- Avoid unnecessary dependencies.
- Keep code maintainable.

## 10. Testing Requirements

Write tests for:

- Study-hour calculations.
- Qualifying days.
- XP rewards.
- Streak calculations.
- IndexedDB CRUD.
- Database migrations.
- Authentication.
- Group membership.
- Leaderboard privacy.
- Focus timer completion.
- Offline functionality.

Run lint, TypeScript checks, unit tests, integration tests and production builds.

Never report a test as passed unless it has actually been executed.

## 11. Environment and Deployment

Use environment variables for configuration.

Provide `.env.example` with placeholders.

Keep secrets in Cloudflare secret configuration.

Do not commit credentials.

Do not deploy or create paid infrastructure without explicit user approval.

Prepare deployment documentation for Cloudflare Pages, Workers and D1.
