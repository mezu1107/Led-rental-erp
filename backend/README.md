# LumenForge LED Manufacturing ERP — Python FastAPI Backend

Standalone Python FastAPI backend designed for Supabase PostgreSQL across all 22 LED manufacturing ERP modules.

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
3. Run the schema migration (`backend/migrations/001_led_manufacturing_erp.sql`) inside your Supabase SQL Editor.
4. Start FastAPI:
   ```bash
   uvicorn app.main:app --reload --port 8000
   ```
5. To route the Node/Vite frontend gateway to this standalone FastAPI server, set `FASTAPI_BACKEND_URL=http://localhost:8000` in your root environment.
