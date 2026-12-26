require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Bot, InlineKeyboard } = require('grammy');
const { Rcon } = require('rcon-client');

const app = express();

const PORT = Number(process.env.PORT) || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN || '';
const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID || '';

const TWITCH_CLIENT_ID = process.env.TWITCH_CLIENT_ID || '';
const TWITCH_CLIENT_SECRET = process.env.TWITCH_CLIENT_SECRET || '';
const TWITCH_CHANNELS = (process.env.TWITCH_CHANNELS || 'varabushek,felex_stream,teomatemagames')
  .split(',')
  .map((item) => item.trim().toLowerCase())
  .filter(Boolean);

const YT_CHANNEL_ID = process.env.YT_CHANNEL_ID || '';

const RCON_HOST = process.env.RCON_HOST || '127.0.0.1';
const RCON_PORT = Number(process.env.RCON_PORT) || 25575;
const RCON_PASSWORD = process.env.RCON_PASSWORD || '';
const RCON_TIMEOUT_MS = Math.max(1000, Number(process.env.RCON_TIMEOUT_MS) || 4000);
const CHAT_CACHE_TTL_MS = Math.min(10000, Math.max(5000, Number(process.env.CHAT_CACHE_TTL_MS) || 8000));
const RCON_CHAT_COMMAND = (process.env.RCON_CHAT_COMMAND || 'list').trim() || 'list';

const TWITCH_TOKEN_URL = process.env.TWITCH_TOKEN_URL || 'https://id.twitch.tv/oauth2/token';
const TWITCH_STREAMS_URL = process.env.TWITCH_STREAMS_URL || 'https://api.twitch.tv/helix/streams';
const YT_RSS_BASE_URL = process.env.YT_RSS_BASE_URL || 'https://www.youtube.com/feeds/videos.xml';

const MEDIA_CACHE_TTL_MS = 2 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;

app.use(cors());
app.use(express.json());

function isConfiguredValue(value) {
  const trimmed = String(value || '').trim();
  return Boolean(trimmed && !trimmed.startsWith('your_'));
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function decodeXmlEntities(str) {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function stripMinecraftFormatting(str) {
  return String(str || '').replace(/§[0-9a-fk-orx]/gi, '').trim();
}

function formatTimeHHMM(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// --- Telegram Bot (Grammy) ---
const bot = isConfiguredValue(BOT_TOKEN) ? new Bot(BOT_TOKEN) : null;

if (bot) {
  bot.on('callback_query:data', async (ctx) => {
    try {
      const rawData = ctx.callbackQuery?.data || '';
      const separatorIdx = rawData.indexOf(':');
      if (separatorIdx === -1) {
        await ctx.answerCallbackQuery({ text: 'Неизвестное действие' });
        return;
      }

      const action = rawData.slice(0, separatorIdx);
      const nick = rawData.slice(separatorIdx + 1) || 'Игрок';
      const originalText = ctx.callbackQuery?.message?.text || '';

      if (action === 'approve') {
        await ctx.editMessageText(`${originalText}\n\n🟢 Статус: ПРИНЯТ (${nick})`);
        await ctx.answerCallbackQuery({ text: `Игрок ${nick} одобрен!` });
        return;
      }

      if (action === 'reject') {
        await ctx.editMessageText(`${originalText}\n\n🔴 Статус: ОТКЛОНЁН`);
        await ctx.answerCallbackQuery({ text: 'Заявка отклонена' });
        return;
      }

      await ctx.answerCallbackQuery({ text: 'Неизвестная команда' });
    } catch (err) {
      console.error('Ошибка обработки callback_query:', err.message);
      await ctx.answerCallbackQuery({ text: 'Ошибка обработки' }).catch(() => {});
    }
  });

  bot.catch((err) => {
    console.error('Ошибка Telegram-бота (Grammy):', err.error || err);
  });
}

// --- Twitch & YouTube Media Cache ---
let twitchTokenCache = {
  accessToken: '',
  expiresAt: 0,
};

let mediaCache = {
  data: null,
  expiresAt: 0,
};
let mediaInFlight = null;

async function getTwitchAppToken(forceRefresh = false) {
  if (!isConfiguredValue(TWITCH_CLIENT_ID) || !isConfiguredValue(TWITCH_CLIENT_SECRET)) {
    return null;
  }

  const now = Date.now();
  if (!forceRefresh && twitchTokenCache.accessToken && now < twitchTokenCache.expiresAt) {
    return twitchTokenCache.accessToken;
  }

  const body = new URLSearchParams({
    client_id: TWITCH_CLIENT_ID,
    client_secret: TWITCH_CLIENT_SECRET,
    grant_type: 'client_credentials',
  });

  const response = await fetchWithTimeout(TWITCH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!response.ok) {
    throw new Error(`Twitch OAuth HTTP ${response.status}`);
  }

  const data = await response.json();
  if (!data?.access_token) {
    throw new Error('Twitch OAuth response missing access_token');
  }

  const expiresInSec = Number(data.expires_in) || 3600;
  const safeTtlMs = Math.max(30, expiresInSec - 60) * 1000;
  twitchTokenCache = {
    accessToken: data.access_token,
    expiresAt: Date.now() + safeTtlMs,
  };

  return twitchTokenCache.accessToken;
}

async function fetchLiveTwitchStream() {
  if (!TWITCH_CHANNELS.length) return null;
  if (!isConfiguredValue(TWITCH_CLIENT_ID) || !isConfiguredValue(TWITCH_CLIENT_SECRET)) {
    return null;
  }

  const params = new URLSearchParams();
  TWITCH_CHANNELS.forEach((login) => params.append('user_login', login));
  const streamsUrl = `${TWITCH_STREAMS_URL}?${params.toString()}`;

  const queryStreams = async (token) => {
    return fetchWithTimeout(streamsUrl, {
      headers: {
        'Client-ID': TWITCH_CLIENT_ID,
        Authorization: `Bearer ${token}`,
      },
    });
  };

  let token = await getTwitchAppToken(false);
  if (!token) return null;

  let response = await queryStreams(token);
  if (response.status === 401) {
    token = await getTwitchAppToken(true);
    if (!token) return null;
    response = await queryStreams(token);
  }

  if (!response.ok) {
    throw new Error(`Twitch Helix HTTP ${response.status}`);
  }

  const payload = await response.json();
  const streams = Array.isArray(payload?.data) ? payload.data : [];
  if (!streams.length) return null;

  // Prefer the first matching channel in configured priority order
  let selected = streams[0];
  for (const channelLogin of TWITCH_CHANNELS) {
    const found = streams.find((s) => String(s.user_login || '').toLowerCase() === channelLogin);
    if (found) {
      selected = found;
      break;
    }
  }

  const login = String(selected.user_login || selected.user_name || '').toLowerCase();
  return {
    isLive: true,
    login,
    userName: selected.user_name || login,
    title: selected.title || '',
    viewerCount: Number(selected.viewer_count) || 0,
    gameName: selected.game_name || '',
    thumbnailUrl: selected.thumbnail_url || '',
    url: `https://www.twitch.tv/${login}`,
  };
}

function parseYouTubeRssEntries(xmlText) {
  const entries = [];
  const entryRegex = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
  let match;

  while ((match = entryRegex.exec(xmlText)) !== null) {
    const block = match[1];
    const videoIdMatch = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i);
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i)
      || block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i);

    const videoId = videoIdMatch ? decodeXmlEntities(videoIdMatch[1].trim()) : '';
    if (!videoId) continue;

    const title = titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : 'Видео Xenoras';
    const url = linkMatch
      ? decodeXmlEntities(linkMatch[1].trim())
      : `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

    entries.push({ videoId, title, url });
  }

  return entries;
}

async function fetchYouTubeVideo() {
  if (!isConfiguredValue(YT_CHANNEL_ID)) {
    return null;
  }

  const rssUrl = `${YT_RSS_BASE_URL}?channel_id=${encodeURIComponent(YT_CHANNEL_ID)}`;
  const response = await fetchWithTimeout(rssUrl);
  if (!response.ok) {
    throw new Error(`YouTube RSS HTTP ${response.status}`);
  }

  const xmlText = await response.text();
  const entries = parseYouTubeRssEntries(xmlText);
  if (!entries.length) {
    return null;
  }

  // Pick penultimate entry (entries[1]) or fallback to entries[0] when only one video exists
  return entries.length > 1 ? entries[1] : entries[0];
}

async function getMediaPayload() {
  const now = Date.now();
  if (mediaCache.data && now < mediaCache.expiresAt) {
    return mediaCache.data;
  }

  if (mediaInFlight) {
    return mediaInFlight;
  }

  mediaInFlight = (async () => {
    const [twitchResult, youtubeResult] = await Promise.allSettled([
      fetchLiveTwitchStream(),
      fetchYouTubeVideo(),
    ]);

    if (twitchResult.status === 'rejected') {
      console.error('Ошибка проверки Twitch:', twitchResult.reason?.message || twitchResult.reason);
    }
    if (youtubeResult.status === 'rejected') {
      console.error('Ошибка загрузки YouTube RSS:', youtubeResult.reason?.message || youtubeResult.reason);
    }

    const payload = {
      liveStream: twitchResult.status === 'fulfilled' ? twitchResult.value : null,
      video: youtubeResult.status === 'fulfilled' ? youtubeResult.value : null,
    };

    mediaCache = {
      data: payload,
      expiresAt: Date.now() + MEDIA_CACHE_TTL_MS,
    };

    return payload;
  })();

  try {
    return await mediaInFlight;
  } finally {
    mediaInFlight = null;
  }
}

// --- Minecraft RCON Chat Cache ---
let chatCache = {
  data: null,
  expiresAt: 0,
};
let chatInFlight = null;

function parseRconResponseToMessages(rawResponse, command) {
  const cleaned = stripMinecraftFormatting(rawResponse);
  const time = formatTimeHHMM();

  if (command.toLowerCase() === 'list') {
    // Handles vanilla/Paper format:
    // "There are 2 of a max of 50 players online: Player1, Player2"
    // or "There are 0 of a max of 50 players online:"
    const listMatch = cleaned.match(/There are\s+(\d+)\s+of\s+a\s+max\s+of\s+(\d+)\s+players\s+online:?\s*(.*)/i);
    if (listMatch) {
      const online = Number(listMatch[1]) || 0;
      const max = Number(listMatch[2]) || 0;
      const rawPlayers = (listMatch[3] || '').trim();
      const players = rawPlayers
        ? rawPlayers.split(',').map((p) => p.trim()).filter(Boolean)
        : [];

      const messages = [
        { time, sender: 'Сервер', text: `Онлайн: ${online} / ${max}`, muted: false },
      ];

      if (players.length > 0) {
        messages.push({
          time,
          sender: 'Игроки',
          text: players.join(', '),
          muted: false,
        });
      } else {
        messages.push({
          time,
          sender: 'Сервер',
          text: 'Сейчас на сервере никого нет.',
          muted: true,
        });
      }

      return { online, max, players, messages };
    }
  }

  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const messages = lines.length
    ? lines.map((line) => ({ time, sender: 'Сервер', text: line, muted: false }))
    : [{ time, sender: 'Сервер', text: 'Нет новых сообщений.', muted: true }];

  return { online: null, max: null, players: [], messages };
}

async function fetchRconChat() {
  if (!isConfiguredValue(RCON_HOST) || !isConfiguredValue(RCON_PASSWORD)) {
    return {
      ok: false,
      messages: [],
      error: 'RCON не настроен (проверьте RCON_HOST и RCON_PASSWORD в .env).',
    };
  }

  let rcon = null;
  let timer = null;

  try {
    const runPromise = (async () => {
      rcon = await Rcon.connect({
        host: RCON_HOST,
        port: RCON_PORT,
        password: RCON_PASSWORD,
        timeout: RCON_TIMEOUT_MS,
      });
      const rawResponse = await rcon.send(RCON_CHAT_COMMAND);
      const parsed = parseRconResponseToMessages(rawResponse, RCON_CHAT_COMMAND);
      return {
        ok: true,
        source: 'rcon',
        command: RCON_CHAT_COMMAND,
        updatedAt: new Date().toISOString(),
        ...parsed,
      };
    })();

    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Таймаут RCON (${RCON_TIMEOUT_MS} мс)`));
      }, RCON_TIMEOUT_MS);
    });

    return await Promise.race([runPromise, timeoutPromise]);
  } catch (err) {
    console.error('Ошибка RCON:', err.message);
    return {
      ok: false,
      messages: [],
      error: 'RCON сервера временно недоступен.',
    };
  } finally {
    if (timer) clearTimeout(timer);
    if (rcon) {
      await rcon.end().catch(() => {});
    }
  }
}

async function getChatPayload() {
  const now = Date.now();
  if (chatCache.data && now < chatCache.expiresAt) {
    return chatCache.data;
  }

  if (chatInFlight) {
    return chatInFlight;
  }

  chatInFlight = (async () => {
    const payload = await fetchRconChat();
    chatCache = {
      data: payload,
      expiresAt: Date.now() + CHAT_CACHE_TTL_MS,
    };
    return payload;
  })();

  try {
    return await chatInFlight;
  } finally {
    chatInFlight = null;
  }
}

// --- API Routes (all registered before app.listen) ---
app.get('/api/health', (req, res) => {
  res.json({ ok: true, uptime: process.uptime() });
});

app.get('/api/media', async (req, res) => {
  try {
    const payload = await getMediaPayload();
    res.json(payload);
  } catch (err) {
    console.error('Ошибка /api/media:', err.message);
    res.json({ liveStream: null, video: null });
  }
});

app.get('/api/chat', async (req, res) => {
  try {
    const payload = await getChatPayload();
    res.json(payload);
  } catch (err) {
    console.error('Ошибка /api/chat:', err.message);
    res.json({ ok: false, messages: [], error: 'Ошибка получения чата сервера.' });
  }
});

app.post('/api/apply', async (req, res) => {
  const body = req.body || {};
  const nickname = String(body.nickname || body.nick || '').trim();
  const name = String(body.name || '').trim();
  const age = String(body.age || '').trim();
  const contact = String(body.contact || body.discord || '').trim();
  const source = String(body.source || '').trim();
  const about = String(body.about || '').trim();

  if (!nickname || !contact) {
    return res.status(400).json({ ok: false, error: 'Укажите ник в Minecraft и контакт для связи.' });
  }

  if (!bot || !isConfiguredValue(ADMIN_CHAT_ID)) {
    return res.status(503).json({
      ok: false,
      error: 'Telegram-бот заявок не настроен на сервере.',
    });
  }

  const lines = [
    '📩 <b>Новая заявка на Xenoras</b>',
    '',
    `<b>Ник:</b> <code>${escapeHtml(nickname)}</code>`,
  ];
  if (name) lines.push(`<b>Имя:</b> ${escapeHtml(name)}`);
  lines.push(`<b>Возраст:</b> ${escapeHtml(age || 'не указан')}`);
  lines.push(`<b>Контакт:</b> <code>${escapeHtml(contact)}</code>`);
  if (source) lines.push(`<b>Откуда узнал:</b> ${escapeHtml(source)}`);
  lines.push(`<b>О себе:</b> ${escapeHtml(about || '—')}`);

  const keyboard = new InlineKeyboard()
    .text('✅ Принять', `approve:${nickname}`)
    .text('❌ Отклонить', `reject:${nickname}`);

  try {
    await bot.api.sendMessage(ADMIN_CHAT_ID, lines.join('\n'), {
      parse_mode: 'HTML',
      reply_markup: keyboard,
    });

    res.json({ ok: true, message: 'Заявка отправлена!' });
  } catch (err) {
    console.error('Ошибка отправки заявки в Telegram:', err.message);
    res.status(500).json({ ok: false, error: 'Не удалось отправить заявку.' });
  }
});

app.post('/api/support', async (req, res) => {
  const body = req.body || {};
  const nick = String(body.nick || body.nickname || '').trim();
  const topic = String(body.topic || 'Другое').trim();
  const message = String(body.message || '').trim();

  if (!nick || !message) {
    return res.status(400).json({ ok: false, error: 'Укажите ник и сообщение.' });
  }

  if (!bot || !isConfiguredValue(ADMIN_CHAT_ID)) {
    return res.status(503).json({
      ok: false,
      error: 'Telegram-бот поддержки не настроен на сервере.',
    });
  }

  const text = [
    '🛠 <b>Обращение с сайта Xenoras</b>',
    '',
    `<b>Ник:</b> <code>${escapeHtml(nick)}</code>`,
    `<b>Тема:</b> ${escapeHtml(topic)}`,
    `<b>Сообщение:</b> ${escapeHtml(message)}`,
  ].join('\n');

  try {
    await bot.api.sendMessage(ADMIN_CHAT_ID, text, {
      parse_mode: 'HTML',
    });

    res.json({ ok: true, message: 'Обращение отправлено!' });
  } catch (err) {
    console.error('Ошибка отправки обращения в Telegram:', err.message);
    res.status(500).json({ ok: false, error: 'Не удалось отправить обращение.' });
  }
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Бэкенд Xenoras запущен: http://0.0.0.0:${PORT}`);
});

if (bot) {
  bot.start().catch((err) => {
    console.error('Не удалось запустить polling Telegram-бота:', err.message);
  });
} else {
  console.warn('BOT_TOKEN не задан или содержит заглушку — Telegram-бот не запущен.');
}

function shutdown(signal) {
  console.log(`Получен сигнал ${signal}, остановка сервера...`);
  if (bot) {
    bot.stop().catch(() => {});
  }
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
