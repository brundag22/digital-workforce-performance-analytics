# Digital Workforce Performance Analytics Platform

A full-stack, KPI-driven e-Governance web application that replaces manual appraisals with structured target tracking, evidence-backed supervisor verification, automated weighted grading, and audit-ready performance analytics.

**Live Demo:** [https://brundag22.github.io/digital-workforce-performance-analytics/](https://brundag22.github.io/digital-workforce-performance-analytics/)

---

## Overview

Public-sector departments often rely on manual registers and subjective reviews for employee evaluations, leading to delayed reporting and limited visibility into departmental productivity. This platform digitizes the end-to-end appraisal lifecycle by connecting departmental KPIs, documentary work submissions, supervisory verification queues, and automated scoring into a single role-based portal.

---

## Core Modules & Role-Based Access Control (RBAC)

### Employee Workspace
* **KPI & Cycle Visibility:** View assigned departmental KPIs, numeric target benchmarks, percentage weightages, and active evaluation cycles (`Monthly`, `Quarterly`, `Annual`).
* **Work Log Submission & Live Score Simulator:** Log completed tasks, preview projected weighted points in real time before submitting, and attach supporting evidence documents (PDFs or images up to 5 MB).
* **Attendance & Leave Tracking:** Record daily check-in and check-out working hours alongside approved leave, half-day, and absence entries.
* **Official Appraisal Scorecard:** Track cycle-wise performance history, automated grades (`A+` to `D`), and print or save personal appraisal scorecards as PDF.

### Supervisor Workspace
* **Team Verification Queue:** Filter submissions by status or direct reporting team (`My Assigned Team` vs. department-wide) and search across officers or KPIs.
* **Inline Evidence Inspection:** Preview uploaded PDFs and images inside the review modal before approving or rejecting logs with remarks.
* **Automated Weighted Scoring:** Approving a submission caps target achievement at 100% and computes weighted points automatically:
  `Final Score = min(Achieved Value / Target Value, 1) × Weightage`

### Admin Governance Panel
* **First-Time System Initialization:** Starts with zero pre-built dummy accounts so the primary Administrator configures the organization from scratch.
* **Staff Onboarding & Hierarchy:** Provision officer accounts, assign reporting managers, and manage roles or employment statuses (`Active`, `On Leave`, `Inactive`).
* **Departments & Evaluation Cycles:** Configure department units and activate time-bound appraisal cycles.
* **Immutable Audit Trail:** Logs logins, registrations, KPI modifications, role updates, attendance entries, and review decisions.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Node.js, Express.js, REST API |
| **Database** | SQLite (`node:sqlite` relational engine with foreign keys) |
| **Security & Auth** | JSON Web Tokens (`jsonwebtoken`), `bcryptjs`, Role-Based Access Control |
| **Files & Exports** | `multer` (evidence uploads), `node-xlsx` (multi-sheet `.xlsx` Excel reports) |
| **Frontend** | HTML5, Glassmorphic CSS3 (Dark/Light themes), Vanilla JavaScript, Chart.js |

---

## Project Structure

    digital-workforce-performance-analytics/
    ├── workforce-analytics-api/     # Full-stack Node.js + Express + SQLite application
    │   ├── middleware/              # JWT authentication & role-authorization guards
    │   ├── routes/                  # auth, kpis, worklogs, admin, analytics, notifications
    │   ├── utils/                   # Automated grading & audit/notification helpers
    │   ├── public/                  # 8 interconnected frontend views, CSS, and client JS
    │   ├── db.js                    # Relational schema & baseline department/KPI setup
    │   └── server.js                # Express server entry point (Port 5001)
    ├── docs/                        # Static build deployed on GitHub Pages
    ├── govt-certificate-api/        # Secondary civic-service module workspace
    └── README.md

---

## Local Setup

**1. Clone the repository and navigate to the API directory**

    git clone https://github.com/brundag22/digital-workforce-performance-analytics.git
    cd digital-workforce-performance-analytics/workforce-analytics-api

**2. Install dependencies**

    npm install

**3. Configure environment variables (optional)**

Create a `.env` file inside `workforce-analytics-api/`:

    PORT=5001
    JWT_SECRET=your_jwt_secret

**4. Start the server**

    node server.js

**5. Open in browser**

Visit `http://localhost:5001`. On first launch, register your primary **Admin** account to initialize departments, onboard staff, and manage KPIs.

---

## REST API Reference

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register an account and issue a 7-day JWT |
| `POST` | `/api/auth/login` | Public | Authenticate credentials and return user profile and token |
| `GET` | `/api/kpis` | Authenticated | Retrieve departmental KPIs with targets and weightages |
| `POST` | `/api/kpis` | Supervisor, Admin | Create and assign a new KPI |
| `POST` | `/api/worklogs` | Authenticated | Submit a work log with optional `multipart/form-data` proof |
| `PATCH` | `/api/worklogs/:id/review` | Supervisor, Admin | Approve or reject a log and calculate weighted score |
| `GET` | `/api/analytics/overview` | Authenticated | Fetch platform KPIs, personal summary, and trend metrics |
| `GET` | `/api/analytics/leaderboard` | Authenticated | Retrieve ranked officer scores and automated grades |
| `GET` | `/api/analytics/export/xlsx` | Supervisor, Admin | Download multi-sheet Excel (`.xlsx`) performance report |
| `GET` | `/api/admin/audit-logs` | Supervisor, Admin | View immutable system audit logs |

---

## Author & Acknowledgment

* **Developer:** [Brunda G](https://github.com/brundag22)
* **Collaborating Organization:** Unified Mentor
