# AGENTS.md — Development Agent Instructions

## Rules

1. Follow the steering documents in `.kiro/steering/` (product, tech, structure) and the spec in `.kiro/specs/studyquest-app/`. Where they disagree with `docs/`, `docs/` is right: hosting and password handling changed after the spec was written.
2. **Privacy boundary is absolute:** study sessions, subjects, topics, notes, checkpoints, exams, preferences and detailed analytics never leave IndexedDB. D1 holds only the approved shared tables. Never create a cloud table or upload path for private records.
3. Strict TypeScript, no `any` in committed code.
4. Parameterized SQL only for D1; Zod validation on every API request; never trust client-submitted XP or streaks.
5. Never report a test as passed unless it was actually executed.
6. Never commit credentials; secrets live in Cloudflare secret config. No deployment or paid infrastructure without explicit user approval.
7. Only implement the current task; do not pre-implement later tasks.
8. Update `docs/DEVELOPMENT_STATUS.md` when completing tasks with actual verification results.
9. Do not modify already-applied D1 migrations; add new ordered migration files instead.
10. Keep calculations in pure, independently testable modules under `apps/web/src/lib/calculations/` (or shared where the server also needs them).
