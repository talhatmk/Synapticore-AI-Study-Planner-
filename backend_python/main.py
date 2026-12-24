from __future__ import annotations

import asyncio
import base64
import io
import json
import os
import random
import re
import secrets
import time
from pathlib import Path
from typing import Any, Literal

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
import firebase_admin
from firebase_admin import auth as firebase_auth
from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from pypdf import PdfReader

load_dotenv()

APP_DIR = Path(__file__).resolve().parent
ROOT_DIR = APP_DIR.parent
UPLOADS_ROOT = Path(os.environ.get("UPLOADS_DIR") or (ROOT_DIR / "uploads")).resolve()
UPLOADS_ROOT.mkdir(parents=True, exist_ok=True)

SAFE_ID_REGEX = re.compile(r"^[a-zA-Z0-9_-]{1,128}$")
MAX_PDF_BYTES = 20 * 1024 * 1024
ALLOWED_IMAGE_MIMES = {"image/png", "image/jpeg", "image/webp"}
TRANSIENT_AI_RE = re.compile(
    r"\b(429|502|503|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|ECONNRESET|ETIMEDOUT",
    re.IGNORECASE,
)


def _load_firebase_project_id() -> str | None:
    env_pid = os.environ.get("FIREBASE_PROJECT_ID", "").strip()
    if env_pid:
        return env_pid
    cfg_path = ROOT_DIR / "firebase-applet-config.json"
    if cfg_path.is_file():
        try:
            data = json.loads(cfg_path.read_text(encoding="utf-8"))
            pid = str(data.get("projectId") or "").strip()
            return pid or None
        except Exception:
            return None
    return None


if not firebase_admin._apps:
    project_id = _load_firebase_project_id()
    firebase_admin.initialize_app(
        options={"projectId": project_id} if project_id else None,
    )


def _get_genai_client() -> genai.Client:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="AI service is unavailable (missing GEMINI_API_KEY in server environment).",
        )
    return genai.Client(api_key=api_key)


def _sanitize_user_folder(uid: str) -> Path:
    safe_uid = re.sub(r"[^a-zA-Z0-9_-]", "_", uid)[:96]
    if not safe_uid:
        raise HTTPException(status_code=400, detail="Invalid caller identifier.")
    user_dir = (UPLOADS_ROOT / safe_uid).resolve()
    uploads_prefix = str(UPLOADS_ROOT) + os.sep
    if not str(user_dir).startswith(uploads_prefix):
        raise HTTPException(status_code=400, detail="Invalid storage path.")
    user_dir.mkdir(parents=True, exist_ok=True)
    return user_dir


def _resolve_user_artifact(uid: str, file_id: str, ext: str) -> Path:
    if not SAFE_ID_REGEX.match(file_id):
        raise HTTPException(status_code=400, detail="Invalid file identifier.")
    user_dir = _sanitize_user_folder(uid)
    target = (user_dir / f"{file_id}{ext}").resolve()
    dir_prefix = str(user_dir) + os.sep
    if not str(target).startswith(dir_prefix):
        raise HTTPException(status_code=400, detail="Invalid file path.")
    return target


async def resolve_caller_identity(
    authorization: str | None = Header(default=None),
    x_demo_workspace: str | None = Header(default=None),
) -> str:
    if authorization and authorization.startswith("Bearer "):
        token = authorization[len("Bearer ") :].strip()
        try:
            decoded = await asyncio.to_thread(firebase_auth.verify_id_token, token)
            uid = str(decoded.get("uid") or "").strip()
            if uid:
                return uid
        except Exception as exc:
            raise HTTPException(
                status_code=401,
                detail="Invalid or expired authentication token.",
            ) from exc

    if (
        x_demo_workspace
        and SAFE_ID_REGEX.match(x_demo_workspace)
        and x_demo_workspace.startswith("demo_")
    ):
        return x_demo_workspace

    raise HTTPException(status_code=401, detail="Authentication required.")


def format_ai_error_message(err: Exception) -> str:
    raw = str(err or "")
    json_start = raw.find("{")
    if json_start != -1:
        try:
            parsed = json.loads(raw[json_start:])
            err_obj = parsed.get("error") or {}
            code = err_obj.get("code")
            status = err_obj.get("status")
            message = err_obj.get("message")
            if code == 503 or status == "UNAVAILABLE":
                return "AI model is temporarily experiencing high demand. Please click Retry in a moment."
            if code == 429:
                return "AI rate limit reached briefly. Please wait a few seconds and retry."
            if message:
                return str(message)
        except Exception:
            pass
    if re.search(r"503|UNAVAILABLE|high demand|overloaded", raw, re.IGNORECASE):
        return "AI model is temporarily experiencing high demand. Please click Retry in a moment."
    if re.search(r"429|RESOURCE_EXHAUSTED|rate limit", raw, re.IGNORECASE):
        return "AI rate limit reached briefly. Please wait a few seconds and retry."
    return raw or "AI service is temporarily unavailable. Please retry."


async def call_gemini_with_retry(coro_factory: Any, max_retries: int = 1) -> Any:
    last_err: Exception | None = None
    for attempt in range(max_retries + 1):
        try:
            return await coro_factory()
        except Exception as exc:
            last_err = exc
            if attempt == max_retries or not TRANSIENT_AI_RE.search(str(exc)):
                raise
            delay_s = 0.35 * (attempt + 1) + random.uniform(0, 0.15)
            await asyncio.sleep(delay_s)
    assert last_err is not None
    raise last_err


def split_into_batch_sizes(total_count: int, max_batch_size: int = 6) -> list[int]:
    safe_total = max(0, int(total_count))
    if safe_total == 0:
        return []
    safe_cap = max(1, int(max_batch_size))
    batch_count = (safe_total + safe_cap - 1) // safe_cap
    base_size = safe_total // batch_count
    remainder = safe_total % batch_count
    return [base_size + (1 if i < remainder else 0) for i in range(batch_count)]


def dedupe_questions_by_text(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: set[str] = set()
    unique: list[dict[str, Any]] = []
    for item in items:
        key = re.sub(r"\s+", " ", str(item.get("questionText", "")).strip().lower())
        if not key or key in seen:
            continue
        seen.add(key)
        unique.append(item)
    return unique


async def run_in_pool(task_factories: list[Any], concurrency: int = 5) -> list[Any]:
    semaphore = asyncio.Semaphore(max(1, concurrency))

    async def _run_one(factory: Any) -> Any:
        async with semaphore:
            return await factory()

    return await asyncio.gather(*(_run_one(f) for f in task_factories), return_exceptions=True)


def _extract_pdf_text(pdf_bytes: bytes) -> tuple[str, int]:
    if not pdf_bytes[:5].startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid PDF document.")
    reader = PdfReader(io.BytesIO(pdf_bytes))
    page_count = max(1, len(reader.pages))
    chunks = [(page.extract_text() or "") for page in reader.pages]
    raw_text = re.sub(r"\s+", " ", " ".join(chunks)).strip()
    return raw_text, page_count


# --- Pydantic Request Schemas ---
class GenerateQuizRequest(BaseModel):
    serverFileId: str | None = Field(default=None, max_length=128)
    extractedText: str | None = Field(default=None, max_length=250000)
    materialTitle: str | None = Field(default="Study Material", max_length=200)
    subjectName: str | None = Field(default="General", max_length=120)
    difficulty: Literal["easy", "medium", "hard", "mixed"] = "mixed"
    questionCount: int = Field(default=5, ge=1, le=50)


class SummaryRequest(BaseModel):
    summary: Any


class GeneratePyqPracticeRequest(BaseModel):
    examName: str = Field(default="Competitive Exam", max_length=120)
    subjectName: str = Field(default="Mathematics", max_length=120)
    topicName: str = Field(default="ALL", max_length=160)
    difficulty: Literal["easy", "medium", "hard", "mixed"] = "mixed"
    count: int = Field(default=5, ge=1, le=50)
    excludePrompts: list[str] = Field(default_factory=list)


class GenerateFlashcardsRequest(BaseModel):
    serverFileId: str | None = Field(default=None, max_length=128)
    extractedText: str | None = Field(default=None, max_length=250000)
    materialTitle: str | None = Field(default="Study Material", max_length=200)
    subjectName: str | None = Field(default="General", max_length=120)
    cardCount: int = Field(default=10, ge=1, le=30)
    focusMode: Literal["mixed", "key_concepts", "definitions", "exam_traps"] = "mixed"


class DoubtHistoryTurn(BaseModel):
    role: str
    content: str


class DoubtImageAttachment(BaseModel):
    mimeType: str | None = None
    dataBase64: str | None = None


class DoubtStudentContext(BaseModel):
    upcomingExams: list[str] = Field(default_factory=list)
    weakTopics: list[str] = Field(default_factory=list)


class AskDoubtRequest(BaseModel):
    message: str | None = ""
    history: list[DoubtHistoryTurn] = Field(default_factory=list)
    subjectName: str | None = Field(default=None, max_length=120)
    examName: str | None = Field(default=None, max_length=120)
    contextLabel: str | None = Field(default=None, max_length=240)
    materialServerFileId: str | None = Field(default=None, max_length=128)
    materialTitle: str | None = Field(default=None, max_length=200)
    materialPreviewText: str | None = Field(default=None, max_length=20000)
    imageAttachment: DoubtImageAttachment | None = None
    studentContext: DoubtStudentContext | None = None


# --- FastAPI Application ---
app = FastAPI(title="SynaptiCore API", version="1.0.0")

allowed_origins = [
    origin.strip()
    for origin in os.environ.get(
        "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Demo-Workspace"],
)


@app.get("/api/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "synapticore-python-fastapi"}


@app.post("/api/materials/upload")
async def upload_study_material(
    file: UploadFile = File(...),
    uid: str = Depends(resolve_caller_identity),
) -> dict[str, Any]:
    filename = os.path.basename(file.filename or "document.pdf")
    if file.content_type != "application/pdf" and not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files (.pdf) are supported.")

    pdf_bytes = await file.read()
    if len(pdf_bytes) > MAX_PDF_BYTES:
        raise HTTPException(status_code=400, detail="PDF file exceeds the 20 MB upload limit.")

    raw_text, page_count = await asyncio.to_thread(_extract_pdf_text, pdf_bytes)
    if len(raw_text) < 30:
        raise HTTPException(
            status_code=422,
            detail="Could not extract readable text from this PDF. Please upload a text-based PDF rather than a scanned image.",
        )

    file_id = f"mat_{int(time.time() * 1000)}_{secrets.token_hex(4)}"
    pdf_path = _resolve_user_artifact(uid, file_id, ".pdf")
    txt_path = _resolve_user_artifact(uid, file_id, ".txt")
    await asyncio.to_thread(pdf_path.write_bytes, pdf_bytes)
    await asyncio.to_thread(txt_path.write_text, raw_text, "utf-8")

    return {
        "serverFileId": file_id,
        "fileName": filename,
        "fileSizeBytes": len(pdf_bytes),
        "pageCount": page_count,
        "extractedTextPreview": raw_text[:3500],
        "totalExtractedChars": len(raw_text),
    }


@app.get("/api/materials/{file_id}/download")
async def download_material(
    file_id: str,
    name: str | None = Query(default=None),
    uid: str = Depends(resolve_caller_identity),
) -> FileResponse:
    pdf_path = _resolve_user_artifact(uid, file_id, ".pdf")
    if not pdf_path.is_file():
        raise HTTPException(status_code=404, detail="PDF file not found on server.")
    download_name = os.path.basename(name.strip()) if name and name.strip() else f"{file_id}.pdf"
    safe_header_name = re.sub(r'["\r\n]', "", download_name)
    return FileResponse(
        path=pdf_path,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{safe_header_name}"'},
    )


@app.delete("/api/materials/{file_id}")
async def delete_material(
    file_id: str,
    uid: str = Depends(resolve_caller_identity),
) -> dict[str, bool]:
    for ext in (".pdf", ".txt"):
        target = _resolve_user_artifact(uid, file_id, ext)
        if target.is_file():
            await asyncio.to_thread(target.unlink)
    return {"deleted": True}


@app.post("/api/quizzes/generate")
async def generate_quiz(
    body: GenerateQuizRequest,
    uid: str = Depends(resolve_caller_identity),
) -> dict[str, Any]:
    client = _get_genai_client()
    count = min(15, max(3, int(body.questionCount)))

    source_content = (body.extractedText or "").strip()
    if body.serverFileId and SAFE_ID_REGEX.match(body.serverFileId):
        txt_path = _resolve_user_artifact(uid, body.serverFileId, ".txt")
        if txt_path.is_file():
            source_content = await asyncio.to_thread(txt_path.read_text, "utf-8")

    if len(source_content) < 40:
        raise HTTPException(
            status_code=400,
            detail="Insufficient study material content to generate grounded questions. Please select a material with readable text.",
        )

    trimmed_context = source_content[:12000]
    batch_sizes = split_into_batch_sizes(count, 6)
    batch_lenses = [
        "Core concepts, definitions, and direct mechanisms",
        "Applied problem-solving, comparisons, and reasoning",
        "Subtle distinctions, edge cases, and multi-concept synthesis",
    ]
    diff_rule = (
        f" (all {body.difficulty})"
        if body.difficulty != "mixed"
        else " (mix easy, medium, and hard)"
    )

    quiz_schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "questions": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "questionText": types.Schema(type=types.Type.STRING),
                        "options": types.Schema(
                            type=types.Type.ARRAY,
                            items=types.Schema(type=types.Type.STRING),
                        ),
                        "correctIndex": types.Schema(type=types.Type.INTEGER),
                        "explanation": types.Schema(type=types.Type.STRING),
                        "difficulty": types.Schema(type=types.Type.STRING),
                        "relatedTopic": types.Schema(type=types.Type.STRING),
                    },
                    required=[
                        "questionText",
                        "options",
                        "correctIndex",
                        "explanation",
                        "difficulty",
                        "relatedTopic",
                    ],
                ),
            )
        },
        required=["questions"],
    )

    def _make_batch_task(batch_idx: int, batch_count: int):
        async def _run() -> list[dict[str, Any]]:
            lens = batch_lenses[batch_idx % len(batch_lenses)]
            prompt = (
                f"Generate exactly {batch_count} distinct multiple-choice quiz questions strictly grounded in the study material below.\n\n"
                f"Material Title: {body.materialTitle or 'Study Material'}\n"
                f"Subject: {body.subjectName or 'General'}\n"
                f"Requested Difficulty: {body.difficulty}\n"
                f"Batch Focus ({batch_idx + 1}/{len(batch_sizes)}): {lens}\n\n"
                "Rules:\n"
                "1. Every question MUST be directly answerable from the provided study material text.\n"
                "2. Provide exactly 4 clear, concise options per question.\n"
                "3. correctIndex must be an integer 0, 1, 2, or 3 matching the correct option.\n"
                "4. Keep explanation concise (1-2 sentences, under 30 words).\n"
                f'5. Tag difficulty as "easy", "medium", or "hard"{diff_rule}, plus a short relatedTopic.\n\n'
                f"STUDY MATERIAL CONTENT:\n{trimmed_context}"
            )
            response = await call_gemini_with_retry(
                lambda: client.aio.models.generate_content(
                    model="gemini-3.1-flash-lite",
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        thinking_config=types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL),
                        system_instruction="You are a fast, precise academic assessment architect. Output strictly valid compact JSON matching the requested schema with crisp questions and concise 1-2 sentence explanations.",
                        response_mime_type="application/json",
                        response_schema=quiz_schema,
                    ),
                )
            )
            raw_json = (response.text or "").strip()
            if not raw_json:
                raise RuntimeError("AI model returned an empty response while generating quiz questions.")
            parsed = json.loads(raw_json)
            questions = parsed.get("questions")
            return questions if isinstance(questions, list) else []

        return _run

    try:
        results = await run_in_pool(
            [_make_batch_task(i, sz) for i, sz in enumerate(batch_sizes)],
            concurrency=4,
        )
        fulfilled: list[dict[str, Any]] = []
        first_err: Exception | None = None
        for r in results:
            if isinstance(r, Exception):
                first_err = first_err or r
            elif isinstance(r, list):
                fulfilled.extend(r)
        if not fulfilled and first_err is not None:
            raise first_err

        ts = int(time.time() * 1000)
        validated_raw: list[dict[str, Any]] = []
        for idx, q in enumerate(fulfilled):
            if not isinstance(q, dict):
                continue
            q_text = q.get("questionText")
            opts = q.get("options")
            c_idx = q.get("correctIndex")
            expl = q.get("explanation")
            if not isinstance(q_text, str) or not q_text.strip():
                continue
            if not isinstance(opts, list) or len(opts) != 4:
                continue
            if any(not isinstance(o, str) or not o.strip() for o in opts):
                continue
            if not isinstance(c_idx, int) or isinstance(c_idx, bool) or not (0 <= c_idx <= 3):
                continue
            if not isinstance(expl, str) or not expl.strip():
                continue
            q_diff = q.get("difficulty")
            norm_diff = (
                q_diff
                if q_diff in ("easy", "medium", "hard")
                else ("medium" if body.difficulty == "mixed" else body.difficulty)
            )
            validated_raw.append(
                {
                    "id": f"qq_{ts}_{idx}",
                    "questionText": q_text.strip(),
                    "options": [o.strip() for o in opts],
                    "correctIndex": c_idx,
                    "explanation": expl.strip(),
                    "difficulty": norm_diff,
                    "relatedTopic": str(q.get("relatedTopic") or body.subjectName or "Core Concept").strip(),
                }
            )

        validated = dedupe_questions_by_text(validated_raw)[:count]
        if not validated:
            raise HTTPException(
                status_code=502,
                detail="AI model response failed question validation. Please retry generating the quiz.",
            )
        return {"questions": validated}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=format_ai_error_message(exc)) from exc


@app.post("/api/planner/recommendations")
async def planner_recommendations(
    body: SummaryRequest,
    _uid: str = Depends(resolve_caller_identity),
) -> dict[str, Any]:
    if not body.summary:
        raise HTTPException(status_code=400, detail="Student study summary is required.")
    client = _get_genai_client()
    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "recommendations": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "title": types.Schema(type=types.Type.STRING),
                        "rationale": types.Schema(type=types.Type.STRING),
                        "actionStep": types.Schema(type=types.Type.STRING),
                    },
                    required=["title", "rationale", "actionStep"],
                ),
            )
        },
        required=["recommendations"],
    )
    try:
        response = await call_gemini_with_retry(
            lambda: client.aio.models.generate_content(
                model="gemini-4-hydrogen",
                contents=(
                    "Analyze this student's actual study records and return 3 concise, actionable study "
                    "recommendations grounded strictly in the provided data (never invent missing scores or exams):\n"
                    f"{json.dumps(body.summary)}"
                ),
                config=types.GenerateContentConfig(
                    thinking_config=types.ThinkingConfig(thinking_level=types.ThinkingLevel.LOW),
                    system_instruction="You are an academic study coach. Output JSON with 3 concrete, data-backed recommendations.",
                    response_mime_type="application/json",
                    response_schema=schema,
                ),
            )
        )
        parsed = json.loads((response.text or "{}").strip())
        recs = parsed.get("recommendations")
        if not isinstance(recs, list) or not recs:
            raise HTTPException(
                status_code=502,
                detail="Could not generate recommendations right now. Please retry.",
            )
        return {"recommendations": recs[:4]}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=format_ai_error_message(exc)) from exc


@app.post("/api/pyq/extract-pdf")
async def extract_pyq_pdf(
    file: UploadFile = File(...),
    examName: str = Form(default=""),
    subjectName: str = Form(default=""),
    topicName: str = Form(default=""),
    examYear: str = Form(default=""),
    uid: str = Depends(resolve_caller_identity),
) -> dict[str, Any]:
    client = _get_genai_client()
    filename = os.path.basename(file.filename or "pyq.pdf")
    if file.content_type != "application/pdf" and not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files (.pdf) are supported.")

    pdf_bytes = await file.read()
    if len(pdf_bytes) > MAX_PDF_BYTES:
        raise HTTPException(status_code=400, detail="PDF file exceeds the 20 MB upload limit.")

    raw_text, page_count = await asyncio.to_thread(_extract_pdf_text, pdf_bytes)
    if len(raw_text) < 40:
        raise HTTPException(
            status_code=422,
            detail="Could not extract readable text from this PYQ PDF. Please upload a text-based PDF rather than a scanned image.",
        )

    default_exam = examName.strip() or "Uploaded Exam"
    default_subject = subjectName.strip() or "General"
    default_topic = topicName.strip()
    tagged_year: int | None = None
    if examYear.strip().isdigit():
        yr = int(examYear.strip())
        if 1980 <= yr <= 2030:
            tagged_year = yr

    file_id = f"pyq_{int(time.time() * 1000)}_{secrets.token_hex(4)}"
    pdf_path = _resolve_user_artifact(uid, file_id, ".pdf")
    txt_path = _resolve_user_artifact(uid, file_id, ".txt")
    await asyncio.to_thread(pdf_path.write_bytes, pdf_bytes)
    await asyncio.to_thread(txt_path.write_text, raw_text, "utf-8")

    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "questions": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "questionText": types.Schema(type=types.Type.STRING),
                        "options": types.Schema(
                            type=types.Type.ARRAY,
                            items=types.Schema(type=types.Type.STRING),
                        ),
                        "correctIndex": types.Schema(type=types.Type.INTEGER),
                        "explanation": types.Schema(type=types.Type.STRING),
                        "difficulty": types.Schema(type=types.Type.STRING),
                        "topicName": types.Schema(type=types.Type.STRING),
                        "examYear": types.Schema(type=types.Type.INTEGER, nullable=True),
                    },
                    required=[
                        "questionText",
                        "options",
                        "correctIndex",
                        "explanation",
                        "difficulty",
                        "topicName",
                    ],
                ),
            )
        },
        required=["questions"],
    )

    trimmed_text = raw_text[:26000]
    prompt = (
        "Extract all multiple-choice questions (up to 35 questions) present in the uploaded Previous Year Question (PYQ) PDF text below.\n\n"
        "User-provided paper tags (use as defaults only when a question does not explicitly specify its own):\n"
        f"- Default Examination: {default_exam}\n"
        f"- Default Subject: {default_subject}\n"
        f"- Default Chapter/Topic: {default_topic or 'Infer specific chapter/topic from each question'}\n"
        f"- Default Year (only if explicitly tagged by user): {tagged_year if tagged_year is not None else 'None provided'}\n\n"
        "CRITICAL AUTHENTICITY RULES:\n"
        "1. Preserve the original question wording, options, and correct answer faithfully from the PDF text. Do NOT invent new unrelated questions.\n"
        "2. Provide exactly 4 options per question. Skip questions that do not have 4 identifiable options in the text.\n"
        "3. For examYear: ONLY set examYear to a 4-digit year integer (1980–2030) if that year is explicitly printed in the PDF text next to the question/paper header OR provided in Default Year above. If no year is explicitly stated, set examYear to null. NEVER guess or invent a year.\n"
        "4. Set correctIndex (0..3) accurately from any answer key in the PDF or standard domain verification, and provide a concise step-by-step explanation.\n"
        '5. Tag difficulty as "easy", "medium", or "hard", and topicName as the specific chapter.\n\n'
        f"PDF TEXT:\n{trimmed_text}"
    )

    try:
        response = await call_gemini_with_retry(
            lambda: client.aio.models.generate_content(
                model="gemini-4-hydrogen",
                contents=prompt,
                config=types.GenerateContentConfig(
                    thinking_config=types.ThinkingConfig(thinking_level=types.ThinkingLevel.LOW),
                    system_instruction="You are a meticulous exam paper parser. Extract authentic MCQs verbatim from the supplied PDF text without inventing missing exam years.",
                    response_mime_type="application/json",
                    response_schema=schema,
                ),
            )
        )
        raw_json = (response.text or "").strip()
        if not raw_json:
            raise HTTPException(
                status_code=502,
                detail="AI extractor returned an empty response. Please retry uploading.",
            )
        extracted = json.loads(raw_json)
        raw_questions = extracted.get("questions") if isinstance(extracted, dict) else []
        if not isinstance(raw_questions, list):
            raw_questions = []

        source_label = f"Uploaded PYQ PDF: {filename}"
        ts = int(time.time() * 1000)
        validated: list[dict[str, Any]] = []
        for idx, q in enumerate(raw_questions):
            if len(validated) >= 35 or not isinstance(q, dict):
                break
            q_text = q.get("questionText")
            opts = q.get("options")
            c_idx = q.get("correctIndex")
            expl = q.get("explanation")
            if not isinstance(q_text, str) or not q_text.strip():
                continue
            if not isinstance(opts, list) or len(opts) != 4:
                continue
            if any(not isinstance(o, str) or not o.strip() for o in opts):
                continue
            if not isinstance(c_idx, int) or isinstance(c_idx, bool) or not (0 <= c_idx <= 3):
                continue
            if not isinstance(expl, str) or not expl.strip():
                continue
            q_diff = q.get("difficulty")
            norm_diff = q_diff if q_diff in ("easy", "medium", "hard") else "medium"
            raw_year = q.get("examYear")
            resolved_year = (
                raw_year
                if isinstance(raw_year, int) and not isinstance(raw_year, bool) and 1980 <= raw_year <= 2030
                else tagged_year
            )
            validated.append(
                {
                    "id": f"pyqq_{ts}_{idx}_{secrets.token_hex(2)}",
                    "examName": default_exam,
                    "subjectName": default_subject,
                    "topicName": str(q.get("topicName") or default_topic or "General").strip()[:140],
                    "examYear": resolved_year,
                    "questionText": q_text.strip()[:1900],
                    "options": [o.strip() for o in opts],
                    "correctIndex": c_idx,
                    "explanation": expl.strip()[:2400],
                    "difficulty": norm_diff,
                    "marks": 1,
                    "isAuthenticPyq": True,
                    "sourceLabel": source_label[:220],
                }
            )

        if not validated:
            raise HTTPException(
                status_code=422,
                detail="No valid 4-option MCQs could be extracted from this PDF. Ensure the file contains readable MCQ questions.",
            )

        return {
            "serverFileId": file_id,
            "fileName": filename,
            "pageCount": page_count,
            "examName": default_exam,
            "subjectName": default_subject,
            "examYear": tagged_year,
            "questions": validated,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=format_ai_error_message(exc)) from exc


@app.post("/api/pyq/generate-practice")
async def generate_pyq_practice(
    body: GeneratePyqPracticeRequest,
    _uid: str = Depends(resolve_caller_identity),
) -> dict[str, Any]:
    client = _get_genai_client()
    target_count = min(50, max(1, int(body.count)))
    topic_focus = (
        body.topicName
        if body.topicName and body.topicName != "ALL"
        else f"all major chapters of {body.subjectName}"
    )

    batch_sizes = split_into_batch_sizes(target_count, 7)
    batch_angles = [
        "Core definitions, standard formulas, and direct conceptual checks",
        "Numerical problem-solving and multi-step exam calculations",
        "Conceptual traps, boundary cases, and property comparisons",
        "Applied exam scenarios and mixed-concept problems",
        "High-yield speed-drill variants and rapid transformations",
        "Theorem applications and inverse reasoning",
        "Analytical reasoning and tricky distractor patterns",
        "Synthesis problems combining key sub-concepts",
    ]
    exclude_list = body.excludePrompts[:10]
    diff_rule = (
        f" (all {body.difficulty})" if body.difficulty != "mixed" else " (balanced mix)"
    )

    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "questions": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "questionText": types.Schema(type=types.Type.STRING),
                        "options": types.Schema(
                            type=types.Type.ARRAY,
                            items=types.Schema(type=types.Type.STRING),
                        ),
                        "correctIndex": types.Schema(type=types.Type.INTEGER),
                        "explanation": types.Schema(type=types.Type.STRING),
                        "difficulty": types.Schema(type=types.Type.STRING),
                        "topicName": types.Schema(type=types.Type.STRING),
                    },
                    required=[
                        "questionText",
                        "options",
                        "correctIndex",
                        "explanation",
                        "difficulty",
                        "topicName",
                    ],
                ),
            )
        },
        required=["questions"],
    )

    def _make_task(batch_idx: int, batch_count: int):
        async def _run() -> list[dict[str, Any]]:
            angle = batch_angles[batch_idx % len(batch_angles)]
            exclude_block = (
                "Avoid duplicating:\n- " + "\n- ".join(exclude_list) + "\n"
                if exclude_list
                else ""
            )
            prompt = (
                f"Generate exactly {batch_count} original exam-style multiple-choice practice questions calibrated to {body.examName}.\n\n"
                f"Examination Target: {body.examName}\n"
                f"Subject: {body.subjectName}\n"
                f"Chapter/Topic Focus: {topic_focus}\n"
                f"Difficulty: {body.difficulty}\n"
                f"Batch Angle ({batch_idx + 1}/{len(batch_sizes)}): {angle}\n"
                f"{exclude_block}\n"
                "Rules:\n"
                f"1. These are NEW AI-generated practice questions inspired by {body.examName} exam patterns — do NOT pretend they came from a real past paper or include year tags.\n"
                "2. Provide exactly 4 clear, distinct MCQ options per question.\n"
                "3. correctIndex must be 0, 1, 2, or 3.\n"
                "4. Keep explanation crisp and step-by-step (1-2 sentences, under 35 words).\n"
                f'5. Tag difficulty as "easy", "medium", or "hard"{diff_rule}, and set topicName to the specific chapter/topic tested.'
            )
            response = await call_gemini_with_retry(
                lambda: client.aio.models.generate_content(
                    model="gemini-3.1-flash-lite",
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        thinking_config=types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL),
                        system_instruction="You are a fast, accurate competitive examination question writer. Output strictly valid compact JSON matching the requested schema with concise 1-2 sentence explanations. Never fabricate exam years.",
                        response_mime_type="application/json",
                        response_schema=schema,
                    ),
                )
            )
            raw_json = (response.text or "").strip()
            if not raw_json:
                raise RuntimeError("AI model returned an empty response while generating practice questions.")
            parsed = json.loads(raw_json)
            questions = parsed.get("questions")
            return questions if isinstance(questions, list) else []

        return _run

    try:
        results = await run_in_pool(
            [_make_task(i, sz) for i, sz in enumerate(batch_sizes)],
            concurrency=5,
        )
        raw_list: list[dict[str, Any]] = []
        first_err: Exception | None = None
        for r in results:
            if isinstance(r, Exception):
                first_err = first_err or r
            elif isinstance(r, list):
                raw_list.extend(r)
        if not raw_list and first_err is not None:
            raise first_err

        ts = int(time.time() * 1000)
        validated_raw: list[dict[str, Any]] = []
        for idx, q in enumerate(raw_list):
            if not isinstance(q, dict):
                continue
            q_text = q.get("questionText")
            opts = q.get("options")
            c_idx = q.get("correctIndex")
            expl = q.get("explanation")
            if not isinstance(q_text, str) or not q_text.strip():
                continue
            if not isinstance(opts, list) or len(opts) != 4:
                continue
            if any(not isinstance(o, str) or not o.strip() for o in opts):
                continue
            if not isinstance(c_idx, int) or isinstance(c_idx, bool) or not (0 <= c_idx <= 3):
                continue
            if not isinstance(expl, str) or not expl.strip():
                continue
            q_diff = q.get("difficulty")
            norm_diff = (
                q_diff
                if q_diff in ("easy", "medium", "hard")
                else ("medium" if body.difficulty == "mixed" else body.difficulty)
            )
            fallback_topic = (
                body.topicName
                if body.topicName and body.topicName != "ALL"
                else body.subjectName
            )
            resolved_topic = str(q.get("topicName") or fallback_topic).strip()[:140]
            validated_raw.append(
                {
                    "id": f"ai_prac_{ts}_{idx}_{secrets.token_hex(2)}",
                    "questionText": q_text.strip(),
                    "options": [o.strip() for o in opts],
                    "correctIndex": c_idx,
                    "explanation": expl.strip(),
                    "difficulty": norm_diff,
                    "relatedTopic": resolved_topic,
                    "topicName": resolved_topic,
                    "examName": body.examName,
                    "examYear": None,
                    "isAuthenticPyq": False,
                    "originLabel": "AI-Generated Practice Question",
                    "sourceLabel": "AI-Generated Practice Question (Gemini)",
                    "marks": 1,
                }
            )

        validated = dedupe_questions_by_text(validated_raw)[:target_count]
        if not validated:
            raise HTTPException(
                status_code=502,
                detail="Generated practice questions failed validation. Please retry.",
            )
        return {"questions": validated}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=format_ai_error_message(exc)) from exc


@app.post("/api/pyq/recommendations")
async def pyq_recommendations(
    body: SummaryRequest,
    _uid: str = Depends(resolve_caller_identity),
) -> dict[str, Any]:
    if not body.summary:
        raise HTTPException(status_code=400, detail="Student PYQ performance summary is required.")
    client = _get_genai_client()
    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "coachSummary": types.Schema(type=types.Type.STRING),
            "weakTopics": types.Schema(type=types.Type.ARRAY, items=types.Schema(type=types.Type.STRING)),
            "revisionTopics": types.Schema(type=types.Type.ARRAY, items=types.Schema(type=types.Type.STRING)),
            "recommendedPracticeSets": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "examName": types.Schema(type=types.Type.STRING),
                        "subjectName": types.Schema(type=types.Type.STRING),
                        "topicName": types.Schema(type=types.Type.STRING),
                        "reason": types.Schema(type=types.Type.STRING),
                        "targetQuestionCount": types.Schema(type=types.Type.INTEGER),
                    },
                    required=["examName", "subjectName", "topicName", "reason", "targetQuestionCount"],
                ),
            ),
        },
        required=["coachSummary", "weakTopics", "revisionTopics", "recommendedPracticeSets"],
    )
    try:
        response = await call_gemini_with_retry(
            lambda: client.aio.models.generate_content(
                model="gemini-4-hydrogen",
                contents=(
                    "Analyze this student's actual PYQ and quiz performance records below and produce targeted "
                    "weak-topic guidance, revision priorities, and recommended PYQ practice sets grounded strictly "
                    "in their recorded attempts (never invent scores or missed chapters not supported by the data):\n"
                    f"{json.dumps(body.summary)}"
                ),
                config=types.GenerateContentConfig(
                    thinking_config=types.ThinkingConfig(thinking_level=types.ThinkingLevel.LOW),
                    system_instruction="You are an academic exam coach. Return strictly valid JSON with concrete, data-backed weak-topic analysis and PYQ practice recommendations.",
                    response_mime_type="application/json",
                    response_schema=schema,
                ),
            )
        )
        parsed = json.loads((response.text or "{}").strip())
        if not parsed.get("coachSummary") or not isinstance(parsed.get("recommendedPracticeSets"), list):
            raise HTTPException(
                status_code=502,
                detail="Could not generate PYQ recommendations right now. Please retry.",
            )
        return {
            "coachSummary": parsed["coachSummary"],
            "weakTopics": (parsed.get("weakTopics") or [])[:6],
            "revisionTopics": (parsed.get("revisionTopics") or [])[:6],
            "recommendedPracticeSets": parsed["recommendedPracticeSets"][:4],
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=format_ai_error_message(exc)) from exc


@app.post("/api/flashcards/generate")
async def generate_flashcards(
    body: GenerateFlashcardsRequest,
    uid: str = Depends(resolve_caller_identity),
) -> dict[str, Any]:
    client = _get_genai_client()
    count = min(20, max(4, int(body.cardCount)))

    source_content = (body.extractedText or "").strip()
    if body.serverFileId and SAFE_ID_REGEX.match(body.serverFileId):
        txt_path = _resolve_user_artifact(uid, body.serverFileId, ".txt")
        if txt_path.is_file():
            source_content = await asyncio.to_thread(txt_path.read_text, "utf-8")

    if len(source_content) < 40:
        raise HTTPException(
            status_code=400,
            detail="Insufficient study material content to generate flashcards. Please select a material with readable text.",
        )

    trimmed_context = source_content[:14000]
    focus_map = {
        "key_concepts": "Prioritize core mechanisms, formulas, and cause-effect explanations.",
        "definitions": "Prioritize precise academic definitions, laws, and terminology.",
        "exam_traps": "Prioritize subtle distinctions, exceptions, and common exam misconceptions.",
        "mixed": "Balance core concepts, formulas, terminology, and high-yield exam distinctions.",
    }
    focus_instruction = focus_map.get(body.focusMode, focus_map["mixed"])
    batch_sizes = split_into_batch_sizes(count, 10)
    batch_angles = [
        "Primary foundational concepts, formulas, and key definitions",
        "Applied distinctions, edge cases, comparisons, and deeper mechanisms",
    ]

    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "cards": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "front": types.Schema(type=types.Type.STRING),
                        "back": types.Schema(type=types.Type.STRING),
                        "hint": types.Schema(type=types.Type.STRING),
                        "topicTag": types.Schema(type=types.Type.STRING),
                        "difficulty": types.Schema(type=types.Type.STRING),
                    },
                    required=["front", "back", "hint", "topicTag", "difficulty"],
                ),
            )
        },
        required=["cards"],
    )

    def _make_task(batch_idx: int, batch_count: int):
        async def _run() -> list[dict[str, Any]]:
            angle = batch_angles[batch_idx % len(batch_angles)]
            prompt = (
                f"Generate exactly {batch_count} distinct active-recall flashcards strictly grounded in the study material below.\n\n"
                f"Material Title: {body.materialTitle or 'Study Material'}\n"
                f"Subject: {body.subjectName or 'General'}\n"
                f"Focus Preference: {focus_instruction}\n"
                f"Batch Angle ({batch_idx + 1}/{len(batch_sizes)}): {angle}\n\n"
                "Rules:\n"
                "1. Every flashcard MUST be strictly grounded in the provided study material text.\n"
                '2. "front": A sharp active-recall prompt or conceptual question (under 180 characters, no answer leakage).\n'
                '3. "back": A crisp, accurate, self-contained answer (1-3 sentences, under 320 characters) using clean Unicode math notation (e.g. x², ≤, →) instead of LaTeX $ delimiters.\n'
                '4. "hint": A brief memory nudge (under 120 characters) that helps recall without giving away the full answer.\n'
                '5. "topicTag": Short 1-4 word chapter/concept label (under 60 characters).\n'
                '6. "difficulty": Must be "easy", "medium", or "hard".\n\n'
                f"STUDY MATERIAL CONTENT:\n{trimmed_context}"
            )
            response = await call_gemini_with_retry(
                lambda: client.aio.models.generate_content(
                    model="gemini-3.1-flash-lite",
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        thinking_config=types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL),
                        system_instruction="You are an academic active-recall specialist. Output strictly valid compact JSON matching the schema with memorable front prompts and concise, accurate answers.",
                        response_mime_type="application/json",
                        response_schema=schema,
                    ),
                )
            )
            raw_json = (response.text or "").strip()
            if not raw_json:
                raise RuntimeError("AI model returned an empty response while generating flashcards.")
            parsed = json.loads(raw_json)
            cards = parsed.get("cards")
            return cards if isinstance(cards, list) else []

        return _run

    try:
        results = await run_in_pool(
            [_make_task(i, sz) for i, sz in enumerate(batch_sizes)],
            concurrency=3,
        )
        fulfilled_cards: list[dict[str, Any]] = []
        first_err: Exception | None = None
        for r in results:
            if isinstance(r, Exception):
                first_err = first_err or r
            elif isinstance(r, list):
                fulfilled_cards.extend(r)
        if not fulfilled_cards and first_err is not None:
            raise first_err

        seen_fronts: set[str] = set()
        validated: list[dict[str, Any]] = []
        ts = int(time.time() * 1000)
        for card in fulfilled_cards:
            if len(validated) >= count or not isinstance(card, dict):
                break
            front = card.get("front")
            back = card.get("back")
            if not isinstance(front, str) or not front.strip() or not isinstance(back, str) or not back.strip():
                continue
            norm_front = re.sub(r"[^a-z0-9]+", " ", front.strip().lower())
            if norm_front in seen_fronts:
                continue
            seen_fronts.add(norm_front)
            diff = card.get("difficulty")
            norm_diff = diff if diff in ("easy", "medium", "hard") else "medium"
            entry: dict[str, Any] = {
                "id": f"fc_{ts}_{len(validated)}",
                "front": front.strip()[:400],
                "back": back.strip()[:800],
                "topicTag": str(card.get("topicTag") or body.subjectName or "Core Concept").strip()[:80],
                "difficulty": norm_diff,
            }
            hint = card.get("hint")
            if isinstance(hint, str) and hint.strip():
                entry["hint"] = hint.strip()[:200]
            validated.append(entry)

        if not validated:
            raise HTTPException(
                status_code=502,
                detail="AI model response did not yield valid flashcards. Please retry.",
            )
        return {"cards": validated}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=format_ai_error_message(exc)) from exc


@app.post("/api/doubts/ask")
async def ask_doubt(
    body: AskDoubtRequest,
    uid: str = Depends(resolve_caller_identity),
):
    client = _get_genai_client()
    clean_message = (body.message or "").strip()
    has_image = bool(body.imageAttachment and body.imageAttachment.dataBase64)
    if not clean_message and not has_image:
        return JSONResponse(
            status_code=400,
            content={"error": "Please enter a doubt or attach a question image."},
        )
    if len(clean_message) > 4000:
        return JSONResponse(
            status_code=400,
            content={"error": "Question is too long (maximum 4,000 characters)."},
        )

    image_part: types.Part | None = None
    if body.imageAttachment and body.imageAttachment.dataBase64:
        mime_type = (body.imageAttachment.mimeType or "").lower()
        if mime_type not in ALLOWED_IMAGE_MIMES:
            return JSONResponse(
                status_code=400,
                content={"error": "Unsupported image format. Please upload PNG, JPEG, or WebP."},
            )
        stripped = re.sub(r"^data:[^;]+;base64,", "", body.imageAttachment.dataBase64).strip()
        if len(stripped) > 6 * 1024 * 1024:
            return JSONResponse(
                status_code=400,
                content={"error": "Attached image is too large. Please upload an image under 4 MB."},
            )
        try:
            image_bytes = base64.b64decode(stripped, validate=True)
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid base64 image payload."})
        image_part = types.Part.from_bytes(data=image_bytes, mime_type=mime_type)

    grounded_notes = ""
    if body.materialServerFileId and SAFE_ID_REGEX.match(body.materialServerFileId):
        txt_path = _resolve_user_artifact(uid, body.materialServerFileId, ".txt")
        if txt_path.is_file():
            grounded_notes = (await asyncio.to_thread(txt_path.read_text, "utf-8"))[:10000]
    if not grounded_notes and body.materialPreviewText and body.materialPreviewText.strip():
        grounded_notes = body.materialPreviewText.strip()[:4000]

    history_contents: list[types.Content] = []
    for h in body.history[-10:]:
        if h.role in ("user", "assistant") and h.content.strip():
            role = "model" if h.role == "assistant" else "user"
            history_contents.append(
                types.Content(role=role, parts=[types.Part.from_text(text=h.content.strip()[:4000])])
            )

    context_lines: list[str] = []
    if body.examName:
        context_lines.append(f"Target Examination: {body.examName[:120]}")
    if body.subjectName:
        context_lines.append(f"Subject Focus: {body.subjectName[:120]}")
    if body.contextLabel:
        context_lines.append(f"Active Question / Context: {body.contextLabel[:240]}")
    if body.studentContext and body.studentContext.upcomingExams:
        context_lines.append(
            f"Student Upcoming Exams: {', '.join(body.studentContext.upcomingExams[:4])}"
        )
    if body.studentContext and body.studentContext.weakTopics:
        context_lines.append(
            f"Detected Weak Chapters: {', '.join(body.studentContext.weakTopics[:5])}"
        )
    if grounded_notes:
        context_lines.append(
            f"Referenced Study Material ({body.materialTitle or 'Student Notes'}):\n{grounded_notes}"
        )

    base_doubt = (
        clean_message
        or "Please explain and solve the question shown in the attached image step-by-step."
    )
    prompt_with_context = (
        f"[Study Context]\n" + "\n".join(context_lines) + f"\n\n[Student Doubt]\n{base_doubt}"
        if context_lines
        else base_doubt
    )

    system_instruction = (
        "You are SynaptiCore AI Doubt Solver — an encouraging, rigorous academic tutor for university and "
        "competitive exam students (KCET, JEE Main, JEE Advanced, NEET, GATE, COMEDK).\n\n"
        "Guidelines:\n"
        "1. Resolve doubts clearly and accurately right in the student's study flow.\n"
        "2. Break explanations into logical, numbered steps when solving numericals, derivations, or code bugs, without skipping intermediate steps.\n"
        "3. Highlight key formulas, definitions, or rules using **bold** text and wrap expressions/code in backticks or fenced code blocks where helpful. Write mathematical symbols cleanly using readable Unicode/inline notation (e.g., x², √x, O(log n), ≤, →, ∫) instead of raw $...$ or $$...$$ LaTeX dollar-sign delimiters.\n"
        "4. When relevant, point out common exam traps or quick verification checks, and end with a crisp 1-sentence **Key Takeaway**.\n"
        "5. If a study material excerpt is attached and the question asks specifically what the notes say, stay strictly faithful to those notes and mention if a detail is absent from them.\n"
        "6. Never fabricate past-paper years or citations. Keep responses focused, well-structured, and easy to scan inside a study workspace."
    )

    async def event_stream():
        yield ": connected\n\n"
        try:
            chat = client.aio.chats.create(
                model="gemini-3.1-flash-lite",
                history=history_contents,
                config=types.GenerateContentConfig(
                    thinking_config=types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL),
                    system_instruction=system_instruction,
                ),
            )
            msg_parts = (
                [image_part, types.Part.from_text(text=prompt_with_context)]
                if image_part is not None
                else prompt_with_context
            )
            stream = await call_gemini_with_retry(lambda: chat.send_message_stream(msg_parts))
            emitted_chars = 0
            async for chunk in stream:
                chunk_text = getattr(chunk, "text", None) or ""
                if chunk_text:
                    emitted_chars += len(chunk_text)
                    yield f"data: {json.dumps({'text': chunk_text})}\n\n"
            if emitted_chars == 0:
                yield f"data: {json.dumps({'error': 'AI Doubt Solver returned an empty response. Please retry your question.'})}\n\n"
            else:
                yield f"data: {json.dumps({'done': True})}\n\n"
        except Exception as exc:
            yield f"data: {json.dumps({'error': format_ai_error_message(exc)})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream; charset=utf-8",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
