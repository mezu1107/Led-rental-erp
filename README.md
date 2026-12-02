# Vision Tech ERP (LED Screen Rental & Event Logistics System)

Production-ready **Vision Tech** LED Screen Rental Business Management ERP with 22 integrated modules plus dedicated POS Terminal, Products Catalog, and Invoices workspaces.

## Running Locally

- **Full-Stack App (Express + SQLite + Vite on port 3000):**
  ```bash
  npm install
  npm run dev
  ```
- **Standalone Python FastAPI + Supabase Backend (`backend/`):**
  See `backend/README.md` to configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `DATABASE_URL` in `backend/.env` and start `uvicorn app.main:app --port 8000`. Set `FASTAPI_BACKEND_URL=http://localhost:8000` to proxy `/api/v1/*` directly to FastAPI.

## Split Cloud Deployment (Frontend on Vercel + Backend on Railway)

- **Vercel (Frontend):** Build command `npm run build`, Output directory `dist`, Environment variable `VITE_API_BASE_URL=https://your-backend.up.railway.app`.
- **Railway (Backend):** Set `PORT`, `ERP_JWT_SECRET`, and `CORS_ORIGINS=https://your-frontend.vercel.app`.
