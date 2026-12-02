# Vision Tech — Python FastAPI Backend

Standalone Python FastAPI backend designed for Supabase PostgreSQL across all 22 Vision Tech LED Screen Rental ERP modules.

## Setup

1. Create a virtual environment and install dependencies:
   ```bash
   cd backend
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```
2. Copy `.env.example` to `.env` and populate your Supabase URL, keys, and JWT secret:
   ```bash
   cp .env.example .env
   ```
3. Run the schema migration (`backend/migrations/002_led_rental_erp.sql`) inside your Supabase SQL Editor.
4. Start FastAPI:
   ```bash
   uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}
   ```
5. To route the Node/Vite gateway to this standalone FastAPI server, set `FASTAPI_BACKEND_URL=http://localhost:8000` in your root environment.
