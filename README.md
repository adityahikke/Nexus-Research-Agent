# Nexus Research

Nexus Research is a web-based multi-agent research assistant. Enter a topic and
the app searches for sources, reads a relevant page, writes a report, and has a
critic review the result. The browser UI shows progress and lets you view or
download the report and intermediate research.

## How it works

1. **Search agent** uses Tavily to find recent web results.
2. **Reader agent** selects a relevant result and extracts page text.
3. **Writer** uses Gemini to draft a structured research report.
4. **Critic** uses Gemini to review the report and suggest improvements.

The FastAPI server runs the pipeline in a background thread. Job state and
progress are held in memory, so they are lost when the server restarts. A
process lock runs one research job at a time.

## Project files

| File | Purpose |
| --- | --- |
| `main.py` | FastAPI app, research job endpoints, and static UI hosting |
| `pipeline.py` | Runs the search, reading, writing, and review stages |
| `agents.py` | Gemini model setup and LangChain agents/chains |
| `tools.py` | Tavily web search and page scraping tools |
| `static/` | Browser interface (HTML, CSS, and JavaScript) |
| `requirements.txt` | Python dependencies |
| `.env.example` | Names of required environment variables; contains no secrets |

## Run locally (Windows PowerShell)

Use Python 3.10 or later. From the project folder:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Edit `.env` and add your own keys:

```dotenv
GEMINI_API_KEY=your_real_gemini_api_key
TAVILY_API_KEY=your_real_tavily_api_key
```

Never commit `.env` or put API keys in source code. `.gitignore` excludes the
local environment and `.env` file.

Start the web app:

```powershell
uvicorn main:app --reload
```

Open <http://127.0.0.1:8000>. Interactive API documentation is at
<http://127.0.0.1:8000/docs>. Stop the development server with `Ctrl+C`.

The pipeline can also be run directly in the terminal:

```powershell
python pipeline.py
```

## API endpoints

- `POST /api/research` — starts a job. JSON body: `{"topic": "your topic"}`.
  Returns a job ID.
- `GET /api/jobs/{job_id}?since=0` — returns job status, progress logs, and
  results.
- `GET /docs` — interactive API documentation.

## Upload to GitHub

1. Create a **new empty repository** on GitHub. Do not add a README or other
   files there, because this project already has its own README.
2. In PowerShell, from the project folder, initialize Git and make the first
   commit:

   ```powershell
   git init
   git add .
   git status
   git commit -m "Initial project upload"
   git branch -M main
   ```

3. Replace the placeholders below with your GitHub username and repository
   name, then connect and push:

   ```powershell
   git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
   git push -u origin main
   ```

GitHub may ask you to authenticate in a browser. Do not put a password or
personal access token directly into the remote URL. Before pushing, check
`git status` and confirm `.env` and `.venv` are not listed for upload.

## Deploy on Render

Render can deploy the app from the GitHub repository:

1. Push the project to GitHub using the steps above.
2. In Render, create a **New Web Service** and connect the repository.
3. Set the build command to:

   ```text
   pip install -r requirements.txt
   ```

4. Set the start command to:

   ```text
   uvicorn main:app --host 0.0.0.0 --port $PORT
   ```

5. In the service's environment settings, add `GEMINI_API_KEY` and
   `TAVILY_API_KEY` with their values. Do not commit these values to GitHub.
6. Deploy the service and open the public URL Render provides.

Use the platform's environment-variable settings for deployed secrets; the
local `.env` file is not uploaded. The app currently keeps active jobs only in
memory and does not include authentication or persistent storage, so treat this
as a prototype until those are added for production use.
