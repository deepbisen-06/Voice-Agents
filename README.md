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

## ⚙️ Customizing the Agent

To modify your agent's personality, domain knowledge, or voice:

1. **System Persona**: Edit `SYSTEM_PROMPT` in `backend/src/prompt.py`.
2. **Voice Selection**: Update `voice`, `locale`, or `style` in `murf.TTS(...)` inside `backend/src/agent.py`.
3. **Adding Custom Tools**: Decorate async functions with `@llm.function_tool()` to allow the agent to execute real-time domain actions.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).

