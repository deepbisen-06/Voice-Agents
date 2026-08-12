# 🎙️ Voice Agents — Real-Time Conversational AI Assistant

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![LiveKit](https://img.shields.io/badge/Transport-LiveKit_WebRTC-002CF2?logo=livekit&logoColor=white)](https://docs.livekit.io)
[![Murf Falcon](https://img.shields.io/badge/TTS-Murf_Falcon-6366F1)](https://murf.ai)
[![Deepgram](https://img.shields.io/badge/STT-Deepgram_Nova--3-13EF95)](https://deepgram.com)
[![Google Gemini](https://img.shields.io/badge/LLM-Google_Gemini-8E75B2?logo=google&logoColor=white)](https://ai.google.dev)
[![Next.js](https://img.shields.io/badge/Frontend-Next.js_15-000000?logo=next.js&logoColor=white)](https://nextjs.org)
[![Python](https://img.shields.io/badge/Backend-Python_3.10+-3776AB?logo=python&logoColor=white)](https://www.python.org/)

**Voice Agents** is a production-ready, ultra-low-latency real-time conversational AI voice agent. Built on top of **LiveKit WebRTC**, **Deepgram Nova-3 STT**, **Google Gemini LLM**, and **Murf AI Falcon TTS**, this agent enables human-like natural voice conversations with sub-second response times.

---

## 🏗️ System Architecture & Flow Diagram

The Voice Agent relies on a full-duplex WebRTC pipeline. Audio frames stream continuously between the client browser and the LiveKit server, which proxies them to the Python backend agent for real-time speech processing and response generation.

```mermaid
flowchart TB
    subgraph Client_Side ["📱 Client Layer"]
        UI["React / Next.js Frontend\n(LiveKit Web SDK)"]
        Microphone["🎙️ User Microphone Input"]
        Speaker["🔊 User Audio Output"]
    end

    subgraph Transport_Layer ["⚡ LiveKit WebRTC Transport"]
        LKServer["LiveKit Server\n(Port 7880 / 7881 / 7882)"]
        TokenAPI["Next.js API Route\n(/api/token)"]
    end

    subgraph Agent_Pipeline ["🤖 Python Voice Agent Backend"]
        VAD["Silero VAD & Multilingual\nTurn Detector"]
        STT["Deepgram Nova-3 STT\n(Speech-to-Text)"]
        LLM["Google Gemini LLM\n(Brain & Reasoning)"]
        TTS["Murf Falcon TTS\n(Text-to-Speech Streaming)"]
        NoiseCancel["Noise Cancellation\n(BVC Filter)"]
    end

    %% Client Connection Flow
    UI -->|1. Request Access Token| TokenAPI
    TokenAPI -->|2. Return JWT Token| UI
    UI <-->|3. Establish WebRTC Peer Connection| LKServer

    %% Audio Flow
    Microphone -->|Audio Stream| LKServer
    LKServer -->|Audio Frames| NoiseCancel
    NoiseCancel --> VAD
    VAD -->|Active Speech| STT
    STT -->|Transcribed Text| LLM
    LLM -->|Streamed Response Text| TTS
    TTS -->|Synthesized PCM Audio| LKServer
    LKServer -->|Sub-second Audio Stream| Speaker

    %% Styling
    style Client_Side fill:#1f2937,stroke:#374151,color:#fff
    style Transport_Layer fill:#1e1b4b,stroke:#4338ca,color:#fff
    style Agent_Pipeline fill:#064e3b,stroke:#059669,color:#fff
    style UI fill:#3b82f6,stroke:#60a5fa,color:#fff
    style LKServer fill:#6366f1,stroke:#818cf8,color:#fff
    style STT fill:#10b981,stroke:#34d399,color:#fff
    style LLM fill:#8b5cf6,stroke:#a78bfa,color:#fff
    style TTS fill:#ec4899,stroke:#f472b6,color:#fff
```

---

## 🔄 End-to-End Execution Workflow

1. **Authentication & Room Creation**:
   - The user opens the Next.js frontend (`http://localhost:3000`).
   - The client fetches a JWT token from `/api/token`, which grants permission to join a LiveKit room.
   - The client connects via WebRTC to the local or cloud LiveKit Server (`ws://127.0.0.1:7880`).

2. **Agent Dispatch & Room Joining**:
   - The LiveKit Server dispatches a job event to the running Python agent server.
   - The Python agent connects to the room as an active audio participant (`my-agent`).

3. **Audio Capture & Speech Recognition (STT)**:
   - User speaks into the microphone; audio PCM frames stream over WebRTC.
   - **Silero VAD** detects speech presence and filters ambient background noise via BVC noise cancellation.
   - Speech streams directly into **Deepgram Nova-3**, returning real-time text transcriptions.

4. **Conversational Intelligence (LLM)**:
   - Transcribed text is fed into **Google Gemini** (`gemini-3.5-flash-lite`) along with the system persona prompt.
   - Gemini streams tokens back preemptively as it formulates its response.

5. **Voice Synthesis (TTS)**:
   - **Murf AI Falcon TTS** (`hi-IN-pooja` / English/Hindi voices) consumes LLM text chunks and streams natural, expressive audio frames.
   - Sentence tokenization guarantees minimal time-to-first-audio (TTFA).

6. **WebRTC Playback**:
   - Synthesized audio streams back through LiveKit Server to the user's browser for smooth playback with sub-second latency.

---

## 🛠️ Tech Stack & Services

| Layer | Component / Provider | Description |
| :--- | :--- | :--- |
| **Transport** | [LiveKit Server](https://livekit.io) | Low-latency WebRTC infrastructure for audio/video |
| **Frontend** | [Next.js 15](https://nextjs.org) + TypeScript | React UI with Tailwind CSS and `@livekit/components-react` |
| **Backend** | Python 3.10+ & [`uv`](https://docs.astral.sh/uv/) | LiveKit Agents Framework running async audio pipeline |
| **STT** | [Deepgram Nova-3](https://deepgram.com) | Real-time speech-to-text transcription |
| **LLM** | [Google Gemini](https://ai.google.dev) | Conversational brain (`gemini-3.5-flash-lite`) |
| **TTS** | [Murf AI Falcon](https://murf.ai) | Ultra-fast, human-like voice synthesis (`hi-IN-pooja`) |
| **VAD** | Silero VAD + LiveKit Turn Detector | Precise voice activity and turn-taking management |

---

## ⚡ Quickstart & Setup Guide

### Prerequisites

- **Python** 3.10 or higher
- **uv** (Fast Python package installer):
  ```powershell
  powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
  ```
- **Node.js** 18+ & **pnpm**:
  ```bash
  npm install -g pnpm
  ```
- **LiveKit Server CLI** (or binary for local development)

---

### Step 1: Environment Configuration

Create a `.env.local` file in both `backend/` and `frontend/`.

#### `backend/.env.local`
```env
LIVEKIT_URL=ws://127.0.0.1:7880
LIVEKIT_API_KEY=devkey
LIVEKIT_API_SECRET=secret

DEEPGRAM_API_KEY=your_deepgram_api_key
GOOGLE_API_KEY=your_google_gemini_api_key
MURF_API_KEY=your_murf_api_key
```

#### `frontend/.env.local`
```env
LIVEKIT_URL=ws://127.0.0.1:7880
LIVEKIT_API_KEY=devkey
LIVEKIT_API_SECRET=secret
NEXT_PUBLIC_LIVEKIT_URL=ws://127.0.0.1:7880
```

---

### Step 2: Start Services

#### 1️⃣ Start LiveKit Local Server
Run in root directory:
```bash
livekit-server --dev
```

#### 2️⃣ Run Python Voice Agent
Navigate to `backend/` directory:
```bash
cd backend
uv sync
uv run python src/agent.py dev
```

#### 3️⃣ Launch Frontend Client
Navigate to `frontend/` directory:
```bash
cd frontend
pnpm install
pnpm dev
```

Open your browser at **[http://localhost:3000](http://localhost:3000)** and click **Connect** to start talking to your Voice Agent!

## 📚 Learning & Literacy Domain Function Tools

EduBuddy features domain-specific function tools tailored for student learning, practice exercises, and spoken answer evaluation:

| Tool Name | Parameters | Description & Real-Data Specification |
| :--- | :--- | :--- |
| **`fetch_next_exercise`** | `level` (`Beginner`, `Intermediate`, `Advanced`), `topic` (`vocabulary`, `grammar`, `math`) | Fetches curriculum-aligned literacy & learning practice questions. Powered by NCERT Elementary Literacy Standards (`backend/data/exercises.json`) updated for August 2026 (`dataset_version: 2026.08`). Returns recency timestamps (`last_updated_date`, `retrieved_at`). |
| **`score_spoken_answer`** | `exercise_id`, `student_answer`, `target_answer` | Evaluates student spoken/typed responses using word accuracy overlap, generates percentage score, grade classification, and constructive feedback out loud (`scored_at` ISO timestamp). |

### ⏱️ Timestamp Recency & Out-Loud Failure Path Handling
- **Data Recency (Step 5)**: Every retrieved exercise includes `data_source` ("NCERT Literacy Dataset v2026.08") and `last_updated_date` ("2026-08-10").
- **Failure Path Out Loud (Step 4)**: On network or database timeout, tools return a `spoken_fallback_message` JSON field (`"I experienced a network delay fetching the next exercise... Let's try a quick practice question while we reconnect!"`). The agent speaks this message out loud instead of remaining silent or hallucinating.

---

## 📞 Day 6: Make Outbound Calls — EduBuddy Daily Practice Call

EduBuddy supports initiating outbound SIP phone calls for automated **Daily Practice Calls** as part of the "10 Days of Voice Agents — VoiceForBharat" challenge (Learning & Literacy track).

### 🎯 Primary Use Case: Daily Practice Call
1. **Opt-In Scheduling**: Learner opts into a daily practice call at their preferred time.
2. **Outbound Call Initiation**: EduBuddy triggers an outbound SIP call via LiveKit Telephony (`POST /api/outbound-call`).
3. **Mandatory First 2 Sentences Opening**:
   - Who is calling: *"नमस्ते! मैं EduBuddy हूँ, आपका learning companion."*
   - Why calling: *"आपने रोज़ के learning practice के लिए यह समय चुना था, इसलिए मैं आपको एक छोटा अभ्यास कराने के लिए कॉल कर रहा हूँ।"*
   - Opt-out option: *"अगर आप अभी अभ्यास नहीं करना चाहते, तो बस कह दीजिए और मैं कॉल समाप्त कर दूँगा।"*
4. **Opt-Out & Stop Directive**: If learner requests to stop or skip (*"stop"*, *"not now"*, *"मुझे कॉल नहीं चाहिए"*, *"बंद करो"*), EduBuddy acknowledges politely (*"कोई बात नहीं! हम बाद में अभ्यास करेंगे। हैव अ ग्रेट डे!"*), invokes `opt_out_daily_practice(user_id=...)`, and ends the call cleanly.
5. **Day 4 Persistent Memory Integration**: Retrieves learner's saved memory (`lookup_user_memory`), personalizing the practice greeting (*"नमस्ते राहुल! पिछली बार हमने vocabulary का अभ्यास किया था..."*).
6. **Day 5 Exercise & Scoring Tools**: Invokes `fetch_next_exercise` to load tailored questions and `score_spoken_answer` to evaluate answers out loud.
7. **Native Devanagari Hindi**: All Hindi text is rendered strictly in native Devanagari script (*"नमस्ते, आज हम vocabulary का अभ्यास करेंगे"*).
8. **Call Outcome Storage**: Call records (`initiated`, `ringing`, `answered`, `completed`, `no_answer`, `busy`, `declined`, `failed`) and session duration are recorded in SQLite (`outbound_calls`).

### ⚙️ LiveKit SIP Telephony Setup & Environment Variables

Configure SIP environment variables in `.env.local` (never hardcoded in source code or committed):

```env
# Day 6: LiveKit Telephony / SIP Configuration
SIP_TRUNK_ID=ST_LYPXmPAe3WQv
SIP_USERNAME=deepbisen
SIP_DOMAIN=sip.linphone.org
SIP_PROXY=sip:sip.linphone.org
SIP_ADDRESS=sip:deepbisen@sip.linphone.org
SIP_PASSWORD=your_sip_password_if_required
```

### 📡 Outbound Call API

- **Initiate Outbound Call**: `POST /api/outbound-call`
  ```json
  {
    "user_id": "edubuddy_user_rahul",
    "phone_number": "sip:deepbisen@sip.linphone.org"
  }
  ```
  Response:
  ```json
  {
    "success": true,
    "call_id": "call_1723389000_101",
    "status": "initiated",
    "room_name": "edubuddy_outbound_1723389000_502"
  }
  ```

- **Python CLI Outbound Call**:
  Navigate to `backend/` directory and run:
  ```bash
  uv run python src/outbound_call.py --user-id edubuddy_user_rahul --phone sip:deepbisen@sip.linphone.org
  ```

- **Call History Listing**: `GET /api/outbound-calls?user_id=edubuddy_user_rahul`

### 🎨 Outbound Call State UI
The EduBuddy dashboard includes 9 active call states:
`READY` | `INITIATING` | `RINGING` | `CONNECTED` | `IN_PROGRESS` | `COMPLETED` | `NO_ANSWER` | `BUSY` | `FAILED`

---

## 🆘 Day 7: Human Help & Permission-Based Escalation System

EduBuddy includes an auditable, permission-based **Human Help & Escalation System** for the **Learning & Literacy** domain, allowing the agent to ask for human assistance when appropriate while preserving student privacy and safety.

### 🎯 Escalation Trigger Reasons

1. **`learner_upset`**: Triggered when the learner clearly expresses meaningful frustration or emotional overload related to learning (e.g., *"I'm really frustrated"*, *"I can't understand this"*, *"I've tried this so many times"*, *"I want to quit"*). Standard wrong answers or single mistakes do NOT trigger escalation. AI does not attempt psychological counseling or diagnose mental health conditions.
2. **`needs_teacher`**: Triggered when the learner explicitly asks for a human teacher/tutor (*"Can I talk to a real teacher?"*, *"I need a teacher"*) OR when the learner remains stuck after ~3 explanation/practice attempts on the same concept.

### 🔒 Permission-First Mandate

- **NEVER** calls `create_escalation` immediately upon trigger detection.
- **MUST** ask for user permission out loud first:  
  *"I think a teacher could help you with this. I can send a short summary of what you're struggling with to our learning support team. Would you like me to do that?"*
- Only if the student says **YES** (*"Yes"*, *"Okay"*, *"Sure"*, *"Please do"*), `create_escalation` is executed.
- If the student says **NO**, no escalation is created, no record is saved, and learning continues normally.

### 🛡️ Privacy-First Payload

The human summary contains NO sensitive private info, passwords, OTPs, PINs, account numbers, or full transcript dumps:
```json
{
  "user_id": "edubuddy_user_rahul",
  "reason": "needs_teacher",
  "summary": "Learner is struggling with vocabulary pronunciation after multiple practice attempts.",
  "what_agent_checked": "Provided two pronunciation explanations and repeated exercise 3 times.",
  "topic": "Vocabulary",
  "severity": "medium",
  "language": "English",
  "preferred_followup": "voice_call",
  "created_at": "2026-08-12T18:50:00Z"
}
```

### 💾 SQLite Schema & Reference ID

Escalations are stored in `human_escalations` table inside `backend/data/edubuddy.db` with an application-generated unique reference ID (e.g. `EDU-4821`):
```sql
CREATE TABLE IF NOT EXISTS human_escalations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    escalation_id TEXT UNIQUE NOT NULL,
    user_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    summary TEXT NOT NULL,
    what_agent_checked TEXT,
    topic TEXT,
    severity TEXT NOT NULL,
    language TEXT,
    preferred_followup TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL
);
```

### 🚨 Real Human Notification & Failure Resilience

Notifications are dispatched to a Discord Webhook configured in `.env.local`:
```env
DISCORD_ESCALATION_WEBHOOK_URL=https://discord.com/api/webhooks/your_webhook_id/your_webhook_token
```
If Discord POST fails or is unreachable, the SQLite record remains **100% safe**, and the agent returns spoken reassurance:  
*"Your request has been recorded. Your reference number is EDU-4821. There was a temporary problem notifying the support team, but your request is safely stored."*

### 🧪 Running Unit Tests

Run the complete 13-case test suite:
```powershell
cd "c:\Users\Sunit\OneDrive\Documents\Projects\1st day murf\murf-livekit-starter\backend"
.venv\Scripts\python.exe -m pytest tests/test_escalation.py -v
```

Or run all backend unit tests:
```powershell
.venv\Scripts\python.exe -m pytest tests/ -v
```

### 🎬 Manual Day 7 Demonstration Steps

- **DEMO 1 (Escalation Path with Permission YES)**:
  1. Start EduBuddy and say *"Give me a vocabulary exercise"*.
  2. Say *"I've tried this several times and I'm getting frustrated. Can I talk to a real teacher?"*.
  3. EduBuddy asks for permission: *"I can send a short summary... Would you like me to do that?"*.
  4. Say *"Yes"*.
  5. `create_escalation` executes, generates reference ID `EDU-XXXX`, posts to Discord webhook, and displays in the Human Help Requests Dashboard.

- **DEMO 2 (Normal Path without Escalation)**:
  1. Say *"Give me a beginner vocabulary exercise"*.
  2. Answer the question. `fetch_next_exercise` and `score_spoken_answer` run normally without creating an escalation.

---

## ⚙️ Customizing the Agent

To modify your agent's personality, domain knowledge, or voice:

1. **System Persona**: Edit `SYSTEM_PROMPT` in `backend/src/prompt.py`.
2. **Voice Selection**: Update `voice`, `locale`, or `style` in `murf.TTS(...)` inside `backend/src/agent.py`.
3. **Adding Custom Tools**: Decorate async functions with `@llm.function_tool()` to allow the agent to execute real-time domain actions.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).



