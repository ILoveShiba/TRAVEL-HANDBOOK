const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');
const OUT_PATH = path.join(ROOT, 'env-config.js');

const ENV_KEYS = [
  'VITE_FIREBASE_DB_URL',
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_ADMIN_EMAIL',
];

function parseDotEnv(content) {
  const result = {};
  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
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

const fileEnv = fs.existsSync(ENV_PATH)
  ? parseDotEnv(fs.readFileSync(ENV_PATH, 'utf8'))
  : {};

const resolved = {};
for (const key of ENV_KEYS) {
  resolved[key] = (process.env[key] || fileEnv[key] || '').trim();
}

const jsContent = `// 本檔案由 scripts/gen-env-config.cjs 依據 .env 自動產生（已列入 .gitignore，絕不上傳 GitHub）
window.__APP_ENV__ = ${JSON.stringify(resolved, null, 2)};
`;

fs.writeFileSync(OUT_PATH, jsContent, 'utf8');

const missing = ENV_KEYS.filter((k) => !resolved[k]);
if (missing.length > 0) {
  console.warn(`[gen-env-config] 已產生 env-config.js，但以下變數為空：${missing.join(', ')}`);
} else {
  console.log('[gen-env-config] 已成功從 .env 產生 env-config.js（共 6 項設定）');
}
