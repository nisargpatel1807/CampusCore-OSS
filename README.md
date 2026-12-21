# CampusCore

CampusCore is a college management system with workspaces for administrators, teachers, students, and helpdesk staff.

| Workspace | Features |
| --- | --- |
| Admin | Departments, programs, divisions, enrollment, faculty allocation, attendance reporting and corrections, notices, timetable, results, fee invoices, and helpdesk assignment and verification |
| Teacher | Assigned classes, attendance, coursework and submissions, quizzes, syllabus progress, timetable, results, counseling, and the calendar |
| Student | Coursework, quiz attempts, attendance, syllabus progress, results, notices, timetable, fees and receipts, helpdesk, counseling, and study planning |
| Helpdesk staff | Assigned tickets, status updates, and completion proof |

CampusCore uses React 19, React Router, Axios, and Tailwind CSS in `frontend/`. The Express 5 API and Mongoose models live in `backend/`. MongoDB stores campus records, notifications, and authentication metadata. Uploaded files live on the API host and access is checked against their database records. Gemini supports optional AI features, Brevo sends account and helpdesk email, and Razorpay handles optional online payments.

## Run locally

Use Node.js 22 and npm, Git, and an authorized MongoDB replica set. MongoDB 8.2 was used for the release audit. Attendance and counseling use transactions, which require a replica set. Use a new development database with synthetic data. The example connection URI assumes a local replica set named `rs0`.

1. Run `npm ci` in both `backend/` and `frontend/`. Backend installation also needs access to the SheetJS CDN referenced by its lockfile.
2. Copy `backend/.env.example` to `backend/.env`. Set `MONGO_URI` and use a stable, private `JWT_SECRET`. Generate one locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and store it privately. Copy `frontend/.env.example` to `frontend/.env.local` to bind the frontend dev server to loopback.
3. On a new database, set the `BOOTSTRAP_ADMIN_*` settings privately and run `npm run bootstrap-admin` in `backend/`. Remove those settings when the account is created. The command exits without replacing an existing admin.
4. Run `npm start` in `backend/` and `npm start` in `frontend/` in separate terminals. Open the frontend at `http://localhost:3000`. The API defaults to port 5000 and reports readiness at `/healthz`.
5. Sign in as the administrator. Create a department and program, set up divisions, register faculty and students, then assign subjects. Create Helpdesk staff credentials through the Admin workspace.

Leave provider keys blank while developing unrelated workflows. Configure a verified Brevo sender to test email OTP and use Razorpay test credentials for payment verification. Keep all frontend environment values public because the production build includes them.

## Checks

| Directory | Command |
| --- | --- |
| `backend/` | `npm test` |
| `frontend/` | `npm test -- --watchAll=false --runInBand` |
| `frontend/` | `npm run build` |

The MongoDB-backed tests are opt-in. The attendance test uses `CAMPUSCORE_QA_ATTENDANCE_RACE=yes` and validates its dedicated replica and database directory on port 27019. The AI data-source test uses `CAMPUSCORE_QA_AI_SOURCES=yes` and accepts a dedicated loopback port in `CAMPUSCORE_QA_AI_SOURCES_PORT`. Run both against disposable test data.

Tabs on the same frontend origin share the current campus login and a separate Helpdesk login. Committed changes refresh relevant views in sibling tabs. Password changes replace the shared campus token and invalidate tokens issued against the previous password.

## Deployment and release

Build the frontend and serve `frontend/build` over HTTPS. Use `npm start` in the frontend for local development only. Route `/api/` and `/uploads/` through the Express API, preserve the Authorization header, and serve the SPA entry point for frontend routes. Never publish the upload directory directly. Use exact HTTPS frontend origins in `CORS_ALLOWED_ORIGINS` for split-origin deployment and set `REACT_APP_API_URL` before building. Back up MongoDB and the upload volume together.

See the [contribution guide](CONTRIBUTING.md) and [security policy](SECURITY.md). CampusCore code is licensed under the [MIT License](LICENSE). Bundled fonts and other materials keep their applicable terms. See the [third-party notices](THIRD_PARTY_NOTICES.md).
