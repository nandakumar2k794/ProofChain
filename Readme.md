# PROOFCHAIN — Secure Product Identity & Supply-Chain Custody Verification

**HACKZ 2026** Hackathon Project — *Supply Chain, Logistics and Product Authenticity Security*

**Live Application:** https://proof-chain-tan.vercel.app

PROOFCHAIN is a security-focused supply-chain verification platform that independently validates:
1. **Product Identity Integrity** (Ed25519 digital signatures over canonical JSON payloads).
2. **Supply-Chain Transaction Integrity** (RBAC-enforced state machine, replay protection, and SHA-256 hash-linked custody events).
3. **Product Movement & Behavioural Consistency** (Rule-based anomaly detection for rapid duplicate scans and impossible-travel geographical inconsistencies).

> **Important Security Note:** PROOFCHAIN never claims that a QR code alone proves physical product authenticity. A QR code proves cryptographic identity of the signed digital record; physical packaging and tamper-evident seals must still be inspected alongside behavioural telemetry.

---

## Architecture

```
ProofChain/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, CORS, lifespan seeding
│   │   ├── config.py            # Environment & security settings
│   │   ├── database.py          # SQLAlchemy engine & session (SQLite -> PostgreSQL ready)
│   │   ├── models/              # SQLAlchemy ORM models
│   │   ├── schemas/             # Pydantic request/response schemas
│   │   ├── routers/             # Auth, Products, Transfers, Security, Dashboard
│   │   ├── services/            # Product verification, custody engine, anomaly detection
│   │   ├── security/            # Ed25519 signing/verification, SHA-256 chaining, JWT & bcrypt
│   │   └── simulator/           # Live backend Attack Simulator endpoints
│   ├── tests/                   # Pytest integration & security test suite
│   ├── requirements.txt
│   └── seed.py                  # Idempotent demo & medicine supply-chain seeding
└── frontend/
    └── src/
        ├── components/          # Reusable UI badges
        ├── hooks/               # JWT Auth context & provider
        ├── layouts/             # Dark navy cybersecurity dashboard layout
        ├── pages/               # Overview, Registry, QR Verify, Transfers, History, Security, Simulator, Orgs, Settings
        ├── services/            # Typed REST API client
        └── types/               # TypeScript interfaces
```

---

## Setup Instructions

### 1. Backend (FastAPI + SQLite)
```powershell
cd d:\ProofChain\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
The backend automatically creates tables and seeds demonstration data on startup at `http://127.0.0.1:8000`.

### 2. Frontend (React + Vite + Tailwind CSS)
```powershell
cd d:\ProofChain\frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** in your browser. Vite proxies `/api/*` requests to `http://127.0.0.1:8000`.

### 3. Run Automated Tests
```powershell
cd d:\ProofChain
d:\ProofChain\backend\.venv\Scripts\pytest.exe backend/tests/test_proofchain.py -v
```

---

## Demonstration Accounts

All demonstration accounts share the password: **`ProofChain@2026`**

| Role | Email | Organisation |
| :--- | :--- | :--- |
| **MANUFACTURER** | `manufacturer@proofchain.demo` | Apex BioPharma Manufacturing |
| **DISTRIBUTOR** | `distributor@proofchain.demo` | MedLine Global Distribution |
| **TRANSPORTER** | `transporter@proofchain.demo` | ColdChain Express Logistics |
| **RETAILER** | `retailer@proofchain.demo` | CityCare Pharmacy Group |
| **ADMIN** | `admin@proofchain.demo` | ProofChain Security Operations |

---

## Security Mechanisms

- **Ed25519 Digital Signatures:** Each manufacturer organisation is provisioned an Ed25519 key pair on the backend (`private_key_b64` is never exposed to the frontend). Product registration builds a deterministic canonical JSON payload and signs it.
- **SHA-256 Hash-Linked Custody Ledger:** Every custody event (`PRODUCT_REGISTERED`, `CUSTODY_ACCEPTED_*`, `TRANSFER_REJECTED`) commits to the `previous_event_hash` of the preceding event.
- **State-Controlled Custody Engine:** Enforces strict `MANUFACTURER → DISTRIBUTOR → TRANSPORTER → RETAILER` transitions inside database transactions. Unauthorised senders or invalid transitions are blocked and logged as `UNAUTHORISED_TRANSFER` alerts.
- **Replay Protection:** Every transfer carries a unique `event_id`. Re-submitting an already-processed `event_id` or re-accepting a resolved transfer is rejected (`HTTP 409`) and raises a `REPLAY_ATTACK` alert.
- **Rule-Based Anomaly Detection:**
  - *Duplicate Scan:* Repeated scans of the same product within 300 seconds trigger a `DUPLICATE_SCAN` alert.
  - *Geographical Inconsistency:* Scans at distant coordinates implying travel > 800 km/h trigger a `CRITICAL` `GEOGRAPHICAL_INCONSISTENCY` alert.

---

## API Endpoints

- **Auth & Organisations:** `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/organisations`, `POST /api/organisations`
- **Products & QR:** `POST /api/products`, `GET /api/products`, `GET /api/products/{product_id}`, `GET /api/products/{product_id}/qr`, `POST /api/products/verify`, `GET /api/products/{product_id}/history`
- **Custody Transfers:** `POST /api/transfers`, `POST /api/transfers/{transfer_id}/accept`, `POST /api/transfers/{transfer_id}/reject`, `GET /api/transfers`
- **Security & Scans:** `GET /api/security/alerts`, `POST /api/security/alerts/{alert_id}/resolve`, `POST /api/scans`
- **Attack Simulator:** `POST /api/simulator/tamper-signature`, `POST /api/simulator/unauthorised-transfer`, `POST /api/simulator/replay-transfer`, `POST /api/simulator/duplicate-scan`, `POST /api/simulator/unknown-product`, `GET /api/simulator/results`, `POST /api/simulator/reset`
- **Dashboard:** `GET /api/dashboard/stats`, `GET /api/dashboard/activity`

---

## Attack Simulation Instructions

1. Sign in (any role can run simulations; **ADMIN** can also reset demo data).
2. Navigate to **Attack Simulator** in the sidebar.
3. Click **Run All 5 Attacks** or execute individual tests:
   - **TEST 1 — Modified QR Payload:** Expects `INVALID SIGNATURE`
   - **TEST 2 — Unauthorised Custody Transfer:** Expects `TRANSFER BLOCKED`
   - **TEST 3 — Replay Attack:** Expects `DUPLICATE EVENT REJECTED`
   - **TEST 4 — Duplicate QR Scan:** Expects `SUSPICIOUS ACTIVITY ALERT`
   - **TEST 5 — Unknown Product:** Expects `UNKNOWN PRODUCT`
4. Inspect the **Execution Test Report** and check **Security Centre** to triage the generated alerts.

---

## Known Limitations

- **Local Key Storage:** Manufacturer Ed25519 private keys are stored in the local SQLite database for hackathon demonstration purposes; a production deployment should use an HSM or KMS.
- **Simulated Coordinates:** Scan locations and coordinates can be manually entered or simulated in the demo; browser-reported coordinates do not cryptographically prove physical presence.
- **SQLite Concurrency:** SQLite is used for rapid local setup; switch `DATABASE_URL` to a PostgreSQL connection string for multi-writer production workloads.

---

## Cloud Deployment (Vercel + Render + Free PostgreSQL)

### 1. Free PostgreSQL Database (Neon / Supabase / Render Postgres)
1. Create a free PostgreSQL database on **Neon** (`neon.tech`), **Supabase** (`supabase.com`), or **Render PostgreSQL**.
2. Copy the connection string (e.g. `postgresql://user:password@host/dbname?sslmode=require`).
   - `backend/app/config.py` automatically normalizes `postgres://` and `postgresql://` URLs to `postgresql+psycopg://` for SQLAlchemy.
   - Tables and India-specific demonstration data are seeded automatically on first startup.

### 2. Backend on Render
1. Push this repository to GitHub and create a **New Web Service** (or **Blueprint** using `render.yaml`) on **Render**.
2. Settings (if configuring manually):
   - **Root Directory:** `backend`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/api/health`
3. Environment Variables:
   - `DATABASE_URL` = your Neon/Supabase/Render PostgreSQL connection string
   - `JWT_SECRET_KEY` = strong random secret
   - `CORS_ORIGINS` = `https://proof-chain-tan.vercel.app`

### 3. Frontend on Vercel
1. Import the GitHub repository into **Vercel**.
2. Settings:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Environment Variable:
   - `VITE_API_URL` = `https://your-render-backend.onrender.com`
4. `frontend/vercel.json` is already configured with SPA rewrites so all client routes (`/products/MED-0901`, `/simulator`, `/demo`) work on direct page refresh.
