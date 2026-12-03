# TaskForge Interview Preparation

## Project overview

TaskForge is a project-management application for organizing workspaces, teams, projects, tasks, comments, notifications, reviews, and activity. The frontend uses React and Zustand; the backend uses Express, Mongoose, MongoDB, JWT, Zod, and Socket.IO.

## Architecture

- React/Vite renders the browser interface.
- Zustand stores authentication state.
- Express routes receive JSON API requests.
- Zod validates route input.
- JWT identifies an authenticated user.
- Mongoose reads and writes MongoDB documents.
- Socket.IO sends authorized realtime events.
- Nodemailer optionally delivers workspace invitation email.

## Frontend and backend communication

The frontend API service sends HTTP requests to `VITE_API_URL` and places the JWT in `Authorization: Bearer <token>`. API failures are converted into readable JavaScript errors. Socket.IO uses the same JWT in `auth.token`.

## React and Zustand

React renders components and manages view/modal state. Zustand's auth store keeps the current user, initialization state, and login/logout actions. Large workflow state remains in `App.jsx`, while reusable UI is separated into components.

## Express and MongoDB

Express applies Helmet, CORS, JSON limits, rate limiting, authentication, route handlers, and error handling. Mongoose models represent users, workspaces/teams, projects, tasks, comments, notifications, activity, and invitations. Membership middleware loads workspace, project, and task relationships before operations.

## Authorization

Roles include OWNER, ADMIN, TEAM_LEAD, and MEMBER. Owners/admins manage workspace and project settings. Team leads manage their assigned teams and project lead relationships. Members have task or project access only where the API explicitly grants it.

Review authorization requires an owner/admin or a currently valid project/team lead. Demotion logic removes project-lead and workspace-team-lead references, preventing stale review access.

## Security fixes

Important protections include bcrypt password hashing, password policy validation, JWT token-version revocation, sensitive-route auth checks, CORS allowlists, Helmet, request size limits, Zod validation, and role/membership checks.

## Dependency remediation

The project locks dependencies and uses compatible npm overrides where needed. Recent audit runs report zero full and production findings. Versions should be updated carefully and retested instead of downgarding unrelated majors.

## Testing

Backend tests use Node's test runner and isolated HTTP/MongoDB data. Frontend lint and build use ESLint and Vite. Playwright tests desktop Chromium and mobile Chrome. CI provides MongoDB and Node 24.

## Performance

Workspace tasks are paginated. Project/task loading uses membership filters. Activity has indexed queries. Socket rooms reduce broadcast scope. Further caching or indexes should follow measured query patterns.

## Important files

- `backend/src/server.js`: server, CORS, rate limits, Socket.IO, shutdown.
- `backend/src/middleware/auth.js`: JWT and account-state authorization.
- `backend/src/middleware/membership.js`: workspace/project/task access.
- `backend/src/routes/auth.js`: registration, login, password change.
- `backend/src/routes/tasks.js`: task CRUD and review workflow.
- `backend/src/routes/projects.js`: project CRUD and member roles.
- `backend/src/routes/teams.js`: workspace roles and member management.
- `frontend/src/App.jsx`: application workflow and realtime orchestration.
- `frontend/src/store/auth.js`: authentication state.
- `frontend/src/services/api.js`: API client.
- `frontend/src/services/socket.js`: Socket.IO connection.
- `frontend/src/components/calendar/TaskCalendar.jsx`: calendar and agenda.

## Important implementation decisions

The frontend uses bearer authentication, not browser cookies. Registration and login use the submitted email and password without email verification. Project authorization checks workspace membership plus project/member/lead relationships. Socket rooms are joined only after server-side authorization. No verified claim of full accessibility or production readiness should be made before manual deployment checks.

## 40 realistic interview questions

1. **What does TaskForge do?** It manages workspaces, projects, tasks, comments, roles, invitations, notifications, reviews, and activity.
2. **Why is React used?** It provides reusable components and declarative UI state.
3. **Why Zustand?** It gives the app a small, direct global store for authentication and shared actions.
4. **How does the frontend call the API?** `frontend/src/services/api.js` uses fetch and the configured API base URL.
5. **How is authentication sent?** The JWT is stored in local storage and sent as a bearer token.
6. **Why is local storage not automatically safe?** It is readable by application scripts, so XSS prevention remains important.
7. **How are passwords stored?** bcrypt hashes are stored; plaintext passwords are never kept.
8. **What password policy is enforced?** At least eight characters, upper/lowercase, a number, and a special character.
9. **What does JWT verify include?** User ID and token version.
10. **Why tokenVersion?** It lets logout and password changes revoke existing tokens.
11. **How does direct login work after registration?** Registration creates the account; login verifies the password hash and issues a JWT.
12. **How are account credentials protected?** Password hashes are excluded from normal queries and compared with bcrypt during login.
13. **How does registration work?** Validate input, hash the password, create the account, and let the user sign in.
14. **What is Mongoose used for?** Schema definitions, validation, queries, relationships, and indexes.
15. **How are workspaces represented?** A Team model contains workspace owner and member roles.
16. **How are project roles represented?** Projects store members and team-lead references.
17. **How are tasks scoped?** Each task belongs to a project and may belong to a team or assignee.
18. **How is workspace isolation enforced?** Membership middleware loads the workspace and validates the user.
19. **How is project isolation enforced?** Project access checks workspace membership and project/member/lead relationships.
20. **How are task comments protected?** The task, project, and task-access checks run before comment operations.
21. **Can users edit others' comments?** No; only the comment owner can edit or delete it.
22. **How does review authorization work?** Owners/admins and valid project/team leads can approve or request changes.
23. **What happens during a role demotion?** Project-lead and team-lead references are removed or invalidated.
24. **How are invitations protected?** Zod validates them, access checks identity/workspace membership, and links may expire.
25. **What Socket.IO room types exist?** Team, project, and task rooms.
26. **How are socket rooms authorized?** A JWT identifies the socket and server queries membership before joining.
27. **How are realtime updates emitted?** Mutating routes call `io.to(room).emit(...)`.
28. **How are comments refreshed?** Comment-created/updated/deleted events refresh the open comment/task state.
29. **How are board/list views implemented?** React state controls the selected view, with board and list components.
30. **How does calendar filtering work?** Month/week/agenda state determines the visible date range.
31. **How are tasks paginated?** The workspace task API accepts page and limit and returns `hasMore`/`nextPage`.
32. **How is activity indexed?** ActivityLog indexes support project and team query patterns.
33. **How is CORS configured?** A server allowlist compares exact frontend origins.
34. **What is Helmet used for?** It adds standard HTTP security response headers.
35. **How are request bodies limited?** Express JSON parsing uses a 1 MB limit.
36. **How are auth endpoints protected from abuse?** Login and registration use dedicated rate limits, with a global API limit as a backstop.
37. **How are MongoDB credentials handled?** Environment variables contain connection details and are excluded from Git.
38. **How does graceful shutdown work?** The server closes Socket.IO, disconnects MongoDB, and closes the HTTP server.
39. **How are frontend build errors prevented?** Production builds validate the HTTPS API and socket URLs.
40. **What is still not proven?** Real SMTP delivery, external deployment, manual accessibility, and database-backed browser suites in this environment.

## 15 challenging follow-up questions

1. How would you prevent stored XSS from task descriptions or comments?
2. How would you scale Socket.IO across multiple server instances?
3. How would you rotate JWT secrets without logging users out unexpectedly?
4. How would you invalidate a specific session rather than all sessions?
5. How would you prevent enumeration through registration/invitation responses?
6. How would you implement CSRF if authentication moved to cookies?
7. How would you prevent account enumeration through registration and invitation responses?
8. How would you make invitation acceptance atomic?
9. How would you test workspace/project isolation against every role?
10. How would you profile a slow project task query?
11. What indexes should support board and task searches?
12. How would you add cursor pagination instead of page/limit?
13. How would you ensure realtime events are not stale after reconnect?
14. How would you run Playwright against a dedicated deployed test environment?
15. What evidence would you require before claiming production readiness?

## Practical demonstration sequence

1. Show the README and architecture overview.
2. Register a user, then sign in with the same email and password.
3. Create a workspace and switch workspaces.
4. Create a project and assign workspace/team members.
5. Create, assign, move, edit, and schedule a task.
6. Submit the task for review and request changes or approve it.
7. Add/delete comments and show another browser receiving realtime events.
8. Open board, list, month, week, and agenda views.
9. Demonstrate a forbidden cross-project API request.
10. Explain how the JWT, membership middleware, Socket.IO, and Zod protect the flow.
11. Run lint/build and explain that database/browser results require MongoDB.
