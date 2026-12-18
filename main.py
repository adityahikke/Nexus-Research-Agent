"""FastAPI layer over the existing multi-agent pipeline.

pipeline.py is imported untouched. Its step banners are read from stdout
as it runs, so the UI shows real agent progress.
Run:  uvicorn main:app --reload
"""
import re
import threading
import time
import traceback
import uuid
from contextlib import redirect_stdout
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from pipeline import run_research_pipeline

STATIC = Path(__file__).parent / "static"
app = FastAPI(title="Multi-Agent Research")

JOBS: dict[str, dict] = {}
RUN_LOCK = threading.Lock()  # stdout is shared, so one pipeline run at a time
STEP_RE = re.compile(r"^\s*step\s*(\d)\s*-", re.I)
MAX_LOGS = 2000


class Topic(BaseModel):
    topic: str = Field(min_length=3, max_length=300)


class StepTracker:
    """File-like object: forwards pipeline prints to the job's log + step."""

    def __init__(self, job: dict):
        self.job, self.buf = job, ""

    def write(self, text: str) -> int:
        self.buf += text
        *lines, self.buf = self.buf.split("\n")
        for line in lines:
            m = STEP_RE.match(line)
            if m and self.job["step"] <= int(m.group(1)) <= 4:
                self.job["step"] = int(m.group(1))
            if line.strip(" =") and len(self.job["logs"]) < MAX_LOGS:
                self.job["logs"].append(line[:300])
        return len(text)

    def flush(self) -> None:
        pass


def _worker(job: dict) -> None:
    with RUN_LOCK:
        job["status"], job["step"] = "running", 1
        try:
            with redirect_stdout(StepTracker(job)):
                state = run_research_pipeline(job["topic"])
            job["result"] = {k: str(v) for k, v in state.items()}
            job["status"], job["step"] = "done", 5
        except Exception as exc:  # surface any agent/tool/API failure to the UI
            traceback.print_exc()
            job["status"], job["error"] = "error", f"{type(exc).__name__}: {exc}"


@app.post("/api/research", status_code=202)
def start_research(body: Topic):
    topic = body.topic.strip()
    if len(topic) < 3:
        raise HTTPException(422, "Please enter a longer topic.")
    job = {"topic": topic, "status": "queued", "step": 0, "logs": [],
           "result": None, "error": None, "started": time.time()}
    job_id = uuid.uuid4().hex[:12]
    JOBS[job_id] = job
    threading.Thread(target=_worker, args=(job,), daemon=True).start()
    return {"job_id": job_id}


@app.get("/api/jobs/{job_id}")
def job_status(job_id: str, since: int = 0):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "This research session no longer exists. Start a new one.")
    return {
        "topic": job["topic"], "status": job["status"], "step": job["step"],
        "error": job["error"], "result": job["result"],
        "logs": job["logs"][since:], "log_total": len(job["logs"]),
        "elapsed": round(time.time() - job["started"], 1),
    }


@app.get("/")
def index():
    return FileResponse(STATIC / "index.html")


app.mount("/static", StaticFiles(directory=STATIC), name="static")
