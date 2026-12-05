import express from 'express';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { timingSafeEqual } from 'node:crypto';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const required = ['GEMINI_API_KEY', 'APP_PASSCODE', 'JWT_SECRET'];
const missing = required.filter((key) => !process.env[key]);

if (missing.length) {
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '25mb' }));

app.use('/api/', rateLimit({
  windowMs: 60_000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false
}));

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';

  try {
    if (!token) throw new Error('Missing token');
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({
      error: 'Session expired. Please unlock Mr.Lewi again.'
    });
  }
}

app.post('/api/login', (req, res) => {
  const supplied = String(req.body?.passcode || '');
  const expected = String(process.env.APP_PASSCODE || '');

  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);

  const valid = a.length === b.length && timingSafeEqual(a, b);

  if (!valid) {
    return res.status(401).json({ error: 'Incorrect passcode. Try again.' });
  }

  const token = jwt.sign(
    { owner: true },
    process.env.JWT_SECRET,
    { expiresIn: '12h' }
  );

  res.json({ token });
});

app.post('/api/chat', requireAuth, async (req, res) => {
  try {
    const contents = req.body?.contents;

    if (!Array.isArray(contents) || contents.length === 0) {
      return res.status(400).json({
        error: 'Chat contents are required.'
      });
    }

    const model = String(
      req.body?.model || 'gemini-2.5-flash'
    ).replace(/[^a-zA-Z0-9._-]/g, '');

    const endpoint =
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': process.env.GEMINI_API_KEY
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{
            text: "You are Mr.Lewi's elite Personal AI assistant. Provide deep, structured, accurate analysis and up-to-date daily news. Use Google Search when needed for current events, facts, and verification. Always respond clearly in the language the user asks in (Amharic or English)."
          }]
        },
        contents,
        tools: [{ googleSearch: {} }]
      })
    });

    const data = await upstream.json();

    if (!upstream.ok) {
      const message =
        data?.error?.message ||
        `Gemini request failed (${upstream.status}).`;

      return res.status(upstream.status).json({ error: message });
    }

    res.json(data);
  } catch (error) {
    console.error('Gemini request error:', error);
    res.status(500).json({
      error: 'Server could not complete the AI request.'
    });
  }
});

app.post('/api/telegram', requireAuth, async (req, res) => {
  try {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;

    if (!token || !chatId) {
      return res.status(503).json({
        error: 'Telegram is not configured on the server.'
      });
    }

    const text = String(req.body?.text || '').slice(0, 4000);

    if (!text) {
      return res.status(400).json({
        error: 'Message text is required.'
      });
    }

    const upstream = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text })
      }
    );

    const data = await upstream.json();

    if (!upstream.ok || !data.ok) {
      return res.status(502).json({
        error: data.description || 'Telegram send failed.'
      });
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Telegram request error:', error);
    res.status(500).json({
      error: 'Server could not send the Telegram message.'
    });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'Mr.Lewi Personal AI' });
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Mr.Lewi Personal AI listening on port ${PORT}`);
});
