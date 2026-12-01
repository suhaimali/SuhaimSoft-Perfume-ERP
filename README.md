# SuhaimSoft Perfume Management System (ERP)

> **Manage Every Fragrance. Control Every Sale.**  
> *Presented by: Suhaim Ali VP — SuhaimSoft*

---

## 1. Executive Summary

**SuhaimSoft Perfume Business Management ERP** is a full-stack **MERN (MongoDB, Express.js, React.js, Node.js)** business management system built specifically for luxury fragrance brands, perfume boutiques, retail counters, and wholesale distributors.

All business data is stored persistently in **MongoDB** (no JSON file databases and no localStorage data storage). It provides centralized management for fragrance products & bottle variants, taxonomy catalogs, real-time warehouse stock & movement audits, supplier procurement (POs & goods receiving), quick retail billing & invoice editing, customer profiles & loyalty, financial ledgers & daily cash drawer closing, operating expenses, employee payroll, promotional coupons, executive Profit & Loss reports, and role-based access control (RBAC).

---

## 2. Technology Stack

- **Frontend**: React 19 + Vite 8
- **Styling**: Tailwind CSS v4 (clean, minimalist light ERP theme)
- **Routing & HTTP**: React Router v7, Axios (with automatic JWT refresh interceptor)
- **Charts & Visualizations**: Recharts
- **Icons**: Lucide React
- **Notifications**: React-Toastify (clean light theme with progress bar & deduplication)
- **Backend**: Node.js (ESM) & Express.js
- **Database**: **MongoDB** with Mongoose ODM & ACID replica-set transactions
  - Supports **MongoDB Atlas** or **local MongoDB** via `MONGODB_URI`
  - Automatically runs a **disk-persisted local MongoDB WiredTiger replica set** (`server/.mongodb-data/`) when `MONGODB_URI` is left blank in development so data persists across restarts with zero manual setup
- **Authentication & Security**: JWT access/refresh tokens with token-version revocation, bcrypt password hashing, Helmet, CORS, rate limiting, and `express-mongo-sanitize`
- **PDF Generation**: jsPDF + jsPDF-AutoTable (client) & PDFKit (server) for Tax Invoices and Payment Vouchers
- **Linting & Testing**: Oxlint (0 errors, 0 warnings) & Vitest + Supertest integration test suite (14 end-to-end API tests)

---

## 3. Core Modules & Features

### 1. Executive Dashboard
- Live database-backed KPIs: total fragrances, SKUs, suppliers, customers, today's sales, monthly revenue, gross margins, receivables (AR), and payables (AP).
- Low-stock and out-of-stock alerts, 6-month revenue/profit charts, top-selling variants, and recent activity feed.

### 2. Quick Billing & Invoicing (POS)
- Real-time fragrance search by perfume name, brand, SKU, or barcode scanner input.
- Quick-add cards, line-item rate/quantity editing, automatic stock validation preventing overselling, customer lookup (retail/VIP/wholesale pricing), special discounts, and coupon redemption.
- Full **Edit Tax Invoice** mode (`?editSaleId=`) with atomic stock and ledger recalculation.
- Instant Tax Invoice PDF preview, download, and native share modal.

### 3. Sales & Invoices Register
- Search, payment status filter (`Paid`, `Partial`, `Unpaid`), and date range filtering.
- View PDF tax invoice, edit full invoice in Quick Billing, quick status/notes update, process partial/full customer returns with restocking, and delete invoices.

### 4. Customers & Loyalty
- Full CRUD for **Customers** with tier filtering (`Retail`, `VIP`, `Wholesale`), balance filtering (`Balance Due`, `Settled`), loyalty points, credit limits, and full customer ledger (sales & payments history).

### 5. Products, Catalog & Inventory
- **Products & SKUs**: Multi-variant fragrance bottles (ml size, concentration, SKU, purchase/retail/wholesale pricing, olfactory notes, opening stock).
- **Brands & Families**: Manage perfume houses, fragrance families, concentration types, and standard bottle sizes.
- **Inventory & Stock**: Dual-tab **Stock Levels** & **Movement Ledger** with warehouse/status/type filters, stock adjustments, inline **Edit** & **Delete**, and immutable audit history.

### 6. Purchase Orders & Supplier Invoices
- Complete CRUD lifecycle: **Create**, **View Details**, **Edit** (full edit on pending POs; invoice/date/notes updates safely allowed after receipt), **Receive Goods** (partial or full receipt with batch numbers & delivery notes), **Cancel**, and **Delete** unreceived orders.
- Moving-average cost (MAC) and supplier balance updates automatically upon physical goods receipt.

### 7. Suppliers, Payments, Expenses & Payroll
- **Suppliers (Vendors)**: Vendor directory with purchase totals, outstanding dues, and supplier ledger modal.
- **Payments & Ledgers**: Receive customer payments (AR), pay suppliers (AP), download/share Payment Voucher PDFs, and perform **Daily Cash Closing** drawer reconciliations.
- **Operating Expenses**: Categorized expense register with KPI cards, filters, and full CRUD.
- **Employee & Payroll**: Staff directory, monthly salary payouts, salary advances/borrows, and expense linking.

### 8. Offers, Reports & Access Control
- **Discounts, Coupons & Loyalty Promotions**: Percentage or flat-amount promo codes with min-purchase and max-cap rules, one-click status toggle, and full CRUD.
- **Executive Reports**: Profit & Loss statement, Inventory Valuation report, and date-filtered Sales CSV export.
- **Access & Users (RBAC)**: Role-based permissions (`Administrator`, `Manager`, `Cashier`, `Inventory Clerk`, `Accountant`), cashier discount caps, and staff account management.

### 9. Clean Minimal Tables & Pagination
- Unified in-table footer pagination across all list views (`Showing X–Y of Z`, `Rows: 10 / 25 / 50 / 100 / All`, and page navigation controls).

---

## 4. Project Structure

```text
SuhaimSoft Perfume ERP/
├── client/                     # React 19 + Vite + Tailwind CSS v4 frontend
│   ├── public/                 # Static icons, manifest & service worker
│   └── src/
│       ├── components/         # Sidebar, Navbar, ConfirmModal, TableControls, PDF modals
│       ├── contexts/           # AuthContext & useAuth hook
│       ├── layouts/            # AppLayout shell
│       ├── pages/              # Dashboard, Billing, Sales, Customers, Products, Catalog,
│       │                       # Inventory, Purchases, Suppliers, Payments, Expenses,
│       │                       # Employees, Offers, Reports, Users, Login, NotFound
│       ├── services/           # Axios API client with JWT auto-refresh
│       └── utils/              # toast (react-toastify), pagination, pdfGenerator, token
├── server/                     # Node.js + Express + Mongoose REST API
│   ├── .env.example            # Environment configuration template
│   └── src/
│       ├── config/             # db.js (persistent MongoDB), env.js, permissions.js
│       ├── controllers/        # Modular route controllers for every ERP domain
│       ├── middleware/         # JWT auth, RBAC permissions, error handler, uploads
│       ├── models/             # Mongoose schemas (User, Role, Product, Inventory, Party,
│       │                       # Transaction, Finance, Branch, Brand, Settings)
│       ├── routes/             # Versioned REST API (/api/v1)
│       ├── scripts/            # Database seeder (seed.js)
│       ├── services/           # Transactional business logic (sale, purchase, inventory,
│       │                       # payment, report, pdf, notification, sequence)
│       ├── tests/              # Vitest + Supertest integration tests
│       └── utils/              # ApiError, helpers, logger
├── scripts/
│   └── dev.mjs                 # Concurrent server + client dev launcher
├── package.json                # Root workspace scripts
└── README.md
```

---

## 5. Default Credentials (Auto-Seeded on First Run)

| Role | Email | Password | Permissions |
| :--- | :--- | :--- | :--- |
| **Administrator** | `admin@suhaimsoft.com` | `Admin@12345` | Full unrestricted access to all modules, users, and finances |
| **Cashier / Staff** | `cashier@suhaimsoft.com` | `Cashier@12345` | Quick Billing, Customers, Sales viewing, and receipt printing |

*(Quick demo login buttons are also provided on the Login screen.)*

---

## 6. Getting Started

### Prerequisites
- **Node.js** `>= 20.x`
- **npm** `>= 10.x`
- *(Optional)* Local MongoDB or MongoDB Atlas URI

### Installation & Running

1. **Install dependencies**:
   ```bash
   cd server && npm install
   cd ../client && npm install
   cd ..
   ```

2. **Configure environment variables**:
   Copy `server/.env.example` to `server/.env`.
   - To connect to **MongoDB Atlas** or a **local MongoDB server**, set:
     ```env
     MONGODB_URI=mongodb://127.0.0.1:27017/suhaimsoft_perfume
     ```
   - Or leave `MONGODB_URI=` blank in development — the server automatically launches a **persistent local MongoDB WiredTiger replica set** stored in `server/.mongodb-data/` so all records persist across restarts.

3. **Run Server & Client together**:
   ```bash
   npm run dev
   ```
   - Backend API: `http://localhost:5000`
   - Frontend App: `http://localhost:5173`

   *(You can also run them separately via `npm run dev:server` and `npm run dev:client`.)*

---

## 7. Scripts, Quality Checks & Testing

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start backend API and Vite frontend concurrently |
| `npm run build` | Build optimized production bundle (`client/dist`) |
| `npm test` | Run all 14 backend Vitest + Supertest API integration tests |
| `npm run seed` | Manually run the database seeder |
| `npm --prefix client run lint` | Run Oxlint static analysis across frontend source |

---

*Built with care by Suhaim Ali VP — SuhaimSoft.*
