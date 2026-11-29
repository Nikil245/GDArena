export const SITE_LINKS = {
  productName: "GDArena",
  tagline: "Practise group discussions with an AI panel, anytime.",
  liveDemoUrl: "https://gdarena-4h9r.onrender.com",
  githubUrl: "https://github.com/Nikil245/GDArena",
  builtByName: "Nikil S Suvarna",
} as const;

export const NAV_ANCHORS = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#personas", label: "Personas" },
  { href: "#faq", label: "FAQ" },
] as const;

export const TICKER_KEYWORDS = [
  "Topics",
  "Turns",
  "Voice",
  "Scoring",
  "Feedback",
  "Reports",
] as const;

export interface HowItWorksStep {
  number: string;
  title: string;
  description: string;
  caption: string;
  image: {
    src: string;
    width: number;
    height: number;
    alt: string;
  };
  windowTitle: string;
}

export const HOW_IT_WORKS_STEPS: readonly HowItWorksStep[] = [
  {
    number: "01",
    title: "Set up the room",
    description:
      "Enter a custom topic or let the server pick from 37 built-in prompts across four categories. Choose 2 to 10 seats, a session length (10 minutes by default), and an optional per-turn cap.",
    caption: "Room setup at /create — empty seats fill automatically with AI personas when started.",
    image: {
      src: "/landing/screens/02-setup.webp",
      width: 1920,
      height: 1122,
      alt: "GDArena room setup form showing custom or bank topic selection, 2 to 10 participant seats, 10-minute default duration, optional per-turn limit, and a quick-join room code panel.",
    },
    windowTitle: "gdarena / create",
  },
  {
    number: "02",
    title: "Speak with your mic when it is your turn",
    description:
      "Raise your hand to join the live queue. When the floor opens for you, click to record with your microphone—Groq Whisper transcribes your turn automatically, with a text fallback always ready.",
    caption: "Live 3D conference room while recording a spoken turn via the browser microphone.",
    image: {
      src: "/landing/screens/10-mic-recording.webp",
      width: 1920,
      height: 1120,
      alt: "GDArena live 3D discussion table while the human participant holds the floor with the red Stop and Submit microphone recording bar active, alongside the live transcript and leaderboard.",
    },
    windowTitle: "gdarena / room",
  },
  {
    number: "03",
    title: "Get scored and see your report",
    description:
      "Every completed turn is evaluated in the background across Relevance, Clarity, Content, and Teamwork. When the timer finishes, review the final leaderboard, Best Performer, strengths, and improvements.",
    caption: "Session results screen with per-criterion averages, individual feedback, and full transcript.",
    image: {
      src: "/landing/screens/09-results.webp",
      width: 1920,
      height: 1122,
      alt: "GDArena session results screen displaying the Best Performer card, Final Leaderboard with Relevance, Clarity, Content, and Teamwork averages, and per-participant evaluation cards.",
    },
    windowTitle: "gdarena / results",
  },
];

export interface StoryStep {
  id: string;
  minute: string;
  phase: string;
  title: string;
  description: string;
  detail: string;
  windowTitle: string;
  image: {
    src: string;
    width: number;
    height: number;
    alt: string;
  };
}

export const MINUTE_BY_MINUTE_STEPS: readonly StoryStep[] = [
  {
    id: "topic-and-seats",
    minute: "00:00",
    phase: "Lobby",
    title: "Topic and seats lock in",
    description:
      "Share the 6-character code or start solo. You act as host when no separate moderator joins, and every unfilled seat is reserved for a distinct AI persona.",
    detail: "2 to 10 seats · 10:00 default timer · Audio unlocked on join",
    windowTitle: "gdarena / lobby",
    image: {
      src: "/landing/screens/04-lobby.webp",
      width: 1920,
      height: 1118,
      alt: "GDArena session lobby showing the chosen topic, 10-minute session length, joined host, and 3D table preview with five seats marked AI on start.",
    },
  },
  {
    id: "raise-hand",
    minute: "01:15",
    phase: "Floor queue",
    title: "Raise your hand for the floor",
    description:
      "One participant speaks at a time from a server-ordered raise-hand queue. Human participants receive queue priority by default so you are never locked out by fast AI responses.",
    detail: "Server-authoritative queue · Hand #1 and #2 tags over avatars",
    windowTitle: "gdarena / 3d table",
    image: {
      src: "/landing/screens/01-room-3d.webp",
      width: 1920,
      height: 1118,
      alt: "GDArena 3D discussion room with Meera marked Speaking, Rohan and Vikram queued as Hand #1 and Hand #2, live countdown timers, and the Raise Hand control.",
    },
  },
  {
    id: "speak-into-mic",
    minute: "03:40",
    phase: "Your turn",
    title: "Speak into your microphone",
    description:
      "When your seat becomes the active speaker, click to record with MediaRecorder. Stop to transcribe via Groq Whisper and post straight to the transcript—or switch to text if you prefer.",
    detail: "Auto-stops near turn timeout · 60s default floor limit",
    windowTitle: "gdarena / recording",
    image: {
      src: "/landing/screens/10-mic-recording.webp",
      width: 1920,
      height: 1120,
      alt: "Active human speaker recording a microphone turn in GDArena with the red Recording bar, Yield Turn option, and live turn limit countdown.",
    },
  },
  {
    id: "ai-counter-argument",
    minute: "05:20",
    phase: "AI response",
    title: "An AI participant counters aloud",
    description:
      "AI personas respond to recent turns by name in 40 to 60 words of spoken English, played through neural voices while the next queued AI prefetches in the background.",
    detail: "Groq Orpheus WAV + Edge TTS MP3 fallback · 3D/2D view toggle",
    windowTitle: "gdarena / 2d view",
    image: {
      src: "/landing/screens/05-room-2d.webp",
      width: 1920,
      height: 1120,
      alt: "GDArena 2D table view toggled inside a running room showing Vikram speaking with Data-Driven Thinker label, Ananya and Rohan queued, and recent scored turns.",
    },
  },
  {
    id: "live-scoring",
    minute: "07:50",
    phase: "Live evaluation",
    title: "Every turn is scored in the background",
    description:
      "While the floor moves on without waiting, the backend scores each completed turn from 0 to 10 on Relevance, Clarity, Content, and Teamwork, appending a one-line note and updating rankings.",
    detail: "Non-blocking async evaluation · Real-time leaderboard",
    windowTitle: "gdarena / live transcript",
    image: {
      src: "/landing/screens/06-transcript-scores.webp",
      width: 570,
      height: 486,
      alt: "Live transcript card showing Arjun's turn scored 8 out of 10 with Relevance 9, Clarity 8, Content 8, Teamwork 7, and a one-line assessment comment.",
    },
  },
  {
    id: "final-report",
    minute: "10:00",
    phase: "Session report",
    title: "Review your full evaluation report",
    description:
      "When the countdown reaches zero—or the moderator ends the GD—temporary audio clips are cleaned up and the server compiles criterion averages, strengths, actionable improvements, and the archive.",
    detail: "Best Performer · Per-participant feedback · Full transcript",
    windowTitle: "gdarena / report",
    image: {
      src: "/landing/screens/09-results.webp",
      width: 1920,
      height: 1122,
      alt: "Completed GDArena session results screen with Best Performer summary, ranked Final Leaderboard across all four criteria, and individual evaluation cards.",
    },
  },
];

export interface ScoreCriterion {
  key: string;
  label: string;
  score: number;
  summary: string;
}

export const SAMPLE_SCORECARD: readonly ScoreCriterion[] = [
  {
    key: "relevance",
    label: "Relevance",
    score: 9,
    summary: "On-topic and directly responsive to the flow of the discussion.",
  },
  {
    key: "clarity",
    label: "Clarity",
    score: 8,
    summary: "Structured, concise spoken delivery that is easy to follow.",
  },
  {
    key: "content",
    label: "Content",
    score: 8,
    summary: "Substantive reasoning backed by concrete examples or trade-offs.",
  },
  {
    key: "teamwork",
    label: "Teamwork",
    score: 9,
    summary: "Acknowledges peers constructively and builds or bridges ideas.",
  },
];

export interface PersonaCardData {
  key: string;
  name: string;
  label: string;
  description: string;
  tier: "Core · Orpheus" | "Orpheus" | "Edge TTS";
}

// Verified verbatim from backend/app/services/personas.py
export const AI_PERSONAS: readonly PersonaCardData[] = [
  {
    key: "aggressive_debater",
    name: "Arjun",
    label: "Aggressive Debater",
    description:
      "Assertive; takes strong stances and challenges weak arguments head-on.",
    tier: "Core · Orpheus",
  },
  {
    key: "calm_analyst",
    name: "Meera",
    label: "Calm Analyst",
    description:
      "Measured and structured; breaks the problem into parts and weighs both sides.",
    tier: "Core · Orpheus",
  },
  {
    key: "data_driven",
    name: "Vikram",
    label: "Data-Driven Thinker",
    description:
      "Backs points with numbers, studies and real-world examples.",
    tier: "Core · Orpheus",
  },
  {
    key: "empathetic",
    name: "Ananya",
    label: "Empathetic Listener",
    description:
      "Focuses on human impact and inclusion; builds on others' ideas.",
    tier: "Core · Orpheus",
  },
  {
    key: "devils_advocate",
    name: "Rohan",
    label: "Devil's Advocate",
    description:
      "Deliberately argues against the dominant view to stress-test it.",
    tier: "Core · Orpheus",
  },
  {
    key: "visionary",
    name: "Kavya",
    label: "Optimistic Visionary",
    description: "Big-picture and future-focused; highlights opportunities.",
    tier: "Orpheus",
  },
  {
    key: "pragmatist",
    name: "Sameer",
    label: "Pragmatic Realist",
    description: "Cares about implementation, cost and feasibility.",
    tier: "Edge TTS",
  },
  {
    key: "storyteller",
    name: "Ishita",
    label: "Storyteller",
    description:
      "Makes points through short anecdotes and relatable examples.",
    tier: "Edge TTS",
  },
  {
    key: "consensus_builder",
    name: "Dev",
    label: "Consensus Builder",
    description:
      "Summarises, finds common ground and moves the group forward.",
    tier: "Edge TTS",
  },
  {
    key: "questioner",
    name: "Nisha",
    label: "Sharp Questioner",
    description: "Asks probing questions that expose hidden assumptions.",
    tier: "Edge TTS",
  },
];

export const AUDIO_SAMPLE = {
  src: "/landing/audio/ai-voice-sample.mp3",
  speakerName: "Vikram",
  personaLabel: "Data-Driven Thinker",
  durationSeconds: 22,
  transcript:
    "I hear that, Rohan, and the learning curve does bite, but consider the long-term maintenance savings. When you eliminate a handful of memory-related incidents, you often cut debugging time by roughly half, which translates into faster feature cycles later on. Plus, the growing crate ecosystem is already filling many gaps developers used to build from scratch.",
} as const;

export interface FeatureItem {
  number: string;
  title: string;
  description: string;
  iconKey:
    | "mic"
    | "volume"
    | "box"
    | "hand"
    | "shield"
    | "barChart"
    | "fileText"
    | "alert"
    | "smartphone";
}

export const FEATURES_LIST: readonly FeatureItem[] = [
  {
    number: "01",
    title: "Voice input with Whisper",
    description:
      "Record directly in the browser with MediaRecorder, verify levels beforehand in the pre-join Microphone Check, and transcribe via Groq Whisper—or switch to typed turns anytime.",
    iconKey: "mic",
  },
  {
    number: "02",
    title: "Natural AI voices with fallback",
    description:
      "AI points are spoken aloud through Groq Orpheus WAV voices with automatic retry, cooldown handling, Microsoft Edge TTS fallback, and background prefetching to cut pauses between speakers.",
    iconKey: "volume",
  },
  {
    number: "03",
    title: "3D table with 2D toggle",
    description:
      "Sit around an interactive Three.js conference table with mouth animation driven by Web Audio levels and raised-hand gestures, or toggle to the clean 2D layout (also used automatically when WebGL is unavailable).",
    iconKey: "box",
  },
  {
    number: "04",
    title: "Raise-hand queue and turn timer",
    description:
      "Server-authoritative clocks broadcast session and per-turn countdowns every second, enforcing one active speaker at a time with queue priority for human participants.",
    iconKey: "hand",
  },
  {
    number: "05",
    title: "Moderator controls",
    description:
      "A dedicated moderator—or the first player acting as host—can start or end the session, skip or grant the floor, read per-turn AI comments, and apply score adjustments with notes.",
    iconKey: "shield",
  },
  {
    number: "06",
    title: "Live leaderboard",
    description:
      "Rankings update in real time over WebSocket as background turn evaluations complete, displaying turns taken, average turn score, moderator adjustments, and total points.",
    iconKey: "barChart",
  },
  {
    number: "07",
    title: "Final evaluation reports",
    description:
      "Every finished room produces a ranked breakdown across Relevance, Clarity, Content, and Teamwork, names the Best Performer, lists strengths and improvements, and archives the full transcript.",
    iconKey: "fileText",
  },
  {
    number: "08",
    title: "Honest usage-limit alerts",
    description:
      "When free-tier LLM or Whisper limits are reached, AI seats pause cleanly with an estimated resume countdown, moderators can continue with humans only, and unscored turns are labelled transparently.",
    iconKey: "alert",
  },
  {
    number: "09",
    title: "Works on mobile",
    description:
      "Responsive layouts from room setup to the live discussion table and final results let you practise or moderate from a phone browser without installing an app.",
    iconKey: "smartphone",
  },
];

export const MOBILE_SCREENS = [
  {
    src: "/landing/mobile/m-01-setup.webp",
    width: 399,
    height: 705,
    label: "Room setup",
    alt: "GDArena mobile room setup screen showing custom topic input and participant seat selector.",
  },
  {
    src: "/landing/mobile/m-02-room.webp",
    width: 399,
    height: 705,
    label: "Live 3D room",
    alt: "GDArena mobile live discussion room with countdown timers, 3D/2D toggle, and four seated participants.",
  },
  {
    src: "/landing/mobile/m-03-results.webp",
    width: 399,
    height: 705,
    label: "Final report",
    alt: "GDArena mobile session results screen showing Best Performer, Final Leaderboard, and evaluation notes.",
  },
] as const;

export const AUDIENCE_CARDS = [
  {
    title: "Placement students",
    description:
      "Rehearse structured openings, counterpoints, and concise 45-second turns before campus recruitment rounds—without waiting to assemble six classmates.",
    fit: "Solo or small-group practice · 37 built-in topics",
  },
  {
    title: "MBA aspirants",
    description:
      "Test arguments across current affairs, business, social, and abstract prompts against assertive debaters, analysts, and devil's advocates.",
    fit: "4-criterion scoring · Actionable post-session notes",
  },
  {
    title: "College training cells",
    description:
      "Run timed mock sessions in a lab or remotely using shareable 6-character room codes, mixing human cohorts with AI seats whenever a group is short.",
    fit: "2 to 10 seats · Dedicated moderator role",
  },
  {
    title: "Moderators and teachers",
    description:
      "Observe from a dedicated moderator desk, grant or skip turns, inspect live score comments, apply manual point adjustments, and review the saved transcript.",
    fit: "Live score notes · +/- adjustments (-10 to +10)",
  },
] as const;

export const STACK_GROUPS = [
  {
    label: "Frontend",
    items: [
      "Next.js 15 (App Router)",
      "React 19 & TypeScript 5",
      "Tailwind CSS 3.4",
      "Three.js, React Three Fiber & Drei",
      "lucide-react & Web Audio API",
    ],
  },
  {
    label: "Backend & state",
    items: [
      "Python 3.12+ & FastAPI",
      "Uvicorn & native WebSockets",
      "SQLModel & SQLite persistence",
      "Pydantic v2 validation",
      "Server-authoritative room timers",
    ],
  },
  {
    label: "AI & voice pipeline",
    items: [
      "OpenAI SDK (Groq openai/gpt-oss-120b + fallback)",
      "Groq Whisper STT (whisper-large-v3-turbo)",
      "Groq Orpheus WAV TTS + edge-tts MP3 fallback",
      "Background next-AI prefetching",
      "Async turn scoring & report builder",
    ],
  },
] as const;

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: "is-it-free",
    question: "Is GDArena free to use?",
    answer:
      "Yes. GDArena is open-source under the MIT license, and the hosted demo is free to use with no account or sign-up required. You can also run it locally with your own Groq API key or with the built-in mock providers for offline testing.",
  },
  {
    id: "need-microphone",
    question: "Do I need a microphone?",
    answer:
      "A microphone gives the closest feel to a live group discussion, and the join screen includes a built-in Microphone Check to test your input beforehand. If you do not have a mic or prefer typing, click \"Use text instead\" in Floor Controls at any time to submit written turns.",
  },
  {
    id: "which-browsers",
    question: "Which browsers work?",
    answer:
      "Any modern desktop or mobile browser (Chrome, Edge, Firefox, or Safari) over HTTPS or localhost. Microphone capture uses MediaRecorder and Web Audio, and the 3D conference table uses WebGL—automatically falling back to the 2D table view if WebGL is unavailable or disabled.",
  },
  {
    id: "ai-usage-limit",
    question: "What happens when the AI usage limit is reached?",
    answer:
      "The public demo runs on Groq's free tier, which applies per-minute and daily quotas. If that limit is hit, GDArena surfaces an amber status banner with an estimated resume time, pauses AI seats cleanly instead of failing silently, lets moderators choose \"Continue without AI\" or end the session, labels turns spoken during the pause as Not scored, and resumes AI participants automatically once quota resets. If Whisper transcription is busy, you can retry or switch to text without losing your turn.",
  },
  {
    id: "first-load-cold-start",
    question: "Why can the first load take up to a minute?",
    answer:
      "The FastAPI backend is hosted on Render's free tier, which puts idle services to sleep. Opening GDArena silently sends a background health ping to wake the server early; if you create or join a room while it is still booting (typically 30 to 60 seconds), a progress overlay shows live status updates and continues automatically as soon as the server is ready.",
  },
  {
    id: "without-ai",
    question: "Can I use it without AI participants?",
    answer:
      "Yes. Empty seats are only filled with AI personas when fewer human players join than the room's total seat count. To run a human-only group discussion in the web app, set Participants to match your group size (2 to 10 human players, plus an optional Moderator) so zero seats remain open. Moderators can also click \"Continue without AI\" if AI pauses mid-session, and the REST API supports fill_with_ai: false directly.",
  },
];

