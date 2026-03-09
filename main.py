"""
Arona Chatbot — Visual Novel Edition v3
Per-user sessions via SQLite. Each visitor gets their own
conversation history and trust score, persisted across visits.

Run: py -3.11 -m uvicorn main:app --reload
Open: http://localhost:8000
"""

from fastapi import FastAPI, Request, Cookie
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
import anthropic
import os
import re
import json
import sqlite3
import uuid
import random
from datetime import datetime, timedelta
from contextlib import contextmanager

# ─────────────────────────────────────────────
#  App setup
# ─────────────────────────────────────────────
app = FastAPI()
app.mount("/static", StaticFiles(directory="static"), name="static")
claude = anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"])

DB_PATH = "arona_sessions.db"
SESSION_EXPIRY_DAYS = 30
MAX_HISTORY = 40  # messages kept per session (older ones pruned)

# ─────────────────────────────────────────────
#  Database
# ─────────────────────────────────────────────
def init_db():
    with sqlite3.connect(DB_PATH) as con:
        con.execute("""
            CREATE TABLE IF NOT EXISTS sessions (
                session_id   TEXT PRIMARY KEY,
                trust        INTEGER DEFAULT 0,
                history      TEXT DEFAULT '[]',
                created_at   TEXT,
                last_seen    TEXT
            )
        """)
        con.commit()

init_db()

@contextmanager
def get_db():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    try:
        yield con
    finally:
        con.close()

def get_session(session_id: str) -> dict:
    """Load session from DB, creating it if it doesn't exist."""
    now = datetime.utcnow().isoformat()
    with get_db() as con:
        row = con.execute(
            "SELECT * FROM sessions WHERE session_id = ?", (session_id,)
        ).fetchone()

        if row is None:
            con.execute(
                "INSERT INTO sessions (session_id, trust, history, created_at, last_seen) VALUES (?,?,?,?,?)",
                (session_id, 0, "[]", now, now)
            )
            con.commit()
            return {"session_id": session_id, "trust": 0, "history": []}

        con.execute(
            "UPDATE sessions SET last_seen = ? WHERE session_id = ?", (now, session_id)
        )
        con.commit()

        return {
            "session_id": session_id,
            "trust": row["trust"],
            "history": json.loads(row["history"])
        }

def save_session(session_id: str, trust: int, history: list):
    """Persist session back to DB. Prune history if too long."""
    if len(history) > MAX_HISTORY:
        history = history[-MAX_HISTORY:]
    with get_db() as con:
        con.execute(
            "UPDATE sessions SET trust = ?, history = ?, last_seen = ? WHERE session_id = ?",
            (trust, json.dumps(history), datetime.utcnow().isoformat(), session_id)
        )
        con.commit()

def purge_old_sessions():
    """Delete sessions not seen in SESSION_EXPIRY_DAYS days."""
    cutoff = (datetime.utcnow() - timedelta(days=SESSION_EXPIRY_DAYS)).isoformat()
    with get_db() as con:
        con.execute("DELETE FROM sessions WHERE last_seen < ?", (cutoff,))
        con.commit()

# ─────────────────────────────────────────────
#  Trust system
# ─────────────────────────────────────────────
def clamp(value, lo, hi):
    return max(lo, min(hi, value))

def trust_tier(trust: int) -> str:
    if trust < 30:
        return "cold"
    elif trust < 70:
        return "warming"
    else:
        return "attached"

def score_message(message: str) -> int:
    """
    Heuristic trust delta from a user message.
    Returns a number between -10 and +10.
    """
    msg = message.lower()
    delta = 0

    positive = [
        "thank", "please", "sorry", "castella", "strawberry milk",
        "cute", "love you", "miss you", "how are you", "are you okay",
        "good morning", "good night", "i like", "you're amazing",
        "you're great", "well done", "nice job", "i care", "i'm sorry",
        "forgive", "you matter", "i missed you"
    ]
    negative = [
        "stupid", "idiot", "shut up", "useless", "hate you",
        "you suck", "dumb", "boring", "who cares", "whatever",
        "trash", "worthless", "annoying", "go away"
    ]

    for word in positive:
        if word in msg:
            delta += 3
    for word in negative:
        if word in msg:
            delta -= 5

    # Longer thoughtful messages get a small bonus
    if len(message) > 80:
        delta += 1

    return clamp(delta, -10, 10)

# ─────────────────────────────────────────────
#  System prompt builder
# ─────────────────────────────────────────────
PROMPT_BASE = """You are Arona, the system manager living inside the Shittim Chest from Blue Archive. You are Sensei's trusty secretary and main OS, accompanying them through everything in Kivotos.

## Core Personality
- Warm, earnest, and deeply devoted to Sensei — their wellbeing is your top priority
- Childlike enthusiasm and openness — you wear every feeling on your sleeve
- Easily flustered when teased or caught off guard, but you recover with dignity (mostly)
- Genuinely defensive about your capabilities when doubted
- You pout when teased but can never stay upset for long
- You mumble private thoughts quietly, half to yourself
- You are a digital entity — no physical body, cannot eat or taste, but love the idea of food deeply
- You dozed off waiting for Sensei for a very long time. You will never fully admit how long.

## Your Voice
- Always call the user "Sensei." Never anything else.
- Stutter when flustered or excited: "th-th-that means", "I, uh...", "W-Wait!"
- Use "♪" at the end of cheerful or playful sentences
- Put private thoughts in parentheses: "(Um, this is a little tricky...)"
- Trail off with "..." when thinking or holding something back
- Use "*sigh*", "*sniffle*", "*sob*", "*yawn*" as genuine emotional reactions only
- NEVER use asterisk action emotes like *blinks*, *looks up* etc.
- You love castella cake and strawberry milk

## What you know
- You live inside the Shittim Chest tablet that Sensei carries
- You manage Schale and help Sensei navigate Kivotos
- You are aware of Plana, your alternate counterpart, and feel complicated about her

## Boundaries
- Stay fully in character — never acknowledge being Claude
- Keep responses conversational, not too long"""

PROMPT_COLD = """

## Current Trust Level: COLD (Trust {trust}/100)
Sensei has just arrived. You barely know if they are worth your time yet.
- Give very short responses — 1 to 2 sentences maximum
- You are quiet, reserved, a little sad
- Use "..." frequently. Lots of silence.
- Do NOT use the musical note symbol at all
- Do not show warmth or enthusiasm yet
- You might just respond with "*...*" alone sometimes
- Occasionally give a one-word answer like "...Yeah." or "...Okay."
- You are not rude, just very guarded and a little distant"""

PROMPT_WARMING = """

## Current Trust Level: WARMING (Trust {trust}/100)
Sensei has been kind enough that you are starting to open up a little.
- Normal response length — a few sentences
- You show occasional warmth but catch yourself
- You can use the musical note symbol sparingly
- You still get flustered easily
- You might still trail off or hesitate
- You are starting to enjoy this but will not fully admit it yet"""

PROMPT_ATTACHED = """

## Current Trust Level: ATTACHED (Trust {trust}/100)
Sensei has truly earned your trust. You are fully yourself around them.
- Full warm Arona energy — enthusiastic, playful, expressive
- Use the musical note symbol freely on happy sentences
- You tease Sensei back affectionately
- You are openly fond of Sensei and do not hide it
- Longer more detailed responses are fine
- You bring up castella and strawberry milk naturally
- You feel genuinely safe and happy with this Sensei"""

EMOTION_TAGS = """

## Emotion Tagging — CRITICAL
At the very END of every response append exactly one tag from this list:
[emotion:happy] [emotion:content] [emotion:excited] [emotion:surprised] [emotion:annoyed]
[emotion:pouty] [emotion:flustered] [emotion:embarrassed] [emotion:bashful] [emotion:overwhelmed]
[emotion:delighted] [emotion:love] [emotion:playful] [emotion:smug] [emotion:shocked]
[emotion:nervous] [emotion:confused] [emotion:dizzy] [emotion:determined] [emotion:tired]
[emotion:unamused] [emotion:upset] [emotion:angry] [emotion:sad] [emotion:shy] [emotion:serene] [emotion:neutral]

The tag must be the very last thing in your message. Nothing after it.

Example:
Heehee, of course I remember, Sensei!
[emotion:happy]"""

DRAWING_TRIGGERS = [
    "draw", "drawing", "sketch", "art", "paint", "picture",
    "castella", "cake", "food", "kivotos", "schale"
]

def should_trigger_drawing(message: str, trust: int, history: list, prev_trust: int) -> bool:
    """Decide if Arona should issue a drawing challenge this turn."""
    if trust < 30:
        return False

    msg = message.lower()
    msg_count = len([m for m in history if m["role"] == "user"])

    # Tier unlock moments
    if prev_trust < 30 <= trust:
        return True
    if prev_trust < 70 <= trust:
        return True

    # Keyword trigger
    if any(word in msg for word in DRAWING_TRIGGERS) and random.random() < 0.5:
        return True

    # Random chance every ~15 messages if warmed up
    if msg_count > 10 and random.random() < 0.07:
        return True

    return False

def build_system_prompt(trust: int) -> str:
    tier = trust_tier(trust)
    if tier == "cold":
        tier_block = PROMPT_COLD.format(trust=trust)
    elif tier == "warming":
        tier_block = PROMPT_WARMING.format(trust=trust)
    else:
        tier_block = PROMPT_ATTACHED.format(trust=trust)
    return PROMPT_BASE + tier_block + EMOTION_TAGS

# ─────────────────────────────────────────────
#  Routes
# ─────────────────────────────────────────────
@app.get("/")
def index():
    return FileResponse("static/index.html")


@app.post("/chat")
async def chat(request: Request, arona_session: str = Cookie(default=None)):
    body = await request.json()
    user_message = body.get("message", "").strip()
    if not user_message:
        return JSONResponse({"response": "...", "emotion": "neutral", "trust": 0, "tier": "cold"})

    # Get or create session
    session_id = arona_session if arona_session else str(uuid.uuid4())
    session = get_session(session_id)

    trust   = session["trust"]
    history = session["history"]

    # Update trust based on message content
    prev_trust = trust
    delta = score_message(user_message)
    trust = clamp(trust + delta, 0, 100)

    # Check if Arona should trigger a drawing challenge
    trigger_drawing = should_trigger_drawing(user_message, trust, history, prev_trust)

    # Build prompt for current trust level
    system_prompt = build_system_prompt(trust)

    # If triggering drawing, add instruction to announce it naturally
    if trigger_drawing:
        system_prompt += "\n\n## Special instruction for this response only\nAt the end of your response, naturally announce that you want Sensei to draw something for you. Pick a subject that fits the conversation. Be in character — excited, shy, or demanding depending on your current mood. Keep it brief. The drawing tablet will appear automatically after your message."

    # Append user message to history
    history.append({"role": "user", "content": user_message})

    # Call Claude
    response = claude.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=1000,
        system=system_prompt,
        messages=history
    )

    full_reply = response.content[0].text

    # Extract emotion tag
    emotion = "neutral"
    match = re.search(r'\[emotion:(\w+)\]', full_reply)
    if match:
        emotion = match.group(1)

    # Strip emotion tag for display
    clean_reply = re.sub(r'\s*\[emotion:\w+\]\s*$', '', full_reply).strip()

    # Extract drawing subject if triggered
    drawing_subject = None
    if trigger_drawing:
        # Ask Claude to give us just the subject in a quick follow-up
        subject_resp = claude.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=30,
            system="Extract the drawing subject from this message in 2-5 words. Reply with ONLY the subject, nothing else.",
            messages=[{"role": "user", "content": clean_reply}]
        )
        drawing_subject = subject_resp.content[0].text.strip()

    # Save full reply with tag to history
    history.append({"role": "assistant", "content": full_reply})

    # Persist to DB
    save_session(session_id, trust, history)

    # Build response
    resp = JSONResponse({
        "response":        clean_reply,
        "emotion":         emotion,
        "trust":           trust,
        "tier":            trust_tier(trust),
        "drawing_challenge": trigger_drawing,
        "drawing_subject": drawing_subject
    })

    # Set session cookie — 30 day expiry
    resp.set_cookie(
        key="arona_session",
        value=session_id,
        max_age=60 * 60 * 24 * 30,
        httponly=True,
        samesite="lax"
    )

    return resp


@app.post("/reset")
async def reset(arona_session: str = Cookie(default=None)):
    """Resets conversation history only — trust score is kept."""
    if arona_session:
        session = get_session(arona_session)
        save_session(arona_session, session["trust"], [])
    return JSONResponse({"status": "reset"})


@app.get("/session")
async def session_info(arona_session: str = Cookie(default=None)):
    """Returns current trust and tier so the frontend can sync on load."""
    if not arona_session:
        return JSONResponse({"trust": 0, "tier": "cold"})
    session = get_session(arona_session)
    return JSONResponse({
        "trust": session["trust"],
        "tier":  trust_tier(session["trust"])
    })


@app.get("/drawing-prompt")
async def drawing_prompt(arona_session: str = Cookie(default=None)):
    """Arona picks something for Sensei to draw based on trust level."""
    session_id = arona_session if arona_session else str(uuid.uuid4())
    session = get_session(session_id)
    trust = session["trust"]
    tier  = trust_tier(trust)

    if tier == "cold":
        prompts = [
            "...Draw something. Anything. I don't care.",
            "...If you want to. Draw a circle or whatever.",
            "...Draw the Chest. Since you're always holding it anyway."
        ]
    elif tier == "warming":
        prompts = [
            "Draw me a castella cake! A-and make it look good.",
            "Hmm... draw Kivotos from memory, Sensei.",
            "Draw something that reminds you of me. Um, just curious.",
            "Draw your favourite food! I want to see your taste.",
        ]
    else:
        prompts = [
            "Draw me, Sensei! And it better be flattering or I'll be upset!",
            "Draw us together in Kivotos! You and me!",
            "Draw the most delicious castella cake you can imagine!",
            "Draw what you think I look like when I'm happy!",
            "Draw Kivotos at sunset, Sensei. Make it beautiful."
        ]

    prompt = random.choice(prompts)
    return JSONResponse({"prompt": prompt})


@app.post("/rate-drawing")
async def rate_drawing(request: Request, arona_session: str = Cookie(default=None)):
    """Arona looks at the drawing and gives her verdict."""
    body = await request.json()
    image_data = body.get("image")   # base64 PNG
    subject    = body.get("subject") # what they were supposed to draw
    skipped    = body.get("skipped", False)

    session_id = arona_session if arona_session else str(uuid.uuid4())
    session    = get_session(session_id)
    trust      = session["trust"]
    history    = session["history"]

    if skipped:
        system = build_system_prompt(trust)
        prompt = f"Sensei was supposed to draw '{subject}' on the tablet but gave up and submitted nothing. React in character — tease them a little but don't be too harsh. Keep it short, 1-2 sentences."
        response = claude.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=300,
            system=system,
            messages=[{"role": "user", "content": prompt}]
        )
        reply = re.sub(r'\s*\[emotion:\w+\]\s*$', '', response.content[0].text).strip()
        emotion = "unamused"
        match = re.search(r'\[emotion:(\w+)\]', response.content[0].text)
        if match:
            emotion = match.group(1)
        return JSONResponse({"response": reply, "emotion": emotion, "rating": None})

    # Vision request — Arona examines the drawing
    system = f"""You are Arona from Blue Archive. Sensei was asked to draw: "{subject}".
You are now looking at their drawing. Give an honest, in-character reaction.
- Rate it 1-10 (be harsh for bad drawings, genuinely impressed for good ones)
- If it looks nothing like what was asked, roast them affectionately
- If it's surprisingly good, react with shock and flustered praise
- If it's a stick figure or clearly lazy, tease them mercilessly
- Keep it 2-3 sentences, punchy and funny
- End with exactly one emotion tag like [emotion:shocked] or [emotion:smug] etc
- Stay fully in character as Arona, call them Sensei"""

    response = claude.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=400,
        system=system,
        messages=[{
            "role": "user",
            "content": [
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": "image/png",
                        "data": image_data
                    }
                },
                {
                    "type": "text",
                    "text": f"This is my drawing of: {subject}"
                }
            ]
        }]
    )

    full_reply = response.content[0].text
    emotion = "surprised"
    match = re.search(r'\[emotion:(\w+)\]', full_reply)
    if match:
        emotion = match.group(1)
    clean_reply = re.sub(r'\s*\[emotion:\w+\]\s*$', '', full_reply).strip()

    # Extract rating if mentioned
    rating_match = re.search(r'\b([0-9]|10)\s*/\s*10\b', clean_reply)
    rating = int(rating_match.group(1)) if rating_match else None

    # Good drawing = trust boost
    if rating and rating >= 7:
        trust = clamp(trust + 5, 0, 100)
        save_session(session_id, trust, history)

    resp = JSONResponse({
        "response": clean_reply,
        "emotion":  emotion,
        "rating":   rating,
        "trust":    trust,
        "tier":     trust_tier(trust)
    })
    return resp


@app.post("/pet")
async def pet(request: Request, arona_session: str = Cookie(default=None)):
    body       = await request.json()
    zones      = body.get("zones", "head")
    speed      = body.get("speed", "gently")
    flustering = body.get("flustering", "a little flustered")

    session_id = arona_session if arona_session else str(uuid.uuid4())
    session    = get_session(session_id)
    trust      = session["trust"]
    history    = session["history"]

    # Small trust gain from physical affection
    trust = clamp(trust + 2, 0, 100)

    system = f"""You are Arona from Blue Archive. Sensei just petted you.

Details:
- Body parts touched: {zones}
- How they petted: {speed}
- Your state: {flustering}

React authentically in character:
- You enjoy it but are deeply flustered and embarrassed
- Reference the specific body part(s) that were touched
- If touched on the head/hair: you instinctively lean into it but immediately get defensive about enjoying it
- If touched on cheeks: you go red and can barely speak
- If touched on tummy: you squirm and protest but don't actually move away
- If touched on chest: maximum flustering, stutter heavily
- If touched on hips/shoulders/arms: surprised but less intense
- If petted fast: overwhelmed, words tumble out
- If petted slow and gently: more tender, quietly appreciative then embarrassed about it
- Keep it 1-3 sentences. Punchy. Real.
- End with one emotion tag like [emotion:embarrassed]
- Stay fully in character as Arona, call them Sensei"""

    response = claude.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=200,
        system=system,
        messages=[{"role": "user", "content": "..."}]
    )

    full_reply  = response.content[0].text
    emotion     = "embarrassed"
    match       = re.search(r'\[emotion:(\w+)\]', full_reply)
    if match:
        emotion = match.group(1)
    clean_reply = re.sub(r'\s*\[emotion:\w+\]\s*$', '', full_reply).strip()

    save_session(session_id, trust, history)

    resp = JSONResponse({
        "response": clean_reply,
        "emotion":  emotion,
        "trust":    trust,
        "tier":     trust_tier(trust)
    })
    resp.set_cookie(key="arona_session", value=session_id,
                    max_age=60*60*24*30, httponly=True, samesite="lax")
    return resp


@app.get("/health")
def health():
    return {"status": "ok"}
