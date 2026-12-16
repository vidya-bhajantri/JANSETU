# JanSetu — Complete Full-Stack Community Complaint Management System

**Tagline:** *A Digital Bridge Between Citizens and Authorities*

JanSetu is a production-style, responsive civic grievance management, automatic UTC deadline monitoring, and worker accountability platform connecting **Citizens**, **Municipal Administrators**, and **Field Workers**.

---

## 1. Technologies Used

- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES6+ Modules), Chart.js
- **Backend:** Node.js, Express.js (REST API, JSON)
- **Database:** MongoDB with Mongoose ODM (supports external MongoDB / Atlas via `MONGODB_URI`, plus automatic embedded local MongoDB WiredTiger fallback for zero-config evaluation)
- **Authentication & Security:** `bcrypt` password hashing, JWT (`jsonwebtoken`) via `HttpOnly` cookies & `Authorization: Bearer` headers, strict Role-Based Access Control (RBAC), CSRF verification, Multer MIME/extension validation, and path-confined uploads
- **Automation:** `node-cron` scheduled UTC overdue detector with startup restart recovery and deduplicated accountability case creation

---

## 2. Project Folder Structure

```text
JanSetu/
├── frontend/
│   ├── index.html                  # Public Landing Page + Live Complaint ID Tracker
│   ├── login.html                  # Unified Role-Based Login + One-Time Admin Setup
│   ├── register.html               # Public Citizen Registration
│   ├── citizen-dashboard.html      # Citizen Dashboard (Submit, Track, Details)
│   ├── admin-dashboard.html        # Admin Control Panel (7 Sections + Chart.js)
│   ├── worker-dashboard.html       # Field Worker Dashboard + Accountability Portal
│   ├── css/
│   │   └── styles.css              # Government-inspired Civic Design System
│   ├── js/
│   │   ├── api.js                  # Shared API client, XSS sanitizer, UI utilities
│   │   ├── auth.js                 # Login, registration & admin bootstrap controller
│   │   ├── landing.js              # Public stats, live tracker & contact form
│   │   ├── citizen.js              # Citizen dashboard workflows
│   │   ├── admin.js                # Admin workflows, Chart.js & fine review
│   │   └── worker.js               # Worker atomic accept, progress & explanations
│   └── assets/
│       ├── hero-civic.svg
│       ├── field-inspection.svg
│       └── resolved-avenue.svg
├── backend/
│   ├── server.js                   # Standalone executable Express server
│   ├── app.js                      # Express app wiring, static & upload serving
│   ├── config/
│   │   └── db.js                   # Mongoose MongoDB connector + WiredTiger fallback
│   ├── models/
│   │   ├── User.js
│   │   ├── Complaint.js
│   │   ├── ComplaintHistory.js
│   │   ├── PenaltyRequest.js
│   │   ├── Notification.js
│   │   ├── AssignmentHistory.js
│   │   └── ContactInquiry.js
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── complaintController.js
│   │   ├── adminController.js
│   │   ├── workerController.js
│   │   ├── penaltyController.js
│   │   └── notificationController.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── complaintRoutes.js
│   │   ├── adminRoutes.js
│   │   ├── workerRoutes.js
│   │   ├── penaltyRoutes.js
│   │   ├── notificationRoutes.js
│   │   └── publicRoutes.js
│   ├── middleware/
│   │   ├── authMiddleware.js
│   │   ├── uploadMiddleware.js
│   │   └── errorMiddleware.js
│   ├── services/
│   │   ├── overdueService.js       # Atomic UTC overdue detection & recovery
│   │   ├── notificationService.js  # Deduplicated role notifications
│   │   └── seedService.js          # Sample municipal dataset seeder
│   ├── jobs/
│   │   └── overdueCron.js          # node-cron 1-minute UTC monitor
│   ├── uploads/                    # Uploaded complaint, progress & evidence photos
│   ├── .env.example
│   └── package.json
├── server.ts                       # Workspace root entry point
├── .env.example
└── README.md
```

---

## 3. Installation & Setup

### Prerequisites
- Node.js v20+
- MongoDB 6+ (local `mongod` or MongoDB Atlas connection string — optional when using the built-in local MongoDB WiredTiger fallback)

### Install Dependencies
```bash
npm install
```
*(Or to run the standalone backend folder independently: `cd backend && npm install`)*

### Environment Configuration
Copy `.env.example` to `.env` (or `backend/.env`) and configure as needed:

```env
PORT=3000
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017/jansetu
JWT_SECRET=replace_with_a_strong_32_char_secret
JWT_EXPIRES_IN=7d
ADMIN_NAME=Municipal Commissioner
ADMIN_EMAIL=admin@municipality.gov
ADMIN_PASSWORD=your_strong_admin_password
CORS_ORIGIN=http://localhost:3000
```

> **First-Run Administrator Setup:** If `ADMIN_PASSWORD` is left blank and no Administrator exists in MongoDB yet, open `/login.html` to claim the initial Administrator account securely via the one-time setup form (which locks permanently once claimed).

---

## 4. Starting the Application

### Full-Stack Startup (Root)
```bash
npm run dev
```

### Standalone Backend Startup
```bash
node backend/server.js
```

Open your browser at `http://localhost:3000`:
- Homepage: `http://localhost:3000/`
- Citizen Registration: `http://localhost:3000/register.html`
- Unified Login: `http://localhost:3000/login.html`
- Citizen Dashboard: `http://localhost:3000/citizen-dashboard.html`
- Admin Dashboard: `http://localhost:3000/admin-dashboard.html`
- Worker Dashboard: `http://localhost:3000/worker-dashboard.html`

---

## 5. REST API Documentation

### Authentication
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register Citizen account (always forces `role: citizen`) |
| `POST` | `/api/auth/login` | Public | Authenticate with email/password (`bcrypt` + JWT) |
| `POST` | `/api/auth/logout` | Public | Clear session cookie |
| `GET` | `/api/auth/me` | Authenticated | Return current user profile & unread notification count |
| `GET` | `/api/auth/bootstrap-status` | Public | Check if first-run Administrator setup is required |
| `POST` | `/api/auth/bootstrap-admin` | One-Time | Atomically initialize first Admin account when none exists |

### Complaints
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/complaints` | Citizen | Submit complaint + up to 4 images (`multipart/form-data`) |
| `GET` | `/api/complaints` | Authenticated | List role-scoped complaints (Citizen sees own only) |
| `GET` | `/api/complaints/:id` | Authenticated | Full complaint details, status history & resolution report |
| `PUT` | `/api/complaints/:id/status` | Admin | Review complaint (`UNDER_REVIEW`, `APPROVED`, `REJECTED`) & set priority |
| `PUT` | `/api/complaints/:id/assign` | Admin | Assign complaint to active Field Worker |
| `PUT` | `/api/complaints/:id/accept` | Worker | Atomically accept assignment & commit UTC completion deadline |
| `PUT` | `/api/complaints/:id/deadline` | Worker / Admin | Revise non-overdue deadline with revision audit trail |
| `POST` | `/api/complaints/:id/resolution` | Worker | Submit completion photos & resolution report (`COMPLETED`) |
| `PUT` | `/api/complaints/:id/verify` | Admin | Verify work (`APPROVE` -> `RESOLVED`, or `REWORK` -> `IN_PROGRESS`) |

### Admin
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/dashboard` | Admin | KPI totals and recent platform activity |
| `GET` | `/api/admin/complaints` | Admin | Filter complaints by ID, category, location, date, status |
| `GET` | `/api/admin/workers` | Admin | Worker roster with performance & on-time metrics |
| `POST` | `/api/admin/workers` | Admin | Provision new Field Worker or Admin account |
| `PUT` | `/api/admin/workers/:id/toggle` | Admin | Activate / deactivate worker account |
| `GET` | `/api/admin/overdue` | Admin | All overdue complaints with linked accountability cases |
| `POST` | `/api/admin/overdue/check` | Admin | Trigger immediate UTC overdue check |
| `GET` | `/api/admin/analytics` | Admin | Category, monthly trend, status, location & worker aggregations |

### Workers
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/workers/dashboard` | Worker | Worker assignment KPIs & upcoming deadlines |
| `GET` | `/api/workers/assignments` | Worker | Assigned & accepted complaints |
| `PUT` | `/api/workers/assignments/:id/progress` | Worker | Start work (`IN_PROGRESS`) or upload progress updates & photos |

### Penalties (JanSetu — Worker Accountability System)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/penalties` | Worker | Submit delay explanation, evidence photos & extension request |
| `GET` | `/api/penalties` | Admin / Worker | List accountability cases (Worker sees own only) |
| `GET` | `/api/penalties/:id` | Admin / Worker | View full case details & audit trail |
| `PUT` | `/api/penalties/:id/review` | Admin | Record decision (`APPROVE_FINE`, `REJECT_FINE`, `REQUEST_EXPLANATION`, `GRANT_EXTENSION`, `CLOSE_NO_FINE`) |

### Notifications & Public Endpoints
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/notifications` | Authenticated | Fetch user notifications & unread count |
| `PUT` | `/api/notifications/:id/read` | Authenticated | Mark a single notification as read |
| `PUT` | `/api/notifications/read-all` | Authenticated | Mark all user notifications as read |
| `GET` | `/api/public/stats` | Public | Live platform metrics for landing page |
| `GET` | `/api/public/track/:complaintId` | Public | Non-PII public complaint progress lookup |
| `POST` | `/api/public/contact` | Public | Submit civic helpdesk inquiry |

---

## 6. End-to-End Testing Checklist

1. **Initialize Admin:** Open `/login.html` and complete the one-time **Initialize Administrator Account** form (or configure `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env`).
2. **Provision Field Worker:** In **Admin Dashboard -> Worker Management**, create a Field Worker account.
3. **Register Citizen & Submit Complaint:** Open `/register.html`, create a Citizen account, and submit a new complaint with a supporting photo. Note the generated `JS-YYYY-XXXX` ID.
4. **Admin Review & Assignment:** Sign in as Admin -> **Pending Approval** -> Approve complaint with Priority -> **Active Assignments** -> Assign to the Field Worker.
5. **Worker Atomic Acceptance & Progress:** Sign in as Field Worker -> **Assigned Work** -> Click **Accept** and set an expected completion deadline -> Start work and log a progress update.
6. **Automatic Overdue & Worker Accountability:** Seeded case `JS-2026-1001` (or any assignment whose UTC deadline passes) is automatically detected as `OVERDUE` by `node-cron`, generating a single deduplicated accountability review case without auto-deducting any fine. Workers submit explanations/evidence and request extensions; Admins review and record audited decisions under **Fine Review**.
7. **Two-Stage Resolution Verification:** Worker submits completion photos and resolution report (`COMPLETED`). Admin inspects and clicks **Verify Resolution** -> **Verify & Mark Final RESOLVED**. Citizen views the verified resolution report and full 7-step progress tracker.
