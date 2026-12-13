# PharmaCare – Stage 3 (MVP Implementation & Testing)

Software Engineering (901341) – Al al-Bayt University
Mini Pharmacy Medication Inventory & Dispensing System

Backend for the PharmaCare MVP: CRUD operations and business rules for the 5 approved
requirements (FR-1 to FR-5), built on the 4-table design from Stage 2.

## Team

| Name | ID | Role |
|------|----|------|
| Tareq Sami Mousa Al-Suwaidat | 2200901152 | Team Leader – Analysis & Use Cases |
| Malek Jamal Mohammad Al-Rawajfeh | 2350908003 | Architecture & Database Design |
| Amer Ibrahim Nafez Al-Nsasra | 2400902043 | Backend CRUD & Business Logic |
| Faisal Hussein Mohammad Al-Anouz | 2200902339 | Frontend UI & User Flows |
| Mustafa Ayyoub Suleiman Abu Ghoraibeh | 2300908126 | Testing, QA & Documentation |

## Tech stack

- Node.js 22+ (tested on Node 24) and Express (REST API)
- SQLite via Node.js built-in `node:sqlite` (no external DB server needed). Stage 2 left the choice
  between MySQL and SQL Server open; we used SQLite for the MVP so anyone can run it without
  installing a DB server. The schema uses standard SQL types, so moving it to MySQL later needs
  only small changes (`AUTOINCREMENT` -> `AUTO_INCREMENT`).
- Node.js built-in test runner (`node --test`) for unit / API tests
- Passwords hashed with `node:crypto` (`scrypt` + per-user random salt + timing-safe comparison)

## Project structure

```
database/
  schema.sql             4 tables + constraints + indexes
  seed.sql               demo medications
src/
  app.js                 API routes (presentation tier) + server-side RBAC
  db.js                  database connection (data tier)
  errors.js              domain error classes (400 / 403 / 404)
  validation.js          shared input & date validation helpers
  seed.js                creates a demo database
  auth/authService.js           login, password hashing, role check
  catalog/medicationService.js  FR-1 medication CRUD, FR-2 search + status
  transactions/dispensingService.js  FR-3 dispensing (atomic transaction)
  transactions/stockService.js       FR-4 IN / ADJUST movements + log
  admin/userService.js          FR-5 user accounts
  admin/reportsService.js       FR-5 dispensing log with filters
tests/                   53 test cases (TC-01 .. TC-50)
```

The layers follow the Stage 2 three-tier design: routes in `app.js` don't run SQL. They
check the session and role, then call a service. The services hold the validation and business
rules and talk to the database.

## How to run

```bash
npm install

# create demo database (database/pharmacare.db)
npm run seed

# start the API on http://127.0.0.1:5000
npm start

# run the tests
npm test
```

Demo accounts (created by `src/seed.js`):

| username | password | role | note |
|----------|----------|------|------|
| admin | admin123 | Admin | |
| ahmad | ahmad123 | Pharmacist | |
| olduser | old12345 | Pharmacist | deactivated, login is blocked |

## API endpoints

| Method | Endpoint | Role | FR |
|--------|----------|------|----|
| POST | /api/login, /api/logout | all | NFR-3 |
| GET | /api/me | Admin, Pharmacist | NFR-3 |
| GET | /api/medications, /api/medications/:id | Admin, Pharmacist | FR-1 |
| POST | /api/medications | Admin | FR-1 |
| PUT | /api/medications/:id | Admin | FR-1 |
| DELETE | /api/medications/:id | Admin | FR-1 |
| GET | /api/medications/search?q= | Admin, Pharmacist | FR-2 |
| POST | /api/dispense | Admin, Pharmacist | FR-3 |
| POST | /api/stock-movements | Admin | FR-4 |
| GET | /api/stock-movements?medication_id=&type= | Admin | FR-4 |
| GET, POST | /api/users | Admin | FR-5 |
| PUT | /api/users/:id | Admin | FR-5 |
| PATCH | /api/users/:id/status | Admin | FR-5 |
| GET | /api/dispensing-orders?from=&to=&medication_id=&user_id= | Admin (all), Pharmacist (own) | FR-5 |

Example:

```bash
curl -c cookie.txt -X POST http://127.0.0.1:5000/api/login \
     -H "Content-Type: application/json" -d '{"username":"ahmad","password":"ahmad123"}'

curl -b cookie.txt -X POST http://127.0.0.1:5000/api/dispense \
     -H "Content-Type: application/json" -d '{"medication_id":1,"quantity":2}'
```

## Business rules implemented

- **Medication status** is calculated, not stored: Expired → Out of Stock → Low (qty ≤ reorder level) → Available.
- **Dispensing (FR-3 / NFR-4):** rejected if the medication is expired, out of stock or the quantity is not enough.
  The order insert, the quantity deduction and the OUT movement run in one transaction; any error rolls back all three.
- **Delete medication:** only allowed if it has no dispensing orders or stock movements.
- **Quantity** can't be edited from the medication form. It changes only through IN / ADJUST movements or dispensing.
- **ADJUST** can be negative (damaged/lost items) but can't make the balance go below zero.
- **OUT** movements can't be added manually, only by dispensing.
- **RBAC (NFR-3)** is checked on the server for every request. A deactivated user can't log in,
  and if an admin deactivates someone during their session, their next request is rejected.

## Requirement → test mapping

| Requirement | Test file | Test cases |
|-------------|-----------|------------|
| NFR-3 Security | tests/auth.test.js | TC-01 – TC-07 |
| FR-1 Medications CRUD | tests/medications.test.js | TC-08 – TC-19 |
| FR-2 Search & status | tests/medications.test.js | TC-20 – TC-24 |
| FR-3 Dispensing, NFR-4 | tests/dispensing.test.js | TC-25 – TC-33 |
| FR-4 Stock movements | tests/stock_and_admin.test.js | TC-34 – TC-40 |
| FR-5 Users & log | tests/stock_and_admin.test.js | TC-41 – TC-49 |
| NFR-2 Performance | tests/performance.test.js | TC-50 |

## Out of scope (MVP)

Insurance, payments, supplier integration, mobile app and e-prescriptions, as agreed in Stage 1.
