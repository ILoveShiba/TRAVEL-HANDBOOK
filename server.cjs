const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const BOT_CSV_URL = 'https://rate.bot.com.tw/xrt/flcsv/0/day';
let botRatesCache = { fetchedAt: 0, payload: null };
const BOT_CACHE_TTL_MS = 10 * 60 * 1000;

function parseBotCsvToRates(csvText) {
  const rates = {
    TWD: { cashBuy: 1, spotBuy: 1, cashSell: 1, spotSell: 1 },
  };
  const lines = String(csvText || '').split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.split(',').map((c) => c.trim());
    const code = (cols[0] || '').toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) continue;
    const num = (v) => {
      const n = parseFloat(v);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    rates[code] = {
      cashBuy: num(cols[2]),
      spotBuy: num(cols[3]),
      cashSell: num(cols[12]),
      spotSell: num(cols[13]),
    };
  }
  return rates;
}

function fetchBotRatesLive(forceRefresh) {
  return new Promise((resolve, reject) => {
    const now = Date.now();
    if (!forceRefresh && botRatesCache.payload && now - botRatesCache.fetchedAt < BOT_CACHE_TTL_MS) {
      return resolve(botRatesCache.payload);
    }
    const req = https.get(
      BOT_CSV_URL,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (TravelGuideStudio BOT Rate Fetcher)',
          Accept: 'text/csv,text/plain,*/*',
        },
        timeout: 10000,
      },
      (resp) => {
        if (resp.statusCode !== 200) {
          resp.resume();
          return reject(new Error(`BOT HTTP ${resp.statusCode}`));
        }
        const chunks = [];
        resp.on('data', (chunk) => chunks.push(chunk));
        resp.on('end', () => {
          try {
            const text = Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '');
            const rates = parseBotCsvToRates(text);
            if (Object.keys(rates).length <= 1) {
              return reject(new Error('BOT CSV empty'));
            }
            const iso = new Date().toISOString();
            const payload = {
              source: 'bot-live',
              fetchedAt: iso,
              rates,
            };
            botRatesCache = { fetchedAt: Date.now(), payload };
            resolve(payload);
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('BOT request timeout'));
    });
  });
}

const CANDIDATE_PORTS = [5173, 8080, 8081, 3000];
const ROOT = __dirname;
const ENV_PATH = path.join(ROOT, '.env');
const GEN_ENV_SCRIPT = path.join(ROOT, 'scripts', 'gen-env-config.cjs');
const SHOULD_OPEN_BROWSER = process.argv.includes('--open');

const ENV_KEYS = [
  'VITE_FIREBASE_DB_URL',
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_ADMIN_EMAIL',
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

function parseDotEnv(content) {
  const result = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

function buildLiveEnvConfigJs() {
  const fileEnv = fs.existsSync(ENV_PATH)
    ? parseDotEnv(fs.readFileSync(ENV_PATH, 'utf8'))
    : {};
  const resolved = {};
  for (const key of ENV_KEYS) {
    resolved[key] = (process.env[key] || fileEnv[key] || '').trim();
  }
  return `window.__APP_ENV__ = ${JSON.stringify(resolved, null, 2)};\n`;
}

// 啟動時先同步更新一次實體 env-config.js
if (fs.existsSync(GEN_ENV_SCRIPT)) {
  try {
    require(GEN_ENV_SCRIPT);
  } catch (err) {
    console.warn('[server] 無法自動產生 env-config.js:', err.message);
  }
}

const requestHandler = (req, res) => {
  const safeUrl = decodeURIComponent((req.url || '/').split('?')[0]);

  // 每次請求 /env-config.js 即時讀取 .env，修改 .env 後只需重整瀏覽器立即生效
  if (safeUrl === '/env-config.js') {
    const body = buildLiveEnvConfigJs();
    res.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(body);
    return;
  }

  // 台灣銀行當日牌告匯率即時代理（解決瀏覽器直連 BOT CSV 的 CORS 限制）
  if (safeUrl === '/api/bot-rates') {
    const force = (req.url || '').includes('force=1');
    fetchBotRatesLive(force)
      .then((payload) => {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify(payload));
      })
      .catch((err) => {
        res.writeHead(502, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify({ error: err.message || 'BOT fetch failed' }));
      });
    return;
  }

  let filePath = path.join(ROOT, safeUrl === '/' ? 'index.html' : safeUrl);

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      filePath = path.join(ROOT, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    fs.readFile(filePath, (readErr, content) => {
      if (readErr) {
        res.writeHead(500);
        res.end('Internal Server Error');
        return;
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
      });
      res.end(content);
    });
  });
};

function openUrlInBrowser(url) {
  if (process.platform === 'win32') {
    exec(`start "" "${url}"`);
  } else if (process.platform === 'darwin') {
    exec(`open "${url}"`);
  } else {
    exec(`xdg-open "${url}"`);
  }
}

function startOnAvailablePort(index) {
  if (index >= CANDIDATE_PORTS.length) {
    console.error('❌ 所有預設連接埠皆已被佔用，請關閉其他伺服器後再試。');
    process.exit(1);
  }
  const port = CANDIDATE_PORTS[index];
  const server = http.createServer(requestHandler);

  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`⚠️ Port ${port} 已被佔用，改試下一個連接埠...`);
      startOnAvailablePort(index + 1);
    } else {
      console.error(`❌ 伺服器啟動失敗 (${err.code}):`, err.message);
      process.exit(1);
    }
  });

  server.listen(port, '127.0.0.1', () => {
    const url = `http://localhost:${port}`;
    console.log('===============================================');
    console.log(`🚀 旅行手冊本機伺服器已啟動：${url}`);
    console.log('💡 修改 .env 後只需重新整理瀏覽器即可立即套用！');
    console.log('⚠️ 使用期間請保持此視窗開啟（關閉視窗即停止伺服器）');
    console.log('===============================================');
    if (SHOULD_OPEN_BROWSER) {
      openUrlInBrowser(url);
    }
  });
}

startOnAvailablePort(0);
