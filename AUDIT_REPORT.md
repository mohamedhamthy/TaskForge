# TaskForge whole-workspace audit

## Executive summary

The workspace contains a React/Vite frontend and an Express/Mongoose API, with MongoDB persistence and Socket.IO updates. I inventoried the frontend and backend source, routes, models, configuration, dependency manifests, documentation, CI, and tests. The original inventory counted 53 router handlers plus two health endpoints (55 HTTP endpoints); subsequent remediation added/adjusted routes.

**Current outcome:** The findings below preserve the original audit as a historical baseline. Later user-directed changes removed mandatory email verification and added per-user onboarding persistence; those changes supersede older statements about verification. The current cleanup, test evidence, and release status are recorded in the final follow-up section.

The counts below group functionality into 20 feature areas. “Working” means the backend behavior was exercised by automated tests; it does not mean the complete browser workflow was end-to-end tested.

| Status | Count | Meaning |
| --- | ---: | --- |
| Working (test-backed backend behavior) | 7 | Core API flows passed the integration test |
| Partially working | 6 | Basic behavior exists, with a specific limitation or unverified UI path |
| Broken/incomplete | 6 | A defect or missing user-facing behavior was found |
| Not verified | 1 | No adequate automated or manual coverage was available |
| **Total feature areas identified** | **20** | Defined in the feature matrix below |

### Original severity summary (before remediation)

- **Critical application vulnerabilities confirmed:** 0.
- **High:** 2 findings: the reproduced review-authorization flaw and dependency advisories reported by `npm audit` (including a critical advisory in development dependencies).
- **Medium:** 14 findings.
- **Low:** 2 findings.

The critical dependency advisory is not counted as a confirmed production vulnerability: it is in the development toolchain, and no exposed production path was identified. Dependency advisory reachability still needs to be checked against the exact affected package paths and deployment setup.

## Architecture and workflows

| Area | Implementation |
| --- | --- |
| Frontend | React 19, Vite, Tailwind CSS, Zustand, date-fns, Lucide React, Socket.IO client |
| API | Node.js/Express 5, Zod request validation, JWT authentication, bcryptjs password hashes |
| Persistence | MongoDB/Mongoose; Docker Compose supports local MongoDB |
| Realtime | Socket.IO with authenticated and authorized team/project/task rooms |
| Optional integration | SMTP invitation delivery; invitation links can also be shared manually |
| CI | Node 24, MongoDB service, backend integration test, frontend lint, frontend build |
| Test coverage | Backend integration test plus local TaskForge Playwright suites; CI now runs the browser suite |

Main workflows mapped: account registration and login; workspace creation and membership/roles; workspace invitations; project creation and project-member/lead assignment; task creation, assignment, scheduling, and review; comments and activity; notifications; workspace team management; calendar, board, and list views; profile/settings and search.

### Original feature status matrix (before remediation)

| Feature area | Status | Evidence / limitation |
| --- | --- | --- |
| Registration, login, password change, logout | Working | Covered by the backend integration test |
| Workspace isolation | Working | Cross-user/workspace API isolation is tested |
| Workspace invitation lifecycle | Working | Acceptance, revocation, and expiry are tested |
| Basic project creation/listing and workspace scoping | Working | Backend behavior tested; not a full browser workflow |
| Basic task CRUD and permissions | Working | Backend integration coverage; frontend state defect is listed below |
| Basic comments and visibility | Working | Backend integration coverage |
| Socket authentication and room isolation | Working | Covered by backend integration checks |
| Workspace member role lifecycle | Partially working | Role changes exist, but demotion does not clear project-lead references |
| Project-member access control | Broken/incomplete | `Project.members` is maintained but not used to authorize project access |
| Task review authorization | Broken | A demoted project lead can retain review authority |
| Multi-project task list after task creation | Broken | Creating a task replaces workspace-wide task state with one project's tasks |
| Realtime task/comment updates | Partially working | Only the first project is joined; comment events reload tasks, not open comments |
| Notifications and activity | Partially working | API/UI exist; full browser workflow is unverified and activity query scaling needs attention |
| Workspace team management | Partially working | Modal supports admin actions, but its only entry point is hidden from owners/admins |
| Month/week calendar and scheduling | Partially working | Scheduling exists; agenda does not follow the selected date range |
| Calendar agenda range | Broken | Agenda shows all scheduled tasks when navigating periods |
| Board/list switch | Broken | Buttons have no handlers |
| Sidebar project navigation | Broken | Project buttons have no selection/navigation handler |
| Project/task editing and deletion UI | Partially working | Backend capabilities are not consistently surfaced in the frontend |
| Search, profile/settings, responsive/accessibility behavior | Not verified | No TaskForge browser suite or comprehensive manual device/keyboard run |

## Validation performed (historical snapshot)

These results belong to the earlier security/remediation audit. They are not results of the current cleanup; the latest validation and limitations are recorded in the final follow-up section below.

| Check | Result |
| --- | --- |
| Node runtime | **Node v24.23.0** used for Node/npm validation commands |
| Backend and frontend `npm ci` | **Passed** in both projects from their lockfiles |
| Backend `npm test` | **Passed** — 1 integration test, 1 passed, 0 failed |
| Frontend `npm run lint` | **Passed** |
| Frontend `npm run build` | **Passed** with the configured API URL |
| Backend `npm audit` / `npm audit --omit=dev` | **0 vulnerabilities** in both modes |
| Frontend `npm audit` / `npm audit --omit=dev` | **0 vulnerabilities** in both modes |
| TaskForge Playwright suite | **12 passed** (Chromium desktop and mobile-Chrome project), 0 failed |
| `git diff --check` | **Passed**; Git only reported line-ending conversion warnings |
| Activity query profiling | **Passed** on a temporary 2,500-entry dataset; see PERF-02 below |

The final backend test was rerun by itself after an initial concurrent run exceeded the test's 30-second timeout while the Playwright suite was consuming resources. The isolated rerun passed, as did a second run after clean installs. Browser checks cover key desktop/mobile flows, not every UI state. Real production SMTP delivery, tablet and assistive-technology testing, and production infrastructure behavior were not available and are not claimed as tested.

## Findings

### SEC-01 — High: Demoted project lead can still review an assigned task

- **Location:** [`teams.js:323`](backend/src/routes/teams.js#L323), [`projects.js:139`](backend/src/routes/projects.js#L139), [`tasks.js:540`](backend/src/routes/tasks.js#L540), [`tasks.js:604`](backend/src/routes/tasks.js#L604).
- **Problem:** A user demoted from workspace `TEAM_LEAD` can still approve a task or request changes if they remain assigned to it.
- **Root cause:** Demotion clears workspace-team lead fields but leaves the user in `Project.teamLeads`. The review handlers trust that stale array independently of the current workspace role. Task access allows the still-assigned user through to those handlers.
- **Reproduce:** Assign a user as project lead and task assignee; demote them to `MEMBER`; authenticate as that user and call `POST /api/tasks/:taskId/approve-complete` (or `/request-changes`). The request succeeds.
- **Recommended fix:** Make current workspace/project role state the source of truth at review time; remove project-lead references on demotion, and still verify the current lead relationship in the endpoint.
- **Regression test:** Extend the integration test to demote an assigned project lead, then assert both review endpoints return `403` and leave task status/review fields unchanged.

### SEC-02 — Medium: Project membership is not an access boundary

- **Location:** [`membership.js:23`](backend/src/middleware/membership.js#L23), [`projects.js:31`](backend/src/routes/projects.js#L31), [`projects.js:135`](backend/src/routes/projects.js#L135).
- **Problem:** Any workspace member can read a project and its accessible tasks even when they are absent from `Project.members`. The API creates and removes project-member entries, but project access checks only workspace membership.
- **Root cause:** `loadProjectAccess` does not consult the project member list, and project listing returns all projects for a workspace member.
- **Reproduce:** Add two users to one workspace; add only one to a project; request the project and its task list as the other workspace member. They still receive access.
- **Recommended fix:** Decide explicitly whether projects are workspace-wide or member-scoped. If member-scoped, enforce `Project.members` consistently in list, project, task, activity, and Socket.IO authorization. If workspace-wide, remove or relabel the misleading project access controls.
- **Regression test:** Verify a non-member gets `403`/does not see the project, while an invited member and authorized workspace administrators retain their intended access.

### SEC-03 — Medium: Admin-created accounts bypass the password policy

- **Location:** [`teams.js:134`](backend/src/routes/teams.js#L134), [`teams.js:159`](backend/src/routes/teams.js#L159), [`auth.js:11`](backend/src/routes/auth.js#L11), [`User.js:15`](backend/src/models/User.js#L15).
- **Problem:** Workspace owners/admins can create an account with any password of at least eight characters; the account is not marked as requiring a password change. Public registration enforces upper/lowercase, digit, and special-character requirements.
- **Root cause:** The team-member creation schema duplicates a weaker password rule, and `mustChangePassword` defaults to false.
- **Reproduce:** As an owner/admin, create a new workspace member using an eight-character lowercase password; the account can sign in without changing it.
- **Recommended fix:** Reuse the shared password schema and either require the user to set their own password through a verified invitation or set `mustChangePassword` for administrator-created credentials.
- **Regression test:** Assert weak passwords are rejected and temporary credentials cannot access the app without completing the required password-change flow.

### SEC-04 — Medium: Registration does not verify control of the email address

- **Historical finding:** The mandatory verification workflow was subsequently removed at the user's request; it is not an implemented control or a current product requirement.
- **Location:** [`auth.js:18`](backend/src/routes/auth.js#L18), [`auth.js:66`](backend/src/routes/auth.js#L66), [`User.js:4`](backend/src/models/User.js#L4).
- **Problem:** Registration accepts a syntactically valid email and immediately issues an authenticated session; the user schema has no verified-email state. Workspace membership and project invitations use email as the identity lookup.
- **Current disposition:** This remains an accepted identity-trust risk: registration does not establish email ownership, and inviters must ensure that invitation addresses are correct. Password hashing, JWT authentication, and authorization remain in place.
- **Root cause:** Email ownership is not established before the account can be used as an identity in team workflows.
- **Reproduce:** Register using an address not controlled by the registrant. Registration returns a session immediately, and administrators can later add an account by matching that address.
- **Recommended fix:** Add an email-verification flow before allowing email-based invitations or other identity-sensitive actions. If verification is intentionally out of scope, document the trust model and avoid implying that an email address is verified.
- **Regression test:** A newly registered unverified account must not accept email-targeted membership actions until its verification token is confirmed; expired/reused tokens must fail.

### SEC-05 — High: Dependency audit reports vulnerable packages

- **Location:** [`backend/package.json:25`](backend/package.json#L25), [`frontend/package.json:25`](frontend/package.json#L25), [`frontend/package.json:42`](frontend/package.json#L42), and both package lockfiles.
- **Problem:** `npm audit` reported backend high-severity advisories and frontend production advisories. The frontend total also includes one critical and several high-severity development-tool advisories. Reported dependency paths include Socket.IO/Engine.IO and `ws`; the frontend report also includes React Router and Vite-related packages. No exploit was demonstrated.
- **Root cause:** Dependency ranges/lockfiles resolve versions with known published advisories.
- **Reproduce:** Run `npm audit` from both `backend` and `frontend`; compare with `npm audit --omit=dev` to separate production exposure.
- **Recommended fix:** Review each advisory's affected version range and actual runtime path, update to patched compatible versions, regenerate lockfiles, and add an audit check to CI. Do not treat a dev-only advisory as an exposed production vulnerability without confirming reachability.
- **Test case:** Both full and production-only audits should have no unaccepted high/critical advisories; rerun backend tests, frontend lint/build, and verify lockfile reproducibility with `npm ci`.
- **Status:** Remediated and re-audited on 2026-12-03. Both projects now report zero findings in full and production-only audits.
- **Backend versions updated:** `engine.io` 6.6.10 → 6.6.13; `socket.io-adapter` 2.5.8 → 2.5.9; `ws` 8.21.3 → 8.23.1.
- **Frontend versions updated:** `cross-spawn` 7.0.6 → 7.1.2; `brace-expansion` 5.0.9 → 5.1.2; `eslint` 10.10.0 → 10.16.0; `@eslint/config-array` 0.23.5 → 0.23.7; `minimatch` 10.2.6 → 11.0.10; `zod` 4.5.4 → 4.6.7; `react-router` and `react-router-dom` 7.18.3 → 7.18.7; `socket.io-client` 4.8.3 → 4.8.4; `engine.io-client` 6.6.6 → 6.6.8; `source-map-js` 1.2.1 → 1.3.0; `vite` 8.2.2 → 8.4.1; `ws` 8.21.3 → 8.23.1.
- **Compatibility:** Direct dependencies remain within their existing declared major-version ranges. `ws@8.23.1` is pinned through npm overrides because the current `engine.io-client` range still selects vulnerable `ws@8.21.x`; this avoids npm's suggested breaking downgrade of `socket.io-client` to 4.2.0. No application source migration was required. Clean installs, tests, builds, and audits were verified on Node 24.23.0.

### SEC-06 — Medium: Authentication endpoints share a permissive global rate limit

- **Location:** [`server.js:88`](backend/src/server.js#L88), [`auth.js:66`](backend/src/routes/auth.js#L66), [`auth.js:94`](backend/src/routes/auth.js#L94).
- **Problem:** The only visible limiter permits 300 requests per IP per 15 minutes across the app, including login and registration. There is no stricter auth-specific threshold.
- **Root cause:** One global rate-limit policy is applied without a separate sensitive-route policy.
- **Reproduce:** Send repeated invalid login attempts from one client; the shared limit allows a high number before throttling.
- **Recommended fix:** Add a lower, abuse-resistant limit to login and registration (with a deliberate proxy/IP configuration), while retaining an appropriate general API limit and avoiding account-lockout denial of service.
- **Regression test:** Verify the auth threshold returns `429` after the configured number of attempts, resets on schedule, and does not throttle unrelated authenticated API use prematurely.

### BUG-01 — Medium: Creating a task drops other projects from the current task list

- **Location:** [`App.jsx:566`](frontend/src/App.jsx#L566), [`App.jsx:580`](frontend/src/App.jsx#L580), [`App.jsx:582`](frontend/src/App.jsx#L582).
- **Problem:** After task creation, the app fetches only the selected project's tasks and replaces the workspace-wide `tasks` state.
- **Root cause:** Initial workspace loading combines tasks from all projects, while the create handler replaces that combined state with a single-project response.
- **Reproduce:** In a workspace with at least two projects, create a task in either project. Tasks belonging to the other project disappear from the current dashboard until workspace data is reloaded.
- **Recommended fix:** Merge the new project response into the existing workspace task state or reload all project task lists through the same shared loader.
- **Regression test:** Create a task in project B after loading tasks from projects A and B; assert both projects' tasks remain visible and correctly attributed.

### BUG-02 — Medium: Realtime updates cover only the first project and do not refresh comments

- **Location:** [`App.jsx:428`](frontend/src/App.jsx#L428), [`App.jsx:448`](frontend/src/App.jsx#L448), [`App.jsx:465`](frontend/src/App.jsx#L465), [`TaskDetailsModal.jsx:7`](frontend/src/components/TaskDetailsModal.jsx#L7).
- **Problem:** The client joins only the first project's Socket.IO room. A `comment.created` event calls a task-list refresh, not a comment refresh, so an already-open task detail view does not show comments created by another user.
- **Root cause:** One project-scoped subscription is used for a multi-project workspace, and event handlers refresh the wrong state.
- **Reproduce:** Open task details; add a comment from another session. Then repeat in a non-first project. The open comment list remains stale, and later-project events are not subscribed to.
- **Recommended fix:** Subscribe/unsubscribe to each authorized project room as the workspace changes and refresh the relevant task/comment state for each event.
- **Regression test:** With two projects and two sessions, assert task and comment updates appear in the correct open view without a full reload.

### BUG-03 — Low: Board/list controls and sidebar project buttons do nothing

- **Location:** [`App.jsx:1202`](frontend/src/App.jsx#L1202), [`App.jsx:1208`](frontend/src/App.jsx#L1208), [`Sidebar.jsx:97`](frontend/src/components/Sidebar.jsx#L97).
- **Problem:** Board/list buttons have no click handlers, and sidebar project buttons do not select or navigate to a project.
- **Root cause:** The controls are rendered without state transitions or navigation callbacks.
- **Reproduce:** Click Board, List, or a sidebar project. The displayed view/project does not change.
- **Recommended fix:** Wire the controls to explicit view-selection and project-selection state; if those views are not implemented, remove or disable the misleading controls.
- **Regression test:** Browser tests should assert the selected view and project content change after each interaction.

### BUG-04 — Medium: Agenda ignores the selected date range

- **Location:** [`TaskCalendar.jsx:145`](frontend/src/components/calendar/TaskCalendar.jsx#L145), [`TaskCalendar.jsx:156`](frontend/src/components/calendar/TaskCalendar.jsx#L156), [`TaskCalendar.jsx:253`](frontend/src/components/calendar/TaskCalendar.jsx#L253).
- **Problem:** Agenda sorts and displays every scheduled task regardless of the selected month/week. Previous/next navigation changes the date label but not the agenda contents.
- **Root cause:** `agendaTasks` is derived from all scheduled tasks and is not filtered against the current period.
- **Reproduce:** Create scheduled tasks in different months, choose Agenda, and navigate between those months. All tasks remain listed.
- **Recommended fix:** Filter agenda entries to the selected month/week (or define and label Agenda as an all-time view, removing period navigation).
- **Regression test:** Assert only tasks within the selected period are shown, and that changing periods updates the set.

### BUG-05 — Medium: Workspace team-management entry point is hidden from owners/admins

- **Location:** [`App.jsx:1132`](frontend/src/App.jsx#L1132), [`WorkspaceTeamsModal.jsx:23`](frontend/src/components/WorkspaceTeamsModal.jsx#L23), [`WorkspaceTeamsModal.jsx:169`](frontend/src/components/WorkspaceTeamsModal.jsx#L169).
- **Problem:** The menu entry that opens workspace team management is gated on `isTeamLead`. The modal itself exposes create/delete management to `OWNER`/`ADMIN`, but those roles do not see the entry point.
- **Root cause:** Visibility uses the workspace `TEAM_LEAD` role instead of the modal's admin capability.
- **Reproduce:** Sign in as an owner or admin and look for the workspace team-management entry; it is absent. Sign in as a team lead; the entry appears.
- **Recommended fix:** Expose the modal to workspace owners/admins, and keep team-lead access limited to the operations they are allowed to perform.
- **Regression test:** Verify owners/admins can open and create workspace teams; verify regular members cannot access admin-only actions.

### BUG-06 — Medium: Owners/admins cannot use task review controls in the UI

- **Location:** [`App.jsx:1456`](frontend/src/App.jsx#L1456), [`App.jsx:1458`](frontend/src/App.jsx#L1458), [`ReviewWorkflowPanel.jsx:17`](frontend/src/components/ReviewWorkflowPanel.jsx#L17).
- **Problem:** Review/approve controls are rendered only when `isTeamLead` is true, although backend review authorization also permits owners/admins.
- **Root cause:** The UI receives only the team-lead boolean and uses it as the sole reviewer condition.
- **Reproduce:** Sign in as workspace owner/admin, open a task in `REVIEW`, and compare the UI with a team-lead session. The owner/admin has no approve/request-changes controls.
- **Recommended fix:** Pass a reviewer capability derived from the same authorization policy as the API, rather than duplicating a narrower role check.
- **Regression test:** Verify each authorized reviewer role sees controls and can complete review; verify unauthorized users do not.

### BUG-07 — Medium: CORS setup documentation contradicts server defaults

- **Location:** [`README.md:65`](README.md#L65), [`README.md:198`](README.md#L198), [`backend/README.md:28`](backend/README.md#L28), [`server.js:70`](backend/src/server.js#L70).
- **Problem:** The root README says `CLIENT_ORIGIN` defaults to a localhost origin and says common localhost ports are allowed in development. The backend instead allows only configured origins and documents no default origins. This mismatch caused the local browser/API connection failure.
- **Root cause:** Documentation describes behavior not implemented by the CORS configuration.
- **Reproduce:** Run the backend without a matching `CLIENT_ORIGIN`, then issue a browser-origin request from the documented localhost origin; it is not allowed.
- **Recommended fix:** Either implement a safe, development-only localhost default or correct both READMEs to require explicit origins. Keep production allowlists explicit.
- **Regression test:** Start development and production configurations; verify only documented origins are accepted and all others are rejected.

### BUG-08 — Low: API connection error message misdiagnoses CORS failures

- **Location:** [`api.js:8`](frontend/src/services/api.js#L8).
- **Problem:** Any browser `fetch` `TypeError` is reported as “check that the API server is running,” including browser-blocked requests such as CORS failures.
- **Root cause:** Browser fetch failures are collapsed into one server-down message.
- **Reproduce:** Keep the API running but use a frontend origin not in `CLIENT_ORIGIN`; the UI reports that the API server may not be running.
- **Recommended fix:** Use a generic network/CORS message with a pointer to check API URL and allowed origin; preserve the original error for diagnostics without exposing sensitive data.
- **Regression test:** Verify failed requests show actionable network/CORS guidance and successful health requests remain unchanged.

### PERF-01 — Medium: Workspace task loading scales with project count and fetches unpaginated lists

- **Location:** [`App.jsx:359`](frontend/src/App.jsx#L359), [`App.jsx:387`](frontend/src/App.jsx#L387), [`tasks.js:58`](backend/src/routes/tasks.js#L58).
- **Problem:** Workspace initialization makes one task-list request per project, and the task route returns the full matching collection. Large workspaces therefore generate many concurrent requests and transfer all tasks on each reload.
- **Root cause:** Task fetching is project-by-project with no workspace batch endpoint or pagination.
- **Reproduce:** Add many projects and tasks, reload the workspace, and inspect browser network traffic and payload sizes.
- **Recommended fix:** Add a workspace-scoped, authorized batch endpoint or pagination/infinite loading; retain task/project access checks.
- **Test case:** Measure request count and response size for a workspace with many projects; verify pagination preserves filtering and authorization.

### PERF-02 — Medium: Activity queries lack indexes for their filter/sort patterns

- **Location:** [`ActivityLog.js:3`](backend/src/models/ActivityLog.js#L3), [`activity.js:16`](backend/src/routes/activity.js#L16), [`activity.js:54`](backend/src/routes/activity.js#L54).
- **Problem:** Activity queries filter by project or task and sort by `createdAt`, but the schema declares no compound indexes for those access paths. The project endpoint also counts matching records on every request.
- **Root cause:** Schema indexes do not match activity query predicates and sort order.
- **Reproduce:** Populate a large activity collection and inspect query plans/latency for project and task activity endpoints.
- **Recommended fix:** Profile representative data, then add appropriate compound indexes (for example project/task with `createdAt`) and consider whether total counts are needed on every page.
- **Test case:** Use MongoDB `explain()` and a seeded larger dataset to verify indexed plans and compare response latency without changing authorization results.

### QA-01 — Medium: No TaskForge browser end-to-end coverage

- **Location:** [`tests/example.spec.js:5`](tests/example.spec.js#L5), [`playwright.config.js:17`](playwright.config.js#L17), [`.github/workflows/playwright.yml:33`](.github/workflows/playwright.yml#L33).
- **Problem:** The Playwright examples navigate to `playwright.dev`; CI runs backend tests, frontend lint, and a build, but no TaskForge browser workflow.
- **Root cause:** The browser test scaffold is still the upstream example and is not configured for the app.
- **Reproduce:** Run the Playwright suite; it exercises the external documentation site rather than TaskForge.
- **Recommended fix:** Replace the examples with a small deterministic TaskForge smoke suite covering sign-in, project selection, task creation, review controls, calendar navigation, and role denial. Use isolated test data.
- **Test case:** CI should start the app/API against isolated services and run the smoke suite without depending on external websites.

### QA-02 — Medium: Several backend CRUD actions are not surfaced in the frontend

- **Location:** [`api.js:181`](frontend/src/services/api.js#L181), [`api.js:194`](frontend/src/services/api.js#L194), [`TaskDetailsModal.jsx:83`](frontend/src/components/TaskDetailsModal.jsx#L83), [`projects.js:70`](backend/src/routes/projects.js#L70), [`projects.js:194`](backend/src/routes/projects.js#L194).
- **Problem:** The API includes project update/delete and task/comment deletion operations, but the frontend does not consistently provide corresponding controls or service calls. For example, task deletion is defined in the API client but has no call site.
- **Root cause:** Backend endpoints and UI workflows have diverged.
- **Reproduce:** In the UI, open project/task details and attempt to edit/delete the project or task; the backend action is not available through the normal interface.
- **Recommended fix:** Decide which CRUD operations are product-supported, expose them with permission-aware controls and confirmation/error states, or document that they are intentionally API-only.
- **Test case:** For each supported operation, verify authorized users can complete it in the UI and unauthorized users cannot; verify cancellation leaves data unchanged.

## Remediation ledger and final evidence

| Finding | Current status | Implemented resolution and evidence |
| --- | --- | --- |
| SEC-01 | Preserved; verified | Current reviewer authorization is rechecked in both review actions; demotion clears stale project-lead references. Backend regression checks cover approval and request-changes denial (HTTP 403). |
| SEC-02 | Fixed; verified | Project access now follows the existing product's member-scoped workflow: workspace owners/admins retain access; project members, assigned users, and appropriately scoped team leads retain intended access. Project, task, comment, activity, and Socket.IO checks use the corresponding role/task authorization. Unauthorized project and workspace-task API calls return 403; room access is checked before joining. |
| SEC-03 | Fixed; verified | Shared strong password validation is reused for admin-created accounts. Temporary credentials require a password change before normal authenticated workflows. Backend tests cover weak-password rejection and the forced-change gate. |
| SEC-04 | Intentionally accepted per product requirement | Mandatory email verification was removed. Registration allows direct email/password login; no verification route or verified-email state is claimed. Email ownership remains unverified, especially for email-targeted invitations. |
| SEC-05 | Fixed; verified | Compatible dependency updates and lockfile overrides are recorded above. Both projects' full and production-only audits report zero vulnerabilities after clean installs. |
| SEC-06 | Fixed; verified | Login and registration have dedicated limits; no verification-resend endpoint remains. General API limiting remains. Login limits unsuccessful attempts to reduce lockout abuse; forwarded client IPs are trusted only when explicit `TRUSTED_PROXIES` configuration is provided. Backend tests cover throttling and proxy behavior. |
| BUG-01–BUG-06 | Fixed; browser verified | Workspace task state is preserved; authorized realtime rooms and comment refresh are managed; Board/List and project navigation work; Agenda filters month/week; owners/admins can manage teams; reviewer controls match backend roles. Browser tests exercise these flows. |
| BUG-07–BUG-08 | Fixed; verified | Development CORS defaults and documentation agree on `localhost:5173` and `127.0.0.1:5173`; production requires explicit origins. Browser network errors now provide actionable API/CORS guidance. |
| QA-02 | Fixed; browser verified | Permission-aware project edit/delete, task edit/delete, and comment deletion controls include confirmation and operation states. CRUD workflows are exercised by Playwright. |
| QA-01 | Fixed; CI configured | External Playwright examples were replaced by isolated, local TaskForge browser tests. CI installs Chromium and runs this suite against isolated test data. |
| PERF-01 | Fixed; verified | Added an authorized workspace task endpoint with pagination (maximum 100 per page, `hasMore` from a limit-plus-one query, no full count). The frontend uses it for initial loading, refresh, and load-more instead of making a request per project. |
| PERF-02 | Fixed; measured | Added `{ project, createdAt }` and `{ task, createdAt }` indexes. On a temporary 2,500-entry dataset, MongoDB `explain()` examined/returned 20/20 documents for the project feed and 50/50 for the task feed; member-scoped project feed examined 29 and returned 20. A candidate extra index was not retained because the query planner did not select it. |

### Browser coverage executed

The previously recorded 12-test full Playwright result is historical and predates the later email-verification removal and onboarding feature. It must not be read as a current full-suite pass; the latest responsive suite and current MongoDB limitation are recorded in the follow-up section below.

### Files changed for remediation

- **Backend:** `backend/package.json`, `backend/package-lock.json`, `backend/src/middleware/auth.js`, `backend/src/middleware/membership.js`, `backend/src/models/ActivityLog.js`, `backend/src/models/User.js`, `backend/src/routes/activity.js`, `backend/src/routes/auth.js`, `backend/src/routes/comments.js`, `backend/src/routes/projects.js`, `backend/src/routes/tasks.js`, `backend/src/routes/teams.js`, `backend/src/server.js`, `backend/src/services/email.js`, new `backend/src/services/emailVerification.js`, new `backend/src/validation/password.js`, `backend/test/isolation.test.js`, and Playwright database setup/teardown scripts.
- **Frontend:** `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/App.jsx`, `frontend/src/components/AuthScreen.jsx`, `frontend/src/components/EmailVerification.jsx`, `frontend/src/components/ReviewWorkflowPanel.jsx`, `frontend/src/components/Sidebar.jsx`, `frontend/src/components/TaskDetailsModal.jsx`, `frontend/src/components/WorkspaceModals.jsx`, `frontend/src/components/calendar/TaskCalendar.jsx`, `frontend/src/components/dashboard/TaskList.jsx`, `frontend/src/services/api.js`, `frontend/src/index.css`, and `frontend/src/main.jsx`.
- **Browser tests, CI, and docs:** `.github/workflows/playwright.yml`, new `frontend/playwright.config.js`, `frontend/tests/auth.spec.js`, `frontend/tests/responsive.spec.js`, `frontend/tests/workspace.spec.js`, `README.md`, `backend/README.md`, and this report. The obsolete root Playwright example configuration/test were removed and replaced with the local suite.

The worktree also contained pre-existing user edits. Those were preserved, including edits to `frontend/index.html` and `frontend/src/components/Header.jsx`, and the pre-existing deletion of `frontend/src/components/ThemeToggle.jsx`; this report does not attribute those unrelated changes to the remediation. This file inventory is historical: the email-verification files listed above were later removed at the user's direction.

### Remaining issues and manual verification

- No known unresolved critical/high security finding remains from this audit. This is not a third-party penetration test or a guarantee against undiscovered vulnerabilities.
- Verify production SMTP credentials, sender/domain configuration, delivery/retry behavior, and inbox delivery. Production startup now requires SMTP host/from configuration.
- Exercise keyboard-only navigation, visible focus, screen-reader labels, tablet layouts, and remaining empty/loading/error states with supported browsers and assistive technology; the automated responsive tests cover desktop/mobile smoke flows, not a complete accessibility certification.
- Validate the deployed HTTPS origin allowlist, trusted proxy addresses, rate-limit behavior behind the production proxy, workspace-invitation email delivery/links, and database/index creation in the target environment.
- The new browser suite tests key workflows but does not exhaust every role/action permutation or every browser/device combination. Backend tests provide additional API and authorization coverage.

### Production deployment checklist

1. Use Node 24.x and deploy only from lockfiles with `npm ci`; retain the zero-finding full and production audit checks in release CI.
2. Set a unique high-entropy `JWT_SECRET` outside source control and configure production `CLIENT_ORIGIN` as an explicit HTTPS-origin allowlist.
3. Configure `SMTP_HOST`, `SMTP_FROM`, provider credentials, and sender/domain records for workspace invitations; verify invitation delivery or deliberately rely on sharing invite links.
4. Set `TRUSTED_PROXIES` only to actual proxy addresses/CIDRs used by the deployment; do not trust arbitrary forwarded headers.
5. Restrict MongoDB network access, enable backups/restore checks, and confirm the activity indexes are present after deployment.
6. Run backend tests, frontend lint/build, all dependency audits, and the isolated Playwright suite in CI before release; monitor authentication throttling and email-delivery failures without logging secrets or verification tokens.

## Prioritized remaining action plan

1. **Before production:** verify real SMTP delivery and the deployment-specific HTTPS CORS/proxy configuration.
2. **Before accessibility sign-off:** perform keyboard, screen-reader, tablet, and full empty/loading/error-state checks.
3. **Ongoing:** keep Node 24 CI, browser tests, dependency audits, MongoDB backups, and authorization regression tests required for releases.

## Scope and confidentiality notes

The original audit was read-only; subsequent user-authorized remediation changed the files listed above. Existing user modifications were preserved. Local environment configuration and secret values are intentionally excluded from this report. Test results are limited to commands and environments explicitly recorded here.

## AI Actions & Implementation History — 2026-12-03 follow-up

### AI Decision Log

- Preserved the existing dirty worktree and did not stage, commit, reset, clean, or push files.
- Preserved existing changes in `frontend/index.html` and `frontend/src/components/Header.jsx`, and preserved the deletion of `frontend/src/components/ThemeToggle.jsx`.
- Used a project-local Docker Compose configuration only as the expected MongoDB test dependency; did not delete or replace existing database work.
- Applied only a confirmed Socket.IO room-authorization fix after comparing frontend project room subscriptions with backend project/task access helpers.
- Did not report MongoDB-dependent tests as passed when the database connection was refused.
- Did not claim accessibility, production deployment, or real SMTP verification without manual/external evidence.

### Follow-up objective

Recheck the complete workspace, run executable validations, inspect Git state, and update the existing evidence-based report without erasing prior audit findings.

### Files inspected

- Backend package/configuration and source routes/middleware/models/services.
- Frontend package/configuration, application state, components, API/socket services, tests, and Playwright configuration.
- Git status, tracked secret paths, `.gitignore`, Docker Compose, CI workflow, README files, and existing audit report.

### Files created

- `INTERVIEW_PREPARATION.md`: source-grounded interview preparation guide.

### Files modified

- `backend/src/server.js`: imported `canAccessProject` and changed project Socket.IO room authorization to use the same access logic used by the API.
- `frontend/src/App.jsx`: allowed users who are project members to join authorized project realtime rooms, in addition to owners, admins, and project leads.
- `AUDIT_REPORT.md`: this follow-up evidence and implementation history is appended to the existing historical findings.

### Files deleted

- No source or user file was deleted during this follow-up.
- `frontend/test-results/` was removed as a generated Playwright startup-artifact directory.

### Security decisions

- The realtime fix enforces existing workspace membership, owner/admin role, project membership/team-lead state, and assigned/task-team access instead of role shortcuts.
- No secrets or credential values were added to source, documentation, tests, or this report.
- `.env` is ignored and no backend/frontend environment file is tracked by Git according to `git ls-files` checks.

### Commands actually executed

- `git --no-pager status --short --branch`
- `git --no-pager diff --stat`
- `git --no-pager diff --check`
- `git --no-pager diff -- frontend/index.html frontend/src/components/Header.jsx`
- `git --no-pager ls-files backend/.env frontend/.env .env`
- `node --version` and `npm --version`
- `npm ci` in backend and frontend
- `npm test` in backend
- `npm audit` and `npm audit --omit=dev` in backend and frontend
- `npm run lint` in frontend
- `npm run build` in frontend
- `npm run test:e2e` in frontend
- `npx -y node@24 --version`
- Node 24/npm CLI invocations for frontend lint/build and backend tests
- `docker compose up -d mongodb`
- `docker info`

### Test results

| Check | Actual result |
| --- | --- |
| Backend `npm ci` | Passed; 157 packages installed; 0 audit findings |
| Frontend `npm ci` | Passed; 224 packages installed; 0 audit findings |
| Backend full/production npm audit | Passed; 0 vulnerabilities in both modes |
| Frontend full/production npm audit | Passed; 0 vulnerabilities in both modes |
| Frontend lint under npm/Node 22 | Passed |
| Frontend lint under Node 24/npm CLI | Passed |
| Frontend production build under Node 22 | Initially failed because `VITE_API_URL` was absent; passed with an HTTPS placeholder URL |
| Frontend production build under Node 24 | Passed with an HTTPS placeholder URL |
| `git diff --check` | Passed; only line-ending conversion warnings appeared |
| Backend test under Node 22 | Failed before assertions because MongoDB refused `127.0.0.1:27017` |
| Backend test under Node 24 | Failed before assertions for the same MongoDB refusal |
| Playwright suite | Could not start because the backend could not connect to MongoDB at `127.0.0.1:27017` |
| Docker engine | Could not start because Docker Desktop executable/engine was unavailable in the local environment |

### Duplicate and unused review

- No confirmed duplicate file was deleted.
- `frontend/src/tailwindStyles.js` is used by multiple components and is retained; it centralizes dynamic Tailwind class strings rather than duplicating components.
- `frontend/src/components/dashboard/TaskList.jsx` is imported by `App.jsx` and is retained.
- `frontend/src/components/dashboard/TaskBoard.jsx` is imported by `App.jsx` and is retained.
- `frontend/src/components/calendar/TaskCalendar.jsx` is imported by `App.jsx` and is retained.
- `frontend/src/components/dashboard/DashboardInsights.jsx` and `SummaryCards.jsx` have direct imports in `App.jsx` and are retained.
- The deleted `frontend/src/components/ThemeToggle.jsx` remains deliberately deleted in the existing user worktree and was not restored.
- Root `dist/`, `frontend/dist/`, and `node_modules/` directories are ignored build/dependency output or required local dependencies; they were not deleted.

### AI Execution Summary

- Files inspected: backend/frontend source, configuration, tests, docs, CI, dependencies, and Git state.
- Files created: `INTERVIEW_PREPARATION.md`.
- Files modified: `backend/src/server.js`, `frontend/src/App.jsx`, `AUDIT_REPORT.md`.
- Files deleted: none.
- Dependencies removed: none.
- Dependencies updated: none during this follow-up.
- Tests passed: frontend lint and build; backend/frontend `npm ci`; full and production dependency audits; `git diff --check`.
- Tests failed: MongoDB-dependent backend integration tests and Playwright due to unavailable MongoDB.
- Tests skipped: Playwright test cases did not execute because the web servers could not start.
- Bugs fixed: project realtime room authorization for project members.
- Remaining issues: start MongoDB/Docker or provide a reachable MongoDB instance, rerun backend/Playwright suites, verify real SMTP, and complete manual accessibility/proxy checks.

### File Change History

| File | Change | Reason |
| --- | --- | --- |
| `backend/src/server.js` | Project socket-room authorization now calls `canAccessProject`. | Realtime project access was inconsistent with API project access. |
| `frontend/src/App.jsx` | Project-member users are included in project room subscriptions. | Project members could receive API access but were excluded from realtime project rooms. |
| `AUDIT_REPORT.md` | Appended actual follow-up evidence and implementation history. | Preserve historical findings while distinguishing verified current actions/results. |

### Final follow-up status

- **Node.js:** Node 24.23.0 was available via `npx node@24`; the normal local `node` command remains Node 22.21.0.
- **Security:** backend and frontend dependency audits report zero findings in full and production modes.
- **Functional:** the realtime project-member fix is source-implemented but not database/browser-test verified in this environment.
- **Cleanup:** no safe, confirmed deletions or dependency removals were made.
- **Push status:** do not consider database/Playwright verification complete until MongoDB is available and suites run successfully.

## Current cleanup and release audit

This section supersedes earlier cleanup and test status above. Existing worktree edits for email-verification removal, onboarding, workspace creation, authorization, performance, and responsive UI were preserved. No files were staged, committed, or pushed.

### Cleanup completed

| Change | Files / packages | Reason |
| --- | --- | --- |
| Deleted unused UI components | `frontend/src/components/ui/IconButton.jsx`, `Input.jsx`, `Tooltip.jsx` | No imports or other repository references were found. |
| Deleted obsolete migration script | `frontend/scripts/migrate-to-tailwind.mjs` | Not invoked by scripts/configuration and references CSS files that no longer exist. |
| Deleted unused asset | `frontend/public/icons.svg` | No references found in application, tests, or configuration. |
| Removed confirmed-unused dependencies | `@dnd-kit/core`, `@dnd-kit/sortable`, `@tanstack/react-query`, `react-hook-form`, `react-router-dom`, `recharts`, `postcss-selector-parser` | No application, test, or configuration usage found; manifests and lockfile updated together. |
| Removed the first-login User Guide | `frontend/src/App.jsx`, `frontend/src/components/UserGuide.jsx`, `frontend/src/services/api.js`, `frontend/src/store/auth.js`, `backend/src/routes/auth.js`, `backend/src/models/User.js` | Removed automatic and Settings entry points plus the now-unused completion API and user field. |

No test file or test configuration was deleted. Existing backend and Playwright tests, CI workflows, `.vscode` content, and deployment-related files were retained. In particular, `frontend/server.js` was retained despite no tracked references because it may be an alternate deployment entry point; the existing deletion of `frontend/src/components/ThemeToggle.jsx` was not reversed. Generated build output and responsive screenshots remain ignored artifacts.

### Reviewed candidates retained

| File / group | Reason retained |
| --- | --- |
| `frontend/server.js` | No tracked references were found, but it may be an alternate deployment entry point; uncertain-use files were kept. |
| `.github/workflows/playwright.yml`, `frontend/playwright.config.js`, `frontend/playwright.responsive.config.js`, and the Playwright specs | CI/browser validation configuration and valuable integration/responsive coverage. |
| `backend/test/isolation.test.js` | Valuable backend authorization and isolation regression coverage; it was not removed because MongoDB was unavailable. |
| `frontend/src/tailwindStyles.js` | Shared dynamic Tailwind-class helper imported by multiple components. |
| Dashboard/calendar components, including `TaskList.jsx`, `TaskBoard.jsx`, and `TaskCalendar.jsx` | Imported by the application and used by existing UI workflows. |
| `frontend/public/favicon.svg` | Referenced by the frontend document. |
| `frontend/dist/`, root `dist/`, `node_modules/`, and responsive screenshots | Ignored build, dependency, and test-evidence outputs; left in place rather than destructively cleaned. |
| `backend/.env` | Local ignored configuration; preserved without reading its contents. |
| Existing `frontend/index.html`, `frontend/src/components/Header.jsx`, and the deletion of `ThemeToggle.jsx` | Existing user work was preserved and not overwritten or restored. |

### Documentation updated

- `README.md` and `backend/README.md`: setup, direct login, onboarding persistence, and test commands.
- `RESPONSIVE_AUDIT_REPORT.md`: current viewport coverage, responsive findings, screenshots, and limitations.
- `AUDIT_REPORT.md`: this cleanup inventory and current evidence, while keeping older audit results explicitly historical.

### Current validation results

| Check | Result |
| --- | --- |
| Frontend `npm ci` | Passed earlier in this cleanup; local Node 22 emitted the manifest's Node 24 engine warning. |
| Frontend lint | Passed under Node 22 and Node 24. |
| Frontend production build | Passed under Node 22 and Node 24 with `VITE_API_URL` set to an HTTPS placeholder. |
| Standalone responsive Playwright suite | **10 passed**; mocked API, Chromium, all eight requested viewports. |
| Screenshot evidence | **128 PNGs** under ignored `frontend/test-results/responsive-audit/`. |
| Backend JavaScript syntax | `node --check` passed for 29 JavaScript files under `backend/src` and `backend/test`. |
| Backend and frontend full/production `npm audit` | **0 vulnerabilities** in both modes (run after dependency cleanup). |
| `git diff --check` | Passed; Git emitted only line-ending conversion warnings. |
| Backend `npm test` | **Blocked** before assertions: MongoDB refused the connection at `127.0.0.1:27017`. |
| Full frontend `npm run test:e2e` | **Blocked** because its backend/test database requires MongoDB at `127.0.0.1:27017`. |
| Backend `npm ci` | Not rerun in this cleanup; backend dependency manifests were unchanged. |

The responsive suite verifies mocked registration/direct login, workspace creation, onboarding navigation and persistence behavior, and major dashboard, calendar, task, team, notification, profile, and settings UI flows. It checks overflow and viewport bounds at 320×568, 375×667, 430×932, 768×1024, 1024×768, 1366×768, 1440×900, and 1920×1080. It does not prove real API persistence, MongoDB-backed authorization, realtime behavior, or end-to-end authentication.

### Hygiene and remaining limitations

- No tracked `.env` file was found; only the checked-in `.env.example` templates are tracked. The local `backend/.env` is ignored by `backend/.gitignore`; its contents were not read or included in this report.
- `git diff --check` passed. No `node_modules` or build output was intentionally added to version control.
- The standalone suite ran in Chromium only. Manual keyboard/screen-reader checks, other browser engines, and every data/role state remain unverified.
- MongoDB-backed backend and full browser suites must be run in an environment with MongoDB before full-stack release sign-off. Docker was unavailable during the earlier attempt to start the database.

### Current readiness

**NOT READY for full release sign-off.** Source hygiene, responsive UI tests, lint, build, and dependency audits passed; database-backed backend and full Playwright verification remain blocked by unavailable MongoDB. This status does not mean the checked responsive UI has a known blocking defect.
