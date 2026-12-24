# SynaptiCore Python + FastAPI Backend

Complete **Python 3.11+ / FastAPI** implementation of every SynaptiCore backend API endpoint, matching the request/response contracts expected by the React/Next.js TypeScript frontend.

## Implemented Endpoints

- `GET /api/health` — Service health check
- `POST /api/materials/upload` — PDF upload (20 MB cap, `%PDF-` signature validation, `pypdf` text extraction, owner-scoped disk storage)
- `GET /api/materials/{file_id}/download` — Owner-verified PDF download
- `DELETE /api/materials/{file_id}` — Owner-verified PDF/text deletion
- `POST /api/quizzes/generate` — Parallel multi-lens batched MCQ quiz generation (`gemini-3.1-flash-lite`, structured JSON schema, deduplication)
- `POST /api/planner/recommendations` — Data-grounded study coach recommendations (`gemini-4-hydrogen`)
- `POST /api/pyq/extract-pdf` — Previous-Year Question PDF extractor (`pypdf` + `gemini-4-hydrogen`, strict year anti-hallucination rule)
- `POST /api/pyq/generate-practice` — Parallel 8-angle AI practice supplementation for remaining PYQ slots (`gemini-3.1-flash-lite`)
- `POST /api/pyq/recommendations` — Weak-chapter PYQ revision coach (`gemini-4-hydrogen`)
- `POST /api/flashcards/generate` — Active-recall flashcard deck generator from uploaded PDFs (`gemini-3.1-flash-lite`)
- `POST /api/doubts/ask` — Multimodal streaming AI Doubt Tutor over Server-Sent Events (`text/event-stream`) supporting conversation history, study note context, and image attachments

## Local Setup & Run

```bash
cd backend_python
python -m venv .venv
source .venv/bin/activate   # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env        # Set GEMINI_API_KEY
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

> **Note:** In the hosted AI Studio preview environment (`pip` unavailable, Node.js runtime only), the live app serves API routes via `server.ts` on port `3000`. Use this `backend_python/` package when running or deploying the Python + FastAPI backend externally.
