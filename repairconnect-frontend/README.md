# RepairConnect — Frontend

React frontend for the RepairConnect platform. Connects customers who need repair services with vetted service providers.

## Tech Stack

- React (Create React App)
- lucide-react (icons)
- Stripe.js (payment UI)

## Setup

```bash
npm install
npm start
```

The dev server runs on `http://localhost:3000` and proxies API requests to the backend at `http://localhost:8081`.

## Pages

| Path | Role | Description |
|---|---|---|
| `/login` | All | Login / registration |
| `/customer/dashboard` | Customer | Submit requests, track jobs, pay invoices |
| `/provider/dashboard` | Provider | Browse open jobs, manage claimed work |
| `/admin/dashboard` | Admin | Manage users, view all requests, set platform fee |

See the [root README](../README.md) for full project documentation and setup instructions.
