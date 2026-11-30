// Front desk assistant service. Listens on this computer only (127.0.0.1); the FDS dev server forwards /api/ai to it.
// Read-only: it understands a message and replies. It never books, changes, cancels or touches payments.
import { loadEnv } from './env.js';
import express from 'express';
import { handleChat, cleanNames } from './chat.js';
import { provider } from './llm/index.js';
import { today } from './dates.js';
import { refreshGuard, startGuardLoop, dbStatus } from './dbstate.js';

const replaced = loadEnv();
if (replaced.length) console.log(`Using .env instead of the system variable for: ${replaced.join(', ')}`);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20kb' }));

app.get('/api/ai/health', (_req, res) => res.json({ ok: true, llm: provider(), today: today(), database: dbStatus().status }));

app.post('/api/ai/chat', async (req, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) return res.status(400).json({ error: 'message is required' });
  if (message.length > 500) return res.status(400).json({ error: 'message too long (max 500 characters)' });
  try {
    res.json(await handleChat(message, { roomTypes: cleanNames(req.body?.roomTypes), cookie: req.headers.cookie, lang: req.body?.lang, context: req.body?.context, taskRooms: req.body?.taskRooms }));
  } catch (e) {
    console.error('chat failed:', e.message);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

const port = Number(process.env.AI_PORT || 3002);
await refreshGuard();
startGuardLoop();
app.listen(port, '127.0.0.1', () => console.log(`Front desk assistant service on http://127.0.0.1:${port} (model: ${provider()}, today: ${today()}, database: ${dbStatus().status})`));
