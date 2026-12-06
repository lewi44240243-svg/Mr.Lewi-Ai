
import express from 'express';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import path from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

dotenv.config();

const requiredEnv = [
  'GEMINI_API_KEY',
  'APP_PASSCODE',
  'JWT_SECRET',
  'FIREBASE_PROJECT_ID',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY'
];

for (const key of requiredEnv) {
  if (!process.env[key]) {
    console.error(`Missing environment variable: ${key}`);
    process.exit(1);
  }
}

const firebaseApp = getApps().length
  ? getApps()[0]
  : initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
      })
    });

const db = getFirestore(firebaseApp);
const chatCollection = db.collection(process.env.FIRESTORE_CHAT_COLLECTION || 'mrlewi_chat');

const app = express();
const PORT = process.env.PORT || 3000;
app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: false
}));
app.use(express.json({ limit: '20mb' }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100
});

app.use('/api/', apiLimiter);

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ')
    ? header.slice(7)
    : '';

  if (!token) {
    return res.status(401).json({ error: 'Login required' });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

app.post('/api/login', (req, res) => {
  const { password } = req.body || {};

  if (password !== process.env.APP_PASSCODE) {
    return res.status(401).json({ error: 'Incorrect password' });
  }

  const token = jwt.sign(
    { owner: true },
    process.env.JWT_SECRET,
    { expiresIn: '12h' }
  );

  res.json({ token });
});

app.get('/api/history', authMiddleware, async (req, res) => {
  try {
    const snapshot = await chatCollection.get();

    const history = snapshot.docs.map(doc => {
      const data = doc.data();

      return {
        id: doc.id,
        role: data.Role || 'user',
        text: data.Text || '',
        createdAt: data.createdAt?.toDate
          ? data.createdAt.toDate().toISOString()
          : null,
        sources: data.sources || [],
        searchEntryPoint: data.searchEntryPoint || ''
      };
    });

    history.sort((a, b) => {
      return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
    });

    res.json({ history });
  } catch (error) {
    console.error('History read error:', error);
    res.status(500).json({ error: 'Could not load chat history' });
  }
});

app.post('/api/history', authMiddleware, async (req, res) => {
  try {
    const { role, text, sources = [], searchEntryPoint = '' } = req.body || {};

    if (!['user', 'model'].includes(role) || typeof text !== 'string') {
      return res.status(400).json({ error: 'Invalid message data' });
    }

    const docRef = await chatCollection.add({
      Role: role,
      Text: text,
      createdAt: FieldValue.serverTimestamp(),
      sources: Array.isArray(sources)
        ? sources.slice(0, 12).filter(item => item && typeof item.title === 'string' && typeof item.uri === 'string' && /^https?:\/\//i.test(item.uri)).map(item => ({ title: item.title.slice(0, 200), uri: item.uri.slice(0, 2000) }))
        : [],
      searchEntryPoint: typeof searchEntryPoint === 'string' ? searchEntryPoint.slice(0, 30000) : ''
    });

    res.json({ success: true, id: docRef.id });
  } catch (error) {
    console.error('History save error:', error);
    res.status(500).json({ error: 'Could not save message' });
  }
});

function needsWebSearch(message) {
  // Calendar/date questions use the live server clock and do not need Search Grounding.
  return /\b(latest|recent|news|weather|forecast|price|score|result|update)\b|ወቅታዊ|ዜና|የዛሬ ዜና|ዋጋ|ውጤት|የአየር ሁኔታ|የዛሬ ጨዋታ/iu.test(String(message || ''));
}
function getAddisAbabaDateContext() {
  const now = new Date();
  const gregorian = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'full', timeStyle: 'short', timeZone: 'Africa/Addis_Ababa'
  }).format(now);
  const ethiopian = new Intl.DateTimeFormat('am-ET-u-ca-ethiopic', {
    dateStyle: 'full', timeZone: 'Africa/Addis_Ababa'
  }).format(now);
  return `Current date and time in Addis Ababa, Ethiopia: ${gregorian}. Ethiopian calendar date: ${ethiopian}. Use this live date when asked about today; never guess or reuse an old date.`;
}


async function callGemini(parts) {
  const response = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': process.env.GEMINI_API_KEY
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: `You are Mr.Lewi Personal AI. Respond in the same language as the user. Be accurate, explain clearly, and never invent information. ${process.env.GEMINI_ENABLE_SEARCH === 'true' ? 'Google Search grounding is enabled; use it for current facts and cite only returned sources.' : 'Live web search is not enabled in this deployment. Never pretend to have searched or present current facts as verified; tell the user when a live lookup is needed.'} ${getAddisAbabaDateContext()}` }]
        },
        contents: [{ role: 'user', parts }]
      })
    }
  );
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error?.message || 'Gemini API request failed');
    error.status = response.status;
    throw error;
  }
  return data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '';
}

function splitPdfPages(pages, maxChars = 14000) {
  const chunks = [];
  let current = [];
  let size = 0;
  for (const page of pages) {
    const text = page.text || '[No selectable text found on this page.]';
    const pieces = [];
    for (let offset = 0; offset < text.length; offset += 9000) {
      pieces.push(text.slice(offset, offset + 9000));
    }
    for (const piece of pieces) {
      const block = `PAGE ${page.number}${pieces.length > 1 ? ' (continued)' : ''}:\n${piece}`;
      if (current.length && size + block.length > maxChars) {
        chunks.push(current.join('\n\n'));
        current = [];
        size = 0;
      }
      current.push(block);
      size += block.length;
    }
  }
  if (current.length) chunks.push(current.join('\n\n'));
  return chunks;
}

app.post('/api/pdf/analyze', authMiddleware, async (req, res) => {
  try {
    const { message = '', attachment } = req.body || {};
    if (attachment?.mimeType !== 'application/pdf' || typeof attachment?.data !== 'string') {
      return res.status(400).json({ error: 'እባክህ PDF ፋይል ምረጥ።' });
    }
    const pdfBuffer = Buffer.from(attachment.data, 'base64');
    if (!pdfBuffer.length || pdfBuffer.length > 12 * 1024 * 1024) {
      return res.status(413).json({ error: 'PDF-ው ባዶ ነው ወይም ከ12MB በላይ ነው። እባክህ ትንሽ ፋይል ላክ።' });
    }

    const pdf = await getDocument({
      data: new Uint8Array(pdfBuffer),
      useSystemFonts: true,
      disableFontFace: true
    }).promise;
    if (pdf.numPages > 1000) {
      await pdf.destroy();
      return res.status(413).json({ error: 'PDF-ው ከ1000 ገጽ በላይ ነው። በክፍል ከፍለህ ላክ።' });
    }

    const pages = [];
    let totalText = 0;
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const text = content.items.map(item => typeof item.str === 'string' ? item.str : '').join(' ').replace(/\\s+/g, ' ').trim();
      pages.push({ number, text });
      totalText += text.length;
      page.cleanup();
    }
    await pdf.destroy();

    const userTask = String(message || 'ይህን PDF በጥልቀት አብራራልኝ።').slice(0, 5000);
    if (totalText < 80 || pages.some(page => page.text.length < 40)) {
      const prompt = `The attached PDF may be scanned. Read it visually using OCR. ${userTask}\n\nExplain the document in clear, simple Amharic unless the user explicitly requests another language. Cover every page in order, label page numbers, explain important terms and examples, and clearly mention any unreadable page. Do not claim to have read pages you cannot inspect.`;
      const reply = await callGemini([
        { text: prompt },
        { inlineData: { mimeType: 'application/pdf', data: pdfBuffer.toString('base64') } }
      ]);
      return res.json({ reply, pageCount: pdf.numPages, mode: 'visual-pdf' });
    }

    const chunks = splitPdfPages(pages);
    if (chunks.length > 80) {
      return res.status(413).json({ error: 'PDF-ው በጣም ረጅም ነው። በትንንሽ ክፍሎች ከፍለህ ላክ።' });
    }

    const sections = [];
    for (let index = 0; index < chunks.length; index++) {
      const prompt = `The user asks: ${userTask}\n\nThis is part ${index + 1} of ${chunks.length} of a PDF with ${pdf.numPages} pages. Analyze ONLY the page text supplied below, preserving page numbers and order. Explain each page in detailed but simple Amharic (unless another language is requested), define difficult terms, explain examples, extract key facts, and do not skip any supplied page. If a page has no selectable text, say so. Do not invent missing content.\n\n${chunks[index]}`;
      const result = await callGemini([{ text: prompt }]);
      sections.push(`## የPDF ክፍል ${index + 1} / ${chunks.length}\n${result || 'ለዚህ ክፍል መልስ አልተገኘም።'}`);
    }

    const reply = `PDF-ው ${pdf.numPages} ገጾች አሉት። በ${chunks.length} ክፍሎች ተከፍሎ ተተንትኗል።\n\n${sections.join('\n\n')}`;
    res.json({ reply, pageCount: pdf.numPages, chunkCount: chunks.length, mode: 'text-chunks' });
  } catch (error) {
    console.error('PDF analysis error:', error);
    res.status(error.status || 500).json({
      error: error.message || 'PDF ማንበብ አልተሳካም።'
    });
  }
});

app.post('/api/chat', authMiddleware, async (req, res) => {
  try {
    const { message, attachment } = req.body || {};

    if (!message && !attachment) {
      return res.status(400).json({ error: 'Message is required' });
    }

    const parts = [];

    if (message) {
      parts.push({ text: message });
    }

    if (attachment?.data && attachment?.mimeType) {
      parts.push({
        inlineData: {
          mimeType: attachment.mimeType,
          data: attachment.data
        }
      });
    }

    const useWebSearch = needsWebSearch(message);
    const requestBody = {
      systemInstruction: {
        parts: [{ text: `You are Mr.Lewi Personal AI. Respond in the same language as the user. Be accurate and clearly say when you are unsure. ${process.env.GEMINI_ENABLE_SEARCH === 'true' ? 'Google Search grounding is enabled; use it for current facts and cite only returned sources.' : 'Live web search is not enabled in this deployment. Never pretend to have searched or present current facts as verified; tell the user when a live lookup is needed.'} ${getAddisAbabaDateContext()}` }]
      },
      contents: [{ role: 'user', parts }],
      ...(useWebSearch && process.env.GEMINI_ENABLE_SEARCH === 'true' ? { tools: [{ googleSearch: {} }] } : {})
    };

    const response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': process.env.GEMINI_API_KEY
        },
        body: JSON.stringify(requestBody)
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error('Gemini API error:', JSON.stringify({ code: data.error?.code, status: data.error?.status, message: data.error?.message, details: data.error?.details }, null, 2));
      return res.status(response.status).json({
        error: data.error?.message || 'Gemini API request failed'
      });
    }

    const answer =
      data.candidates?.[0]?.content?.parts
        ?.map(part => part.text || '')
        .join('') || 'No response received.';

    const grounding = data.candidates?.[0]?.groundingMetadata || {};
    const sources = (grounding.groundingChunks || [])
      .filter(chunk => chunk.web?.uri)
      .map(chunk => ({ title: chunk.web.title || new URL(chunk.web.uri).hostname, uri: chunk.web.uri }));

    res.json({
      reply: answer,
      sources,
      searchEntryPoint: grounding.searchEntryPoint?.renderedContent || ''
    });
  } catch (error) {
    console.error('Chat error:', error);
    res.status(500).json({ error: 'Chat request failed' });
  }
});

app.post('/api/telegram', authMiddleware, async (req, res) => {
  try {
    const { message } = req.body || {};

    if (!process.env.TELEGRAM_BOT_TOKEN ||
        !process.env.TELEGRAM_CHAT_ID) {
      return res.status(400).json({ error: 'Telegram is not configured' });
    }

    const response = await fetch(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: process.env.TELEGRAM_CHAT_ID,
          text: message
        })
      }
    );

    const data = await response.json();

    if (!response.ok || !data.ok) {
      return res.status(500).json({ error: 'Telegram message failed' });
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Telegram error:', error);
    res.status(500).json({ error: 'Telegram request failed' });
  }
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/icon.png', (req, res) => {
  res.type('image/png');
  res.sendFile(path.resolve(process.cwd(), 'icon.png'));
});

app.use(express.static('public'));

app.listen(PORT, () => {
  console.log(`Mr.Lewi Personal AI running on port ${PORT}`);
});
