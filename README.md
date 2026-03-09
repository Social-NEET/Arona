# 🏨 Hotel HR Policy Agent — WhatsApp + Claude

A WhatsApp chatbot that answers hotel staff HR questions using the hotel's
actual policy documents. Staff text a WhatsApp number, the agent searches
the HR handbook, and Claude replies with an accurate, cited answer.

---

## 🗂️ File Structure

```
hotel_agent/
├── main.py           ← All the code (FastAPI + Claude + ChromaDB)
├── requirements.txt  ← Python dependencies
├── env.example       ← Environment variables template
└── README.md         ← This file
```

---

## 🚀 Step-by-Step Setup

### Step 1 — Install Python dependencies

```bash
pip install -r requirements.txt
```

---

### Step 2 — Get your API keys

**Anthropic (Claude):**
1. Go to https://console.anthropic.com
2. Create an account and add a payment method
3. Go to API Keys → Create Key
4. Copy the key

**Twilio (WhatsApp):**
1. Go to https://www.twilio.com and create a free account
2. In the console, go to Messaging → Try it Out → Send a WhatsApp message
3. This gives you a sandbox WhatsApp number to test with
4. Copy your Account SID and Auth Token from the dashboard

---

### Step 3 — Set environment variables

```bash
cp env.example .env
# Open .env and fill in your keys, then:
export $(cat .env | xargs)
```

---

### Step 4 — Load an HR document

Find a hotel HR handbook PDF (or use any policy document to test).
Then run Python and call the loader:

```python
from main import load_pdf_to_vectordb
load_pdf_to_vectordb("your_handbook.pdf", hotel_id="hotel_001")
```

Or use the admin endpoint once the server is running:
```bash
curl -X POST http://localhost:8000/admin/upload-doc \
  -F "file=@your_handbook.pdf" \
  -F "hotel_id=hotel_001"
```

---

### Step 5 — Run the server

```bash
uvicorn main:app --reload --port 8000
```

Test it immediately (no WhatsApp needed yet):
```
http://localhost:8000/admin/test?question=How many sick days do I get?
```

---

### Step 6 — Expose your server to the internet (for WhatsApp)

Twilio needs to reach your server via a public URL. Use ngrok for testing:

```bash
# Install ngrok: https://ngrok.com
ngrok http 8000
```

Copy the https URL it gives you, e.g.:
```
https://abc123.ngrok.io
```

---

### Step 7 — Connect Twilio to your server

1. Go to Twilio Console → Messaging → Settings → WhatsApp Sandbox Settings
2. Set "When a message comes in" to:
   ```
   https://abc123.ngrok.io/webhook/whatsapp
   ```
3. Save

---

### Step 8 — Test on WhatsApp!

1. Follow Twilio's instructions to join the sandbox
   (usually send a specific message to their number)
2. Send any HR question to the WhatsApp number
3. You should get an answer back within seconds 🎉

---

## 💰 Going to Production (selling to hotels)

### Replace ngrok with real hosting:
- Sign up at https://railway.app (free tier available)
- Connect your GitHub repo
- Add environment variables in Railway dashboard
- Railway gives you a permanent public URL

### Going live with WhatsApp (not sandbox):
- Apply for WhatsApp Business API access in Meta Business Manager
- Or use Twilio's paid WhatsApp tier (~$0.005 per conversation)
- Each hotel gets their own WhatsApp number

### Per hotel setup:
1. Get their HR PDF documents
2. Load into ChromaDB with their hotel_id
3. Point their WhatsApp number to your server
4. Done — charge them monthly

---

## 🔧 Customization Tips

- **Multiple hotels:** Each hotel has a unique `hotel_id` — their docs are
  stored separately so answers never bleed across hotels
- **Add more tools:** See the agent building guide to add tools like
  maintenance request logging, shift lookups, etc.
- **Languages:** Claude automatically detects and replies in the language
  the staff member writes in — no extra setup needed

---

## 📞 Support

Questions? Refer back to the build plan conversation for full context
on architecture decisions and next steps.
