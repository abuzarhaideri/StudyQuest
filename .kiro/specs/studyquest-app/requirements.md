# Requirements Document

## Introduction

StudyQuest is a full-stack, installable study tracking and productivity PWA for students and friends. It records study sessions locally, organizes subjects and topics, maintains streaks, prepares students for exams, and adds friendly competition through XP, leaderboards and study groups.

The application is **local-first**: all personal study data (sessions, subjects, topics, notes, checkpoints, exams, preferences, detailed analytics) lives exclusively in IndexedDB on the user's device. Cloudflare D1 stores only: user accounts, **authentication session records** (login sessions, distinct from study sessions), friendships, groups, memberships, and minimal daily leaderboard summaries. No personal study session record is ever uploaded. Nothing private is ever uploaded by default.

This document specifies the complete application: functional requirements per module, non-functional requirements, user flows, data boundaries, error handling, offline behavior, security and privacy requirements, and testing requirements. It drives a subsequent technical design and an independently verifiable task list. No application code is written in this phase.

### Confirmed Product Decisions

1. Qualifying study days are computed in the **user's local device timezone**, with timezone-aware date storage.
2. The app is usable fully without an account (local mode); accounts are required only for leaderboards, groups and cloud identity.
3. XP and streaks for leaderboards are computed **server-side**: the client submits only the local calendar date, timezone identifier and total study minutes; the server validates the payload and calculates XP and streaks independently. Client XP or streak totals are never authoritative. Leaderboard study statistics are explicitly self-reported.
4. Manual study session entry is supported alongside the focus timer.
5. Analytics reports export as locally generated CSV downloads.
6. Exams are user-created with dates and shown on the dashboard; browser notifications are out of scope for v1.

## Glossary

| Term                   | Definition                                                                                                                                                                                                        |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| StudyQuest             | The application defined by this specification.                                                                                                                                                                    |
| Study session          | A recorded period of study with a start time, duration and optional subject/topic link, stored in IndexedDB. Never uploaded.                                                                                      |
| Authentication session | A login session record (hashed token, expiry) in D1. Distinct from a study session.                                                                                                                               |
| Qualifying day         | A local calendar day (user's timezone) with at least 360 study minutes.                                                                                                                                           |
| XP                     | Experience points. 10 XP per qualifying day, plus a repeating 50 XP bonus per 7 consecutive qualifying days.                                                                                                      |
| Streak                 | A run of consecutive qualifying days, computed from complete local session history.                                                                                                                               |
| Focus timer            | A timestamp-based countdown (30/45/60/90 minutes) that logs exactly one study session on completion.                                                                                                              |
| Checkpoint             | One of four independent topic progress flags: Early-bird, Intermediate, Revision done, Pro.                                                                                                                       |
| Local database         | IndexedDB managed with Dexie.js on the user's device; exclusive home of all personal study data.                                                                                                                  |
| Cloud database         | Cloudflare D1, holding only user accounts, authentication sessions, friendships, groups, memberships, daily summaries and the XP ledger.                                                                          |
| Daily summary          | Minimal self-reported per-day record (local calendar date, timezone identifier, total study minutes) submitted to D1 when the user is authenticated; XP and streak are computed by the server from these minutes. |
| Leaderboard            | Ranked list of public profiles (display name, username, XP, current streak).                                                                                                                                      |
| Join code              | Short code allowing a user to join a study group.                                                                                                                                                                 |
| Offline mode           | Device without network; all local study features must remain usable.                                                                                                                                              |
| PWA                    | Progressive Web App: manifest, service worker, offline fallback, installability.                                                                                                                                  |

## Requirements

### Requirement 1: Authentication and User Profiles

**User Story:** As a student, I want to register with a unique username, log in securely and manage my display name, so that I can appear on leaderboards and join groups while keeping my study data private on my device.

#### Acceptance Criteria

- 1.1 THE StudyQuest API SHALL require a unique username and a display name at registration.
- 1.2 IF the username already exists in D1, THEN THE StudyQuest API SHALL reject registration with a specific validation error.
- 1.3 THE StudyQuest backend SHALL store only a strong password hash (bcrypt or Argon2-caliber), never plaintext passwords.
- 1.4 WHEN a user logs in with valid credentials, THE StudyQuest API SHALL create a session with a cryptographically secure random token, set an HttpOnly session cookie, and store only a hashed token in D1.
- 1.5 IF login credentials are invalid, THEN THE StudyQuest API SHALL return a generic authentication failure without revealing whether the username exists.
- 1.6 WHEN a user logs out, THE StudyQuest API SHALL invalidate the session record in D1 and clear the session cookie.
- 1.7 WHEN a user updates their display name, THE StudyQuest API SHALL persist the change to D1 and subsequent leaderboard responses SHALL show the new display name.
- 1.8 IF a user is not authenticated, THEN THE StudyQuest API SHALL reject state-changing account requests with HTTP 401.
- 1.9 THE StudyQuest web app SHALL remain fully functional in local mode without any account, with account signup offered only for leaderboard and group features.
- 1.10 WHEN a user deletes their account, THE StudyQuest API SHALL remove the account, authentication session records, friendships, memberships and leaderboard summaries from D1, and the web app SHALL retain or offer to purge local data independently.

### Requirement 2: Dashboard and Study Statistics

**User Story:** As a student, I want a dashboard showing today's study time, my current streak, XP, weekly totals and upcoming exams, so that I can see my progress at a glance.

#### Acceptance Criteria

- 2.1 WHEN the dashboard loads, THE StudyQuest web app SHALL display today's total study minutes, progress toward the 360-minute qualifying threshold, current streak, total XP and the next upcoming exam.
- 2.2 WHEN the dashboard loads, THE StudyQuest web app SHALL display study minutes for each of the last 7 local days.
- 2.3 IF there are no study sessions yet, THEN THE StudyQuest web app SHALL show a meaningful empty state explaining how to start studying.
- 2.4 WHILE study data is loading from IndexedDB, THE StudyQuest web app SHALL show loading states and SHALL NOT flash empty or zero values as final.
- 2.5 IF IndexedDB is unavailable or errors, THEN THE StudyQuest web app SHALL show an error state with a retry action and SHALL NOT crash.
- 2.6 THE StudyQuest web app SHALL recompute all dashboard statistics from the local session history, not from cached aggregates alone.

### Requirement 3: Study Session Tracking

**User Story:** As a student, I want to record study sessions (manually or via the focus timer) with a subject and topic, so that my totals, streaks and analytics stay accurate.

#### Acceptance Criteria

- 3.1 WHEN a user creates a manual session, THE StudyQuest web app SHALL validate start time, duration, subject and topic and store the session in IndexedDB.
- 3.2 IF a manual session has a non-positive duration or an end time in the future, THEN THE StudyQuest web app SHALL reject it with a clear validation message.
- 3.3 WHEN a session is saved, THE StudyQuest web app SHALL assign it to the correct local calendar day using the timezone that was active at the session's start time, and SHALL store that day key and timezone identifier immutably with the session.
- 3.4 WHEN a user edits or deletes a session, THE StudyQuest web app SHALL update IndexedDB and all dependent statistics (daily totals, streak, XP, analytics) SHALL be recalculated.
- 3.5 THE StudyQuest web app SHALL list sessions with date, duration and subject, filterable by date range and subject.
- 3.6 IF any session write fails, THEN THE StudyQuest web app SHALL surface the error to the user and SHALL NOT leave the local database in a partially updated state for that operation.
- 3.7 IF a user records more than 1440 minutes in one local day, THEN THE StudyQuest web app SHALL accept the sessions but SHALL flag the day for review in analytics (data sanity indicator).
- 3.8 WHEN a user creates or edits a manual session, THE StudyQuest web app SHALL check it for time overlap against all other stored sessions of the same user and SHALL reject the save, with a message identifying the conflicting session, IF the new interval overlaps an existing one.
- 3.9 IF an overlap is detected between an incoming focus-timer session and an existing session (for example a manual session entered during the same interval), THEN THE StudyQuest web app SHALL warn the user before the timer session is saved and SHALL let the user keep or discard the overlapping timer session.
- 3.10 THE StudyQuest calculation modules SHALL compute daily totals, qualifying days, XP and analytics from de-duplicated study time, merging overlapping session intervals so that no minute is counted twice, IF overlapping intervals exist in the stored history despite 3.8 and 3.9.
- 3.11 WHEN the user's device timezone changes, THE StudyQuest web app SHALL preserve the original local-date attribution of previously recorded sessions and SHALL apply the new timezone only to sessions started after the change.
- 3.12 WHEN the device timezone changes mid-day, THEN THE StudyQuest web app SHALL attribute each session to exactly one local calendar day (its recorded day key) so that no session, and no study minute, can count toward two qualifying days.

### Requirement 4: Subject and Topic Management

**User Story:** As a student, I want to organize subjects, each containing topics with notes and four independent checkpoints, so that I can track syllabus progress per topic.

#### Acceptance Criteria

- 4.1 WHEN a user creates a subject, THE StudyQuest web app SHALL store name, optional color and created date in IndexedDB.
- 4.2 IF a subject name is empty or duplicates an existing subject name, THEN THE StudyQuest web app SHALL reject creation with a validation message.
- 4.3 WHEN a user deletes a subject, THE StudyQuest web app SHALL require explicit confirmation naming the subject, and SHALL apply the following deletion policy: historical study sessions are always preserved; the sessions' subject and topic references are set to null and a snapshot of the subject and topic names is stored on each affected session so history remains readable; and the subject and its topics are deleted from IndexedDB.
- 4.4 WHEN a user creates a topic within a subject, THE StudyQuest web app SHALL store the topic with an optional note and four independent checkpoint flags, all initially unset.
- 4.5 THE StudyQuest web app SHALL allow toggling each of the four checkpoints (Early-bird, Intermediate, Revision done, Pro) completely independently of the other three.
- 4.6 WHEN any checkpoint is toggled, THE StudyQuest web app SHALL persist the change to IndexedDB immediately and subject progress SHALL reflect checkpoint completion ratios.
- 4.7 WHEN a user edits a topic note, THE StudyQuest web app SHALL persist the note locally in IndexedDB and never transmit it to the cloud.
- 4.8 THE StudyQuest web app SHALL show per-subject progress as the proportion of topics with each checkpoint and an overall topic completion measure.
- 4.9 WHEN a user deletes a single topic, THE StudyQuest web app SHALL require confirmation, detach the topic's sessions (preserved with a name snapshot per 4.3) and keep the subject and its other topics intact.
- 4.10 IF a session's subject or topic has been deleted, THEN THE StudyQuest web app SHALL display the session with its snapshot names (marked as detached) and daily totals, streaks, XP and analytics SHALL remain computable without broken references.

### Requirement 5: Focus Timer

**User Story:** As a student, I want a 30/45/60/90-minute focus timer that survives refreshes and background tabs, and automatically logs one study session on completion.

#### Acceptance Criteria

- 5.1 WHEN a user selects a preset (30, 45, 60 or 90 minutes) and starts the timer, THE StudyQuest web app SHALL compute the countdown from a stored target end timestamp, not from an interval counter.
- 5.2 WHEN the timer is paused, THE StudyQuest web app SHALL record the paused-at timestamp and SHALL extend the target end time on resume so that the remaining duration is preserved.
- 5.3 WHEN the timer is reset, THE StudyQuest web app SHALL discard the run and SHALL NOT create a study session.
- 5.4 WHEN the page is reloaded or the tab is backgrounded, THE StudyQuest web app SHALL restore the running timer state from persisted timestamps and continue accurately.
- 5.5 WHEN the timer completes, THE StudyQuest web app SHALL create exactly one study session with the selected duration, linked to the chosen subject and topic if provided.
- 5.6 IF the browser was closed before completion and reopened after the target end time, THEN THE StudyQuest web app SHALL treat the timer as completed and create exactly one study session.
- 5.7 THE StudyQuest web app SHALL prevent duplicate session creation for a single timer run even if the completion event fires multiple times.
- 5.8 WHEN a completed timer is dismissed, THE StudyQuest web app SHALL return the timer to the preset selection state.

### Requirement 6: Exam Management

**User Story:** As a student, I want to create exams with subject, date and notes, and see countdowns, so that I can plan revision.

#### Acceptance Criteria

- 6.1 WHEN a user creates an exam, THE StudyQuest web app SHALL validate title, subject and future date and store the exam in IndexedDB.
- 6.2 IF an exam date is in the past or invalid, THEN THE StudyQuest web app SHALL reject creation with a validation message.
- 6.3 WHEN a user edits or deletes an exam, THE StudyQuest web app SHALL update IndexedDB and the dashboard upcoming-exam display immediately.
- 6.4 WHEN an exam date arrives, THE StudyQuest web app SHALL move the exam to a "past/recent" state rather than deleting it.
- 6.5 THE StudyQuest web app SHALL display days remaining for each future exam computed with date-fns in the user's local timezone.
- 6.6 All exam data SHALL remain in IndexedDB and never be uploaded to D1.

### Requirement 7: Personal Analytics and Report Exports

**User Story:** As a student, I want charts of study time by day, week, subject and checkpoint progress, plus CSV export, so that I can review and keep my study data.

#### Acceptance Criteria

- 7.1 WHEN a user opens analytics, THE StudyQuest web app SHALL render daily and weekly study-minute charts (Recharts) for selectable date ranges from local data.
- 7.2 WHEN a user opens analytics, THE StudyQuest web app SHALL render study minutes per subject and per-topic checkpoint completion.
- 7.3 WHEN a user requests a CSV export, THE StudyQuest web app SHALL generate the CSV entirely in the browser from IndexedDB and download it as a file.
- 7.4 THE CSV export SHALL include sessions (date, duration, subject, topic), daily totals, qualifying-day flags and exam data, in a documented column format.
- 7.5 IF there is no data for the selected range, THEN THE StudyQuest web app SHALL show an empty state instead of a broken or blank chart.
- 7.6 THE StudyQuest web app SHALL support light and dark themes for all charts with readable typography in both.
- 7.7 All analytics computation SHALL be derived from the local session history and no analytics query SHALL require network access.

### Requirement 8: XP and Streak Gamification

**User Story:** As a student, I want XP for qualifying days and bonus XP for weekly streak milestones, so that consistent studying is rewarded.

#### Acceptance Criteria

- 8.1 THE StudyQuest calculation modules SHALL define a qualifying day as at least 360 study minutes within one local calendar day in the user's timezone.
- 8.2 WHEN a day reaches 360 minutes, THE StudyQuest web app SHALL award 10 XP for that day.
- 8.3 WHEN 7 consecutive qualifying days are reached, THE StudyQuest web app SHALL award an additional 50 XP, and the bonus SHALL repeat at every 7-day milestone (14, 21, 28...).
- 8.4 WHEN a non-qualifying day occurs, THE StudyQuest web app SHALL reset the current streak to zero at the start of the next day.
- 8.5 THE StudyQuest web app SHALL compute the longest historical streak from the full session history, never derived from the current streak alone.
- 8.6 WHEN a user is authenticated, THE StudyQuest web app SHALL submit a minimal daily summary containing only the local calendar date, the timezone identifier used for that date, and the total study minutes for that local date; no other fields SHALL be submitted.
- 8.7 WHEN a daily summary is received, THE StudyQuest API SHALL validate the payload (ISO local date, valid IANA timezone identifier, minutes within 0–1440) and SHALL compute the qualifying-day result, XP and streak contributions independently from the submitted minutes, never accepting a client-submitted XP or streak total.
- 8.8 WHEN a corrected daily summary replaces a previous submission for the same (user, local date), THEN THE StudyQuest API SHALL replace the stored minutes with the newly submitted value (last submission wins), recompute the user's server-side XP and streak projection from the full set of stored daily summaries, and adjust the XP ledger by the difference so that corrected totals (including corrections downward) are reflected.
- 8.9 IF the same daily summary for a (user, local date) is submitted more than once, THEN THE StudyQuest API SHALL treat repeated submissions as idempotent and SHALL NOT award duplicate XP for the same day.
- 8.10 THE StudyQuest API SHALL reject daily summaries with minutes greater than 1440 for a single local date, and SHALL apply per-user daily submission limits (no more than 20 summary submissions per UTC day) and per-IP rate limiting on the summary endpoint.
- 8.11 WHEN the leaderboard is displayed, THE StudyQuest API SHALL provide each user's XP and current streak from the D1 daily summaries, and THE StudyQuest web app SHALL label leaderboard study statistics as self-reported.
- 8.12 THE StudyQuest calculation modules SHALL be pure, timezone-aware functions independently testable in Vitest without a browser.
- 8.13 WHEN a user's timezone identifier changes between daily summaries, THEN THE StudyQuest API SHALL identify each summary by the submitted local date and the timezone identifier recorded with it, and SHALL NOT merge or double-count local dates that represent the same UTC instant across different timezones.

### Requirement 9: Friends and Global Leaderboards

**User Story:** As a student, I want to compare XP and streaks with friends and globally, so that competition motivates me.

#### Acceptance Criteria

- 9.1 WHEN an authenticated user opens the global leaderboard, THE StudyQuest API SHALL return ranked users with display name, username, XP and current streak only, and THE StudyQuest web app SHALL present these study statistics as self-reported.
- 9.2 WHEN an authenticated user opens the friends leaderboard, THE StudyQuest API SHALL return the same public fields restricted to accepted friends.
- 9.3 THE leaderboard APIs SHALL NOT expose email, password data, session tokens, study sessions, subjects, notes or analytics.
- 9.4 IF an unauthenticated user opens a leaderboard, THEN THE StudyQuest web app SHALL prompt login instead of showing data.
- 9.5 WHEN two users have equal XP, THEN THE StudyQuest API SHALL break ties deterministically (longer streak first, then earlier username alphabetically).
- 9.6 WHEN a user searches for another user by exact username, THE StudyQuest API SHALL support friend requests, and WHEN the other user accepts, THE friendship SHALL be stored in D1.
- 9.7 WHEN a friend request is declined or a friend is removed, THE StudyQuest API SHALL update D1 and both users' friends leaderboards SHALL reflect the change on next load.
- 9.8 THE StudyQuest API SHALL apply rate limiting to leaderboard and friend endpoints.

### Requirement 10: Study Groups and Join Codes

**User Story:** As a student, I want to create groups and invite friends with join codes, so that we can compete inside our circle.

#### Acceptance Criteria

- 10.1 WHEN an authenticated user creates a group, THE StudyQuest API SHALL store the group with a name, owner and a unique, hard-to-guess join code in D1.
- 10.2 WHEN a user submits a valid join code, THE StudyQuest API SHALL add the user as a member and return the group with its member list (public fields only).
- 10.3 IF a join code is invalid or expired, THEN THE StudyQuest API SHALL return a specific error and SHALL NOT reveal group information.
- 10.4 WHEN a member opens the group leaderboard, THE StudyQuest API SHALL rank members by XP and current streak using public fields only.
- 10.5 WHEN the owner removes a member or deletes the group, THE StudyQuest API SHALL update D1, and removed members SHALL lose access immediately.
- 10.6 IF a user attempts to create or join a group while unauthenticated, THEN THE StudyQuest API SHALL reject with HTTP 401.
- 10.7 THE StudyQuest API SHALL apply rate limiting to join-code attempts to prevent code guessing.

### Requirement 11: Settings and Theme Management

**User Story:** As a student, I want to configure theme, defaults and preferences locally, so that the app feels mine and works the way I study.

#### Acceptance Criteria

- 11.1 WHEN a user selects light, dark or system theme, THE StudyQuest web app SHALL persist the choice in IndexedDB preferences and apply it on next launch.
- 11.2 WHEN the system theme changes while the setting is "system", THE StudyQuest web app SHALL update the UI without a reload.
- 11.3 THE StudyQuest web app SHALL provide settings for default focus-timer duration, data export and local data deletion.
- 11.4 WHEN a user triggers local data deletion, THE StudyQuest web app SHALL require confirmation, delete the chosen local data from IndexedDB and leave the cloud account untouched.
- 11.5 THE StudyQuest web app SHALL provide a sign-out action that clears the session cookie and returns the app to local mode with local data intact.
- 11.6 All preferences SHALL remain in IndexedDB and never be uploaded.

### Requirement 12: PWA Installation and Offline Functionality

**User Story:** As a student, I want to install StudyQuest and use all study features offline, so that it works like a native app anywhere.

#### Acceptance Criteria

- 12.1 THE StudyQuest web app SHALL include a valid web app manifest with icons and installability metadata.
- 12.2 THE StudyQuest web app SHALL register a service worker that caches the app shell and static assets with appropriate cache versioning.
- 12.3 WHEN the device is offline, THE StudyQuest web app SHALL allow session tracking, timer, subjects, topics, exams, analytics and settings to function fully.
- 12.4 WHEN the device is offline, THEN THE StudyQuest web app SHALL show a connectivity indicator and disable or queue cloud features (leaderboards, groups) gracefully.
- 12.5 THE StudyQuest service worker SHALL serve an offline fallback page for uncached navigations.
- 12.6 WHEN a new version is available, THE StudyQuest web app SHALL activate the updated service worker safely and prompt the user to refresh, without losing in-flight local data.
- 12.7 THE service worker SHALL NOT cache authenticated API responses or private data in shared caches.
- 12.8 WHEN connectivity returns, THE StudyQuest web app SHALL resume syncing daily summaries for authenticated users.

### Requirement 13: Non-Functional Requirements

**User Story:** As a student, I want a fast, secure, reliable and accessible app, so that I can trust it with my study record.

#### Acceptance Criteria

- 13.1 THE StudyQuest web app SHALL complete local interactions (session save, checkpoint toggle, dashboard refresh) within 300 ms on mid-range hardware.
- 13.2 THE StudyQuest frontend SHALL use strict TypeScript with no `any` types in committed code.
- 13.3 THE StudyQuest API SHALL validate every request with Zod schemas and reject invalid payloads with 400 and field-level errors.
- 13.4 THE StudyQuest API SHALL use parameterized SQL exclusively for D1 access.
- 13.5 THE StudyQuest API SHALL enforce rate limits on authentication, join-code, leaderboard and daily-summary endpoints.
- 13.6 THE StudyQuest API SHALL implement CSRF protection for state-changing cookie-authenticated requests.
- 13.7 THE StudyQuest web app SHALL meet WCAG 2.1 AA contrast and keyboard operability for all interactive elements.
- 13.8 THE StudyQuest web app SHALL be responsive with layouts working from 360 px mobile to desktop.
- 13.9 THE StudyQuest build SHALL produce a production build of frontend and Workers without errors.
- 13.10 THE StudyQuest app SHALL never log secrets, session tokens or private study data to the console or error trackers.
- 13.11 THE StudyQuest documentation SHALL include README, DEVELOPMENT_PLAN, DEVELOPMENT_STATUS, ARCHITECTURE and DEPLOYMENT documents kept current with major decisions.

### Requirement 14: Privacy and Data Boundary

**User Story:** As a student, I want my study records to stay on my device, so that only what I opt into ever reaches the cloud.

#### Acceptance Criteria

- 14.1 THE StudyQuest system SHALL store study sessions, subjects, topics, notes, checkpoints, exams, detailed analytics and preferences exclusively in IndexedDB, with no cloud copy.
- 14.2 THE StudyQuest D1 schema SHALL be limited to exactly these permitted tables: `users` (id, unique username, display name, password hash), `auth_sessions` (hashed authentication session tokens, distinct from study session records), `friendships`, `groups`, `group_members`, `daily_summaries` (local date, timezone identifier, total minutes) and `xp_ledger`; no table for study sessions, subjects, topics, notes, checkpoints, exams, preferences or detailed analytics SHALL exist in D1.
- 14.3 WHEN a user is authenticated, THE StudyQuest web app SHALL submit only the minimal daily summary defined in 8.6 (local date, timezone identifier, total minutes), and never individual sessions, notes, subjects, topics, exams or detailed analytics.
- 14.4 IF any code path attempts to upload private record types to D1, THEN the design and review process SHALL treat it as a boundary violation to be blocked.
- 14.5 THE StudyQuest public APIs SHALL return only public fields (display name, username, XP, current streak) for other users.
- 14.6 WHEN a user requests account deletion, THE StudyQuest API SHALL delete all cloud data for that user within a bounded, documented time.
- 14.7 THE StudyQuest API SHALL never accept client-submitted XP or streak totals as authoritative; server-side XP SHALL always be calculated by the server from validated daily-summary minutes, and leaderboard statistics derived from them SHALL be treated as self-reported.

### Requirement 15: Error Handling and Offline Behavior

**User Story:** As a student, I want predictable errors and offline behavior, so that I never lose data or get stuck.

#### Acceptance Criteria

- 15.1 WHEN any API call fails, THE StudyQuest web app SHALL show a user-actionable error with retry, using one consistent error model (typed error codes).
- 15.2 WHEN an API request is unauthenticated, THE StudyQuest web app SHALL redirect cloud-gated UI to login rather than showing a dead error.
- 15.3 IF the session cookie expires, THEN THE StudyQuest web app SHALL transition to local mode, keep local data fully usable and prompt re-login only for cloud features.
- 15.4 WHEN a sync of a daily summary fails due to network, THEN THE StudyQuest web app SHALL queue the summary locally (keyed by user and local date) and retry on connectivity, without duplicating records or XP on D1 (idempotency per user and local date).
- 15.5 IF IndexedDB quota is exceeded or the database is corrupted, THEN THE StudyQuest web app SHALL notify the user with recovery guidance and preserve already-persisted data where possible.
- 15.6 WHEN the timer state on disk is inconsistent (corrupted), THEN THE StudyQuest web app SHALL discard it and start fresh rather than producing a bogus session.

### Requirement 16: Automated Testing Requirements

**User Story:** As the developer, I want comprehensive automated tests, so that calculations, data, privacy boundaries and flows are provably correct.

#### Acceptance Criteria

- 16.1 THE StudyQuest test suite SHALL include Vitest unit tests for study-hour, qualifying-day, XP, streak (including longest-streak), focus-timer completion, session-overlap de-duplication and timezone-change day-attribution calculations.
- 16.2 THE StudyQuest test suite SHALL include unit/integration tests for IndexedDB CRUD, subject/topic deletion policy (session preservation and name snapshots), and Dexie migrations (via fake-indexeddb or equivalent).
- 16.3 THE StudyQuest test suite SHALL include API tests for authentication, group membership, leaderboard privacy, daily-summary validation, submission limits and idempotency, and corrected-summary replacement with XP/streak recomputation.
- 16.4 THE StudyQuest test suite SHALL include Playwright e2e tests for: study session logging, focus timer completing to one session, checkpoint toggling, offline dashboard use, and login-to-leaderboard flow.
- 16.5 THE StudyQuest test suite SHALL include property-based tests for the calculation invariants defined in the design document.
- 16.6 THE project SHALL pass lint, TypeScript checks, unit tests, integration tests and production builds in CI before release.
- 16.7 No test SHALL be reported as passed unless actually executed.

### User Flows (Normative Summary)

1. **First run (local mode):** Install/open app → empty dashboard → create subject → create topic → run focus timer → timer completes → one session logged → day total updates → qualifying/XP logic applies.
2. **Signup for competition:** Settings → register → cookie session → daily summaries sync → global/friends leaderboard visible.
3. **Group flow:** Create group → share join code → friend joins → group leaderboard.
4. **Exam prep:** Create exam → dashboard countdown → track topic checkpoints → analytics export CSV.

### Assumptions and Open Items

- Assumption: single-user-per-device local mode; one device's local data is not merged across devices in v1.
- Assumption: friend requests are username-exact search; no contact import.
- Assumption: join codes do not expire in v1 (revocation by owner instead).
- Open item: cross-device local data sync is explicitly out of scope for v1 and would need a design review of the privacy boundary first.
