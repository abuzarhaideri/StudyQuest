# StudyQuest — Project Structure Steering

## 1. General Architecture

Use a modular monorepo architecture.

Keep the following responsibilities separate:

- Frontend application.
- Backend API.
- Local IndexedDB database.
- Cloudflare D1 database.
- Shared types and validation.
- Business logic.
- Automated tests.
- Project documentation.

Do not place the entire application inside one large component or file.

## 2. Required Project Structure

Use this as the initial target structure:

```text
StudyQuest/
│
├── .kiro/
│   ├── steering/
│   │   ├── product.md
│   │   ├── tech.md
│   │   └── structure.md
│   └── specs/
│
├── apps/
│   │
│   ├── web/
│   │   ├── public/
│   │   │   ├── icons/
│   │   │   └── manifest.json
│   │   │
│   │   ├── src/
│   │   │   ├── app/
│   │   │   ├── components/
│   │   │   │   ├── ui/
│   │   │   │   ├── layout/
│   │   │   │   └── charts/
│   │   │   │
│   │   │   ├── features/
│   │   │   │   ├── authentication/
│   │   │   │   ├── dashboard/
│   │   │   │   ├── study/
│   │   │   │   ├── subjects/
│   │   │   │   ├── focus/
│   │   │   │   ├── exams/
│   │   │   │   ├── analytics/
│   │   │   │   ├── gamification/
│   │   │   │   ├── leaderboard/
│   │   │   │   └── settings/
│   │   │   │
│   │   │   ├── lib/
│   │   │   │   ├── db/
│   │   │   │   ├── api/
│   │   │   │   ├── calculations/
│   │   │   │   ├── validation/
│   │   │   │   └── utils/
│   │   │   │
│   │   │   ├── hooks/
│   │   │   ├── types/
│   │   │   └── styles/
│   │   │
│   │   ├── package.json
│   │   └── next.config.ts
│   │
│   └── api/
│       ├── src/
│       │   ├── index.ts
│       │   ├── routes/
│       │   ├── middleware/
│       │   ├── services/
│       │   ├── utils/
│       │   └── types/
│       │
│       ├── package.json
│       └── wrangler.toml
│
├── packages/
│   └── shared/
│       ├── src/
│       │   ├── types/
│       │   ├── schemas/
│       │   └── constants/
│       └── package.json
│
├── database/
│   └── migrations/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
│
├── docs/
│   ├── DEVELOPMENT_PLAN.md
│   ├── DEVELOPMENT_STATUS.md
│   ├── ARCHITECTURE.md
│   └── DEPLOYMENT.md
│
├── README.md
├── AGENTS.md
├── package.json
├── .gitignore
└── .env.example
```

The structure may be adjusted when technically necessary. Document meaningful architectural changes.

## 3. Frontend Organization

Use Next.js App Router.

The `app/` directory should contain:

- Routes.
- Layouts.
- Loading states.
- Error states.
- Route-level components.

The `components/` directory should contain reusable UI elements.

The `features/` directory should contain feature-specific components, hooks and logic.

Avoid placing unrelated business logic inside page components.

## 4. Local Database Organization

Keep IndexedDB logic inside:

`apps/web/src/lib/db/`

Separate:

- Database initialization.
- Schema definitions.
- Database migrations.
- Subject operations.
- Topic operations.
- Study session operations.
- Exam operations.
- Preferences.

Do not access IndexedDB directly throughout random UI components.

Use dedicated data-access functions or repositories.

## 5. Calculation Organization

Keep calculations inside:

`apps/web/src/lib/calculations/`

Separate:

- Study duration calculations.
- Daily totals.
- Weekly totals.
- Qualifying-day calculations.
- Streak calculations.
- Subject progress.
- Personal analytics.

All calculations must be independently testable.

Avoid duplicating the same calculation in multiple components.

## 6. Backend Organization

Keep backend code inside:

`apps/api/src/`

Separate:

- Routes.
- Authentication middleware.
- Validation.
- Database operations.
- Business services.
- Security utilities.
- Shared types.

Routes should not contain large amounts of duplicated business logic.

Use services for reusable operations.

## 7. Cloud Database Organization

Keep SQL migrations inside:

`database/migrations/`

Use ordered migration filenames.

Example:

- 0001_initial.sql
- 0002_indexes.sql
- 0003_group_features.sql

Never modify an already-applied production migration without an appropriate new migration.

Keep D1 tables limited to the data approved in tech.md.

## 8. Shared Code

Use `packages/shared/` for types and validation schemas that genuinely need to be shared by frontend and backend.

Avoid importing frontend-only modules into the backend.

Avoid sharing browser-specific code with Cloudflare Workers.

## 9. Testing Organization

Use:

`tests/unit/` for calculations and isolated functions.

`tests/integration/` for database and API integration.

`tests/e2e/` for real user workflows.

Keep test names descriptive.

Each important feature should have tests for normal behavior and relevant edge cases.

## 10. Documentation

Maintain:

- README.md — Complete project overview and setup.
- DEVELOPMENT_PLAN.md — Implementation phases.
- DEVELOPMENT_STATUS.md — Actual progress and test results.
- ARCHITECTURE.md — System architecture.
- DEPLOYMENT.md — Deployment instructions.
- AGENTS.md — Development agent instructions.

Update documentation when important technical decisions change.

## 11. Code Organization Rules

- Use meaningful filenames.
- Use consistent naming conventions.
- Avoid unnecessary nesting.
- Keep components reasonably small.
- Prefer reusable functions.
- Avoid circular dependencies.
- Keep UI and business logic separate.
- Avoid duplicated code.
- Use explicit TypeScript types.
- Do not introduce unnecessary abstractions.

## 12. Deployment Compatibility

The frontend must remain compatible with the chosen Cloudflare hosting approach.

Before finalizing the Next.js deployment configuration, verify current Cloudflare support and select the appropriate supported adapter or runtime.

Do not silently replace the agreed hosting architecture.

Document any required changes and their reasons.

## 13. Architecture Protection

Never violate the privacy boundary between local and cloud data.

Never move private IndexedDB records into D1 without explicit approval.

Never allow public APIs to return private account or study information.

Maintain a clear separation between:

- Personal study data.
- Shared leaderboard statistics.
- Authentication information.
