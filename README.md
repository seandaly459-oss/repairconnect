# RepairConnect

A full-stack web application that connects customers who need repair services with vetted service providers. Customers submit service requests, providers browse and claim jobs, and payments are handled through Stripe. Built by a 4-person team at Rowan University for the Software Engineering capstone course.

## My Contributions

I owned the **customer-facing dashboard and experience** on this project, including:

- **Customer dashboard UI** — Built the React pages and components customers use to submit service requests, view active and past jobs, and pay invoices
- **Service request submission flow** — Implemented the form for creating requests (title, category, description, preferred date, media uploads) and wired it to the backend API
- **Job tracking views** — Built the customer-side views for tracking job lifecycle status (pending → taken → ongoing → done → closed)
- **Invoice and payment UI** — Built the customer-side invoice list and integrated the Stripe Checkout redirect flow on the frontend

Collaborated with teammates on overall app architecture and reviewed pull requests across the codebase.

## Tech Stack

- **Frontend:** React
- **Backend:** Node.js, Express
- **Database:** PostgreSQL (via the `postgres` npm package)
- **Authentication:** JWT (JSON Web Tokens), bcrypt
- **Payments:** Stripe Checkout
- **File Uploads:** multer
- **PDF Generation:** pdfkit

## Features

- **Authentication** — Registration and login for customers and providers; separate admin login via environment credentials
- **Role-based access control** — Distinct dashboards and permissions for customers, providers, and admins
- **Provider approval workflow** — New providers start in a pending state and must be approved by an admin before accessing the platform
- **Service requests** — Customers submit requests with title, category, description, preferred date, and optional media attachments (images/video)
- **Job lifecycle management** — Providers claim, start, pause, complete, and close jobs; customers can cancel pending requests
- **Invoicing** — Providers generate invoices for completed jobs; platform fee is configurable by the admin
- **Stripe payments** — Customers pay invoices via Stripe Checkout; webhook marks invoices paid on completion
- **PDF invoices** — Invoices can be downloaded as formatted PDFs
- **File uploads** — Image and video attachments for service requests and job updates (up to 20 MB each, 5 per request)
- **Notifications** — In-app notifications for job status changes, new invoices, and payment confirmations
- **Admin panel** — Manage users (approve, suspend, ban, activate), view all service requests, and configure the platform fee

## Project Structure
repairconnect-main/
├── repairconnect-backend/
│   ├── server.js               # Entry point — mounts routes and middleware
│   ├── db.js                   # PostgreSQL connection
│   ├── init.sql                # Database schema
│   ├── middleware/
│   │   └── auth.js             # requireAuth, requireAdmin, requireProvider
│   ├── lib/
│   │   ├── schema.js           # Schema migration helpers and platform settings
│   │   └── upload.js           # multer configuration and media serializer
│   ├── routes/
│   │   ├── auth.js             # POST /auth/register, /auth/login, /auth/reset-password
│   │   ├── admin.js            # GET|PUT /admin/*, user management
│   │   ├── provider.js         # GET|PUT /provider/profile, /provider/jobs, /providers
│   │   ├── customer.js         # GET|PUT /customer/profile
│   │   ├── service-requests.js # CRUD /service-requests, /jobs/:id/status
│   │   ├── invoices.js         # /invoices, /stripe/webhook, PDF generation
│   │   └── notifications.js    # GET /notifications, mark read
│   └── scripts/
│       └── list_invoices.js
└── repairconnect-frontend/
└── src/
├── pages/              # Page components per role (admin, provider, customer)
├── components/         # Shared UI components
├── services/           # API call functions
└── utils/              # Helpers and utilities

## Setup

### Prerequisites

- Node.js 18+
- PostgreSQL database

### Backend

1. Install dependencies:
```bash
   cd repairconnect-backend
   npm install
```

2. Create a `.env` file based on the required variables:
```env
   DATABASE_URL=postgresql://user:password@localhost:5432/repairconnect
   JWT_SECRET=your_jwt_secret_here
   ADMIN_EMAIL=admin@example.com
   ADMIN_PASSWORD=your_admin_password
   PORT=8081

   # Optional: platform fee (0–1, e.g. 0.05 = 5%)
   PLATFORM_FEE_PERCENT=0.05

   # Stripe (required for real payments)
   STRIPE_SECRET_KEY=sk_test_...
   STRIPE_WEBHOOK_SECRET=whsec_...

   # Optional: override redirect URLs for Stripe
   CLIENT_BASE_URL=http://localhost:3000
   STRIPE_SUCCESS_URL=http://localhost:3000/customer/dashboard?payment=success
   STRIPE_CANCEL_URL=http://localhost:3000/customer/dashboard?payment=cancel

   # Optional: enable debug pay endpoint for local development (no real Stripe)
   INVOICE_DEBUG_ENABLED=true
   INVOICE_DEBUG_SECRET=optional_secret
```

3. Initialize the database schema:
```bash
   psql $DATABASE_URL -f init.sql
```

4. Seed demo data (optional but recommended):
```bash
   npm run seed
```
   This creates three demo accounts and realistic sample data so the app looks fully functional out of the box:

   | Email | Password | Role |
   |---|---|---|
   | `customer@demo.com` | `demo123` | Customer |
   | `provider1@demo.com` | `demo123` | Provider |
   | `provider2@demo.com` | `demo123` | Provider |

   The seed script is idempotent — running it more than once will not duplicate data.

5. Start the backend:
```bash
   npm run dev   # development (auto-reload)
   npm start     # production
```

### Frontend

1. Install dependencies:
```bash
   cd repairconnect-frontend
   npm install
```

2. Start the development server:
```bash
   npm start
```

   The frontend runs on `http://localhost:3000` and proxies API requests to the backend at `http://localhost:8081`.

## Stripe Configuration

Stripe payments require both `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` to be set in the backend `.env`. For local testing you also need to expose the backend to the internet (e.g. using [ngrok](https://ngrok.com/)) so Stripe can deliver webhook events.

For local development without Stripe, set `INVOICE_DEBUG_ENABLED=true` in `.env`. This enables a `/debug/pay-invoice/:id` endpoint that immediately marks an invoice as paid, allowing you to test the full payment flow without real Stripe credentials.
