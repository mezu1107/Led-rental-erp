# LumenForge LED Manufacturing ERP (22-Module Full-Stack System)

Production-ready LED Manufacturing ERP covering:
1. Manufacturing Dashboard & Real-Time Analytics
2. Sales Orders & Dispatch
3. Quick Counter & B2B POS
4. Quotations & Estimation
5. LED Products & Models
6. Categories & Variants
7. Bill of Materials (BOM)
8. Workstations & Assembly Lines
9. Manufacturing Orders
10. Production Stages & Work Orders
11. Quality Control & Inspection
12. Rejected Units & Wastage
13. Raw Materials & Components
14. Finished Goods & Warehouse
15. Stock Movements Ledger
16. Suppliers & Purchase Orders (GRN)
17. Customers Directory
18. Invoices & Payments
19. Expenses & Operating Costs
20. Reports & Business Analytics
21. Employees & Workforce
22. Roles, Users & Audit Logs

## Running Locally

- **Full-Stack App (Express + SQLite + Vite on port 3000):**
  ```bash
  npm install
  npm run dev
  ```
- **Standalone Python FastAPI + Supabase Backend (`backend/`):**
  See `backend/README.md` to configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `DATABASE_URL` in `backend/.env` and start `uvicorn app.main:app --port 8000`. Set `FASTAPI_BACKEND_URL=http://localhost:8000` to proxy `/api/v1/*` directly to FastAPI.
