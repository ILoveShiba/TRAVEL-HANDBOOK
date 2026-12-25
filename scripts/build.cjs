const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

let ts;
try {
  ts = require('typescript');
} catch {
  console.error('[build] 找不到 typescript 模組，請先在專案根目錄執行：npm install');
  process.exit(1);
}

const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');

// 若本機存在 .env 且有 scripts/gen-env-config.cjs，自動同步產出不進 Git 的 env-config.js
const genEnvScript = path.join(ROOT, 'scripts', 'gen-env-config.cjs');
if (fs.existsSync(genEnvScript) && fs.existsSync(path.join(ROOT, '.env'))) {
  try {
    execFileSync(process.execPath, [genEnvScript], { stdio: 'inherit' });
  } catch (e) {
    console.warn('[build] Warning: failed to run gen-env-config.cjs:', e.message);
  }
}

function getAllFiles(dir, fileList = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      getAllFiles(fullPath, fileList);
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

const files = getAllFiles(SRC_DIR);
console.log(`[build] Found ${files.length} TypeScript files in src/`);

const modulesMap = {};
let hasDiagnosticsError = false;

for (const file of files) {
  const relPath =
    './' + path.relative(SRC_DIR, file).replace(/\\/g, '/').replace(/\.(tsx|ts)$/, '');
  if (relPath === './main') continue;

  const sourceText = fs.readFileSync(file, 'utf8');
  const result = ts.transpileModule(sourceText, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
    fileName: file,
    reportDiagnostics: true,
  });

  if (result.diagnostics && result.diagnostics.length > 0) {
    console.error(`[build] Diagnostics in ${relPath}:`, result.diagnostics);
    hasDiagnosticsError = true;
  }

  modulesMap[relPath] = result.outputText;
}

if (hasDiagnosticsError) {
  process.exit(1);
}

console.log('[build] All TypeScript modules transpiled cleanly with zero errors!');

const customCss = fs
  .readFileSync(path.join(SRC_DIR, 'styles', 'index.css'), 'utf8')
  .replace(/@tailwind\s+\w+;/g, '')
  .replace(/@layer\s+base\s*\{([\s\S]*?)\}/g, '$1');

const standaloneHtml = `<!DOCTYPE html>
<html lang="zh-TW">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
    <title>旅行手冊製作系統 | Travel Guide Studio</title>
    <link rel="manifest" href="./manifest.json" />
    <link rel="icon" type="image/png" sizes="64x64" href="./icons/favicon.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="./icons/apple-touch-icon.png" />
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;600;700&family=Noto+Serif+TC:wght@600;700&display=swap" rel="stylesheet">
    <script src="https://cdn.tailwindcss.com"></script>
    <script>
      tailwind.config = {
        theme: {
          extend: {
            fontFamily: {
              sans: ['"Noto Sans TC"', 'system-ui', '-apple-system', 'sans-serif'],
              serif: ['"Noto Serif TC"', 'Georgia', 'serif'],
            },
          },
        },
      };
    </script>
    <style>
${customCss}
    </style>
    <script crossorigin src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>
    <script crossorigin src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>
  </head>
  <body class="bg-stone-100 text-stone-800 antialiased">
    <div id="root"></div>
    <script src="./env-config.js"></script>
    <script>
      (function() {
        const React = Object.assign({ __esModule: true, default: window.React }, window.React);
        const ReactDOM = Object.assign({ __esModule: true, default: window.ReactDOM }, window.ReactDOM);

        function clsx(...args) {
          const classes = [];
          for (const arg of args) {
            if (!arg) continue;
            if (typeof arg === 'string' || typeof arg === 'number') {
              classes.push(arg);
            } else if (Array.isArray(arg)) {
              const inner = clsx(...arg);
              if (inner) classes.push(inner);
            } else if (typeof arg === 'object') {
              for (const k of Object.keys(arg)) {
                if (arg[k]) classes.push(k);
              }
            }
          }
          return classes.join(' ');
        }

        function createStoreImpl(createState) {
          let state;
          const listeners = new Set();
          const setState = (partial, replace) => {
            const nextState = typeof partial === 'function' ? partial(state) : partial;
            if (!Object.is(nextState, state)) {
              const previousState = state;
              state = replace ? nextState : Object.assign({}, state, nextState);
              listeners.forEach((listener) => listener(state, previousState));
            }
          };
          const getState = () => state;
          const subscribe = (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
          };
          const api = { setState, getState, subscribe };
          state = createState(setState, getState, api);

          const useBoundStore = (selector = (s) => s) => {
            const [, forceRender] = window.React.useReducer((c) => c + 1, 0);
            const stateRef = window.React.useRef(state);
            const selectorRef = window.React.useRef(selector);
            selectorRef.current = selector;
            stateRef.current = state;

            window.React.useEffect(() => {
              return subscribe((nextState) => {
                const prevSlice = selectorRef.current(stateRef.current);
                const nextSlice = selectorRef.current(nextState);
                stateRef.current = nextState;
                if (!Object.is(prevSlice, nextSlice)) {
                  forceRender();
                }
              });
            }, []);

            return selector(state);
          };

          Object.assign(useBoundStore, api);
          return useBoundStore;
        }

        const zustandModule = {
          __esModule: true,
          create: (fn) => (fn ? createStoreImpl(fn) : (f) => createStoreImpl(f)),
        };

        const zustandMiddlewareModule = {
          __esModule: true,
          persist: (config, options) => (set, get, api) => {
            const storageKey = (options && options.name) || 'zustand_store';
            const wrappedSet = (partial, replace) => {
              set(partial, replace);
              try {
                localStorage.setItem(storageKey, JSON.stringify(get()));
              } catch (e) {}
            };
            const initial = config(wrappedSet, get, api);
            try {
              const saved = localStorage.getItem(storageKey);
              if (saved) {
                const parsed = JSON.parse(saved);
                if (parsed && typeof parsed === 'object') {
                  Object.assign(initial, parsed);
                }
              }
            } catch (e) {}
            return initial;
          },
        };

        function createIcon(paths) {
          return function IconComponent(props) {
            const { className = 'w-4 h-4', ...rest } = props || {};
            return window.React.createElement(
              'svg',
              Object.assign(
                {
                  xmlns: 'http://www.w3.org/2000/svg',
                  viewBox: '0 0 24 24',
                  fill: 'none',
                  stroke: 'currentColor',
                  strokeWidth: 2,
                  strokeLinecap: 'round',
                  strokeLinejoin: 'round',
                  className,
                },
                rest
              ),
              ...paths.map((p, i) => window.React.createElement(p.tag, Object.assign({ key: i }, p.attrs)))
            );
          };
        }

        const ICON_PATHS = {
          Compass: [{ tag: 'circle', attrs: { cx: 12, cy: 12, r: 10 } }, { tag: 'polygon', attrs: { points: '16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76' } }],
          Eye: [{ tag: 'path', attrs: { d: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z' } }, { tag: 'circle', attrs: { cx: 12, cy: 12, r: 3 } }],
          Sliders: [{ tag: 'line', attrs: { x1: 4, x2: 4, y1: 21, y2: 14 } }, { tag: 'line', attrs: { x1: 4, x2: 4, y1: 10, y2: 3 } }, { tag: 'line', attrs: { x1: 12, x2: 12, y1: 21, y2: 12 } }, { tag: 'line', attrs: { x1: 12, x2: 12, y1: 8, y2: 3 } }, { tag: 'line', attrs: { x1: 20, x2: 20, y1: 21, y2: 16 } }, { tag: 'line', attrs: { x1: 20, x2: 20, y1: 12, y2: 3 } }, { tag: 'line', attrs: { x1: 2, x2: 6, y1: 14, y2: 14 } }, { tag: 'line', attrs: { x1: 10, x2: 14, y1: 8, y2: 8 } }, { tag: 'line', attrs: { x1: 18, x2: 22, y1: 16, y2: 16 } }],
          Download: [{ tag: 'path', attrs: { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' } }, { tag: 'polyline', attrs: { points: '7 10 12 15 17 10' } }, { tag: 'line', attrs: { x1: 12, x2: 12, y1: 15, y2: 3 } }],
          Printer: [{ tag: 'polyline', attrs: { points: '6 9 6 2 18 2 18 9' } }, { tag: 'path', attrs: { d: 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2' } }, { tag: 'rect', attrs: { width: 12, height: 8, x: 6, y: 14 } }],
          RotateCcw: [{ tag: 'path', attrs: { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' } }, { tag: 'path', attrs: { d: 'M3 3v5h5' } }],
          Sparkles: [{ tag: 'path', attrs: { d: 'm12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z' } }],
          FileJson: [{ tag: 'path', attrs: { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' } }, { tag: 'path', attrs: { d: 'M14 2v4a2 2 0 0 0 2 2h4' } }],
          Upload: [{ tag: 'path', attrs: { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' } }, { tag: 'polyline', attrs: { points: '17 8 12 3 7 8' } }, { tag: 'line', attrs: { x1: 12, x2: 12, y1: 3, y2: 15 } }],
          CheckCircle2: [{ tag: 'circle', attrs: { cx: 12, cy: 12, r: 10 } }, { tag: 'path', attrs: { d: 'm9 12 2 2 4-4' } }],
          Cloud: [{ tag: 'path', attrs: { d: 'M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z' } }],
          RefreshCw: [{ tag: 'path', attrs: { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' } }, { tag: 'path', attrs: { d: 'M21 3v5h-5' } }, { tag: 'path', attrs: { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' } }, { tag: 'path', attrs: { d: 'M8 16H3v5' } }],
          UploadCloud: [{ tag: 'path', attrs: { d: 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242' } }, { tag: 'path', attrs: { d: 'M12 12v9' } }, { tag: 'path', attrs: { d: 'm16 16-4-4-4 4' } }],
          ShieldCheck: [{ tag: 'path', attrs: { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' } }, { tag: 'path', attrs: { d: 'm9 12 2 2 4-4' } }],
          BookOpen: [{ tag: 'path', attrs: { d: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z' } }, { tag: 'path', attrs: { d: 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z' } }],
          PlaneTakeoff: [{ tag: 'path', attrs: { d: 'M2 22h20' } }, { tag: 'path', attrs: { d: 'M6.36 17.4 4 17l-2-4 1.1-.55a2 2 0 0 1 1.8 0l.17.1a2 2 0 0 0 1.8 0L8 12 5 6l.9-.45a2 2 0 0 1 2.09.2l4.02 3a2 2 0 0 0 2.1.2l4.19-2.06a2.41 2.41 0 0 1 1.73-.17L21 7a1.4 1.4 0 0 1 .87 1.99l-.38.76c-.23.46-.6.84-1.07 1.08L7.58 17.2a2 2 0 0 1-1.22.18Z' } }],
          PlaneLanding: [{ tag: 'path', attrs: { d: 'M2 22h20' } }, { tag: 'path', attrs: { d: 'M3.77 10.77 2 9l2-4.5 1.1.55c.55.28.9.84.9 1.45s.35 1.17.9 1.45L8 8.5l3-6 1.05.53a2 2 0 0 1 1.09 1.52l.72 5.4a2 2 0 0 0 1.09 1.52l4.4 2.2c.42.22.78.55 1.01.96l.6 1.03c.49.88-.06 1.98-1.06 2.1l-1.18.15c-.47.06-.95-.02-1.37-.24L4.29 11.15a2 2 0 0 1-.52-.38Z' } }],
          CalendarCheck: [{ tag: 'rect', attrs: { width: 18, height: 18, x: 3, y: 4, rx: 2, ry: 2 } }, { tag: 'line', attrs: { x1: 16, x2: 16, y1: 2, y2: 6 } }, { tag: 'line', attrs: { x1: 8, x2: 8, y1: 2, y2: 6 } }, { tag: 'line', attrs: { x1: 3, x2: 21, y1: 10, y2: 10 } }, { tag: 'path', attrs: { d: 'm9 16 2 2 4-4' } }],
          Building2: [{ tag: 'path', attrs: { d: 'M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z' } }, { tag: 'path', attrs: { d: 'M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2' } }, { tag: 'path', attrs: { d: 'M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2' } }, { tag: 'path', attrs: { d: 'M10 6h4' } }, { tag: 'path', attrs: { d: 'M10 10h4' } }, { tag: 'path', attrs: { d: 'M10 14h4' } }, { tag: 'path', attrs: { d: 'M10 18h4' } }],
          Plus: [{ tag: 'path', attrs: { d: 'M5 12h14' } }, { tag: 'path', attrs: { d: 'M12 5v14' } }],
          X: [{ tag: 'path', attrs: { d: 'M18 6 6 18' } }, { tag: 'path', attrs: { d: 'm6 6 12 12' } }],
          MapPin: [{ tag: 'path', attrs: { d: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z' } }, { tag: 'circle', attrs: { cx: 12, cy: 10, r: 3 } }],
          Navigation: [{ tag: 'polygon', attrs: { points: '3 11 22 2 13 21 11 13 3 11' } }],
          ExternalLink: [{ tag: 'path', attrs: { d: 'M15 3h6v6' } }, { tag: 'path', attrs: { d: 'M10 14 21 3' } }, { tag: 'path', attrs: { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' } }],
          ArrowUp: [{ tag: 'path', attrs: { d: 'm5 12 7-7 7 7' } }, { tag: 'path', attrs: { d: 'M12 19V5' } }],
          ArrowDown: [{ tag: 'path', attrs: { d: 'M12 5v14' } }, { tag: 'path', attrs: { d: 'm19 12-7 7-7-7' } }],
          Trash2: [{ tag: 'path', attrs: { d: 'M3 6h18' } }, { tag: 'path', attrs: { d: 'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6' } }, { tag: 'path', attrs: { d: 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2' } }],
          Calendar: [{ tag: 'rect', attrs: { width: 18, height: 18, x: 3, y: 4, rx: 2, ry: 2 } }, { tag: 'line', attrs: { x1: 16, x2: 16, y1: 2, y2: 6 } }, { tag: 'line', attrs: { x1: 8, x2: 8, y1: 2, y2: 6 } }, { tag: 'line', attrs: { x1: 3, x2: 21, y1: 10, y2: 10 } }],
          ShoppingBag: [{ tag: 'path', attrs: { d: 'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z' } }, { tag: 'path', attrs: { d: 'M3 6h18' } }, { tag: 'path', attrs: { d: 'M16 10a4 4 0 0 1-8 0' } }],
          Ticket: [{ tag: 'path', attrs: { d: 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z' } }],
          FileText: [{ tag: 'path', attrs: { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' } }, { tag: 'path', attrs: { d: 'M14 2v4a2 2 0 0 0 2 2h4' } }, { tag: 'path', attrs: { d: 'M10 9H8' } }, { tag: 'path', attrs: { d: 'M16 13H8' } }, { tag: 'path', attrs: { d: 'M16 17H8' } }],
          Plane: [{ tag: 'path', attrs: { d: 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z' } }],
          Clock: [{ tag: 'circle', attrs: { cx: 12, cy: 12, r: 10 } }, { tag: 'polyline', attrs: { points: '12 6 12 12 16 14' } }],
          ArrowRight: [{ tag: 'path', attrs: { d: 'M5 12h14' } }, { tag: 'path', attrs: { d: 'm12 5 7 7-7 7' } }],
          Train: [{ tag: 'rect', attrs: { width: 16, height: 16, x: 4, y: 3, rx: 2 } }, { tag: 'path', attrs: { d: 'M4 11h16' } }, { tag: 'path', attrs: { d: 'M12 3v8' } }, { tag: 'path', attrs: { d: 'm8 19-2 3' } }, { tag: 'path', attrs: { d: 'm18 22-2-3' } }, { tag: 'path', attrs: { d: 'M8 15h.01' } }, { tag: 'path', attrs: { d: 'M16 15h.01' } }],
          CalendarDays: [{ tag: 'rect', attrs: { width: 18, height: 18, x: 3, y: 4, rx: 2, ry: 2 } }, { tag: 'line', attrs: { x1: 16, x2: 16, y1: 2, y2: 6 } }, { tag: 'line', attrs: { x1: 8, x2: 8, y1: 2, y2: 6 } }, { tag: 'line', attrs: { x1: 3, x2: 21, y1: 10, y2: 10 } }, { tag: 'path', attrs: { d: 'M8 14h.01' } }, { tag: 'path', attrs: { d: 'M12 14h.01' } }, { tag: 'path', attrs: { d: 'M16 14h.01' } }],
          StickyNote: [{ tag: 'path', attrs: { d: 'M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z' } }, { tag: 'path', attrs: { d: 'M15 3v4a2 2 0 0 0 2 2h4' } }],
          Edit3: [{ tag: 'path', attrs: { d: 'M12 20h9' } }, { tag: 'path', attrs: { d: 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z' } }],
          FolderOpen: [{ tag: 'path', attrs: { d: 'm6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2' } }],
          FolderClosed: [{ tag: 'path', attrs: { d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' } }, { tag: 'path', attrs: { d: 'M2 10h20' } }],
          ChevronDown: [{ tag: 'path', attrs: { d: 'm6 9 6 6 6-6' } }],
          Lock: [{ tag: 'rect', attrs: { width: 18, height: 11, x: 3, y: 11, rx: 2, ry: 2 } }, { tag: 'path', attrs: { d: 'M7 11V7a5 5 0 0 1 10 0v4' } }],
          User: [{ tag: 'path', attrs: { d: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2' } }, { tag: 'circle', attrs: { cx: 12, cy: 7, r: 4 } }],
          LogIn: [{ tag: 'path', attrs: { d: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4' } }, { tag: 'polyline', attrs: { points: '10 17 15 12 10 7' } }, { tag: 'line', attrs: { x1: 15, x2: 3, y1: 12, y2: 12 } }],
          UserPlus: [{ tag: 'path', attrs: { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' } }, { tag: 'circle', attrs: { cx: 9, cy: 7, r: 4 } }, { tag: 'line', attrs: { x1: 19, x2: 19, y1: 8, y2: 14 } }, { tag: 'line', attrs: { x1: 22, x2: 16, y1: 11, y2: 11 } }],
          Settings: [{ tag: 'circle', attrs: { cx: 12, cy: 12, r: 3 } }, { tag: 'path', attrs: { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z' } }],
          HardDrive: [{ tag: 'line', attrs: { x1: 22, x2: 2, y1: 12, y2: 12 } }, { tag: 'path', attrs: { d: 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z' } }, { tag: 'line', attrs: { x1: 6, x2: 6.01, y1: 16, y2: 16 } }, { tag: 'line', attrs: { x1: 10, x2: 10.01, y1: 16, y2: 16 } }],
          DownloadCloud: [{ tag: 'path', attrs: { d: 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242' } }, { tag: 'path', attrs: { d: 'M12 12v9' } }, { tag: 'path', attrs: { d: 'm8 17 4 4 4-4' } }],
          LogOut: [{ tag: 'path', attrs: { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' } }, { tag: 'polyline', attrs: { points: '16 17 21 12 16 7' } }, { tag: 'line', attrs: { x1: 21, x2: 9, y1: 12, y2: 12 } }],
          PieChart: [{ tag: 'path', attrs: { d: 'M21.21 15.89A10 10 0 1 1 8 2.83' } }, { tag: 'path', attrs: { d: 'M22 12A10 10 0 0 0 12 2v10z' } }],
        };

        const fallbackIcon = createIcon([{ tag: 'circle', attrs: { cx: 12, cy: 12, r: 9 } }]);
        const lucideRaw = { __esModule: true };
        for (const [name, paths] of Object.entries(ICON_PATHS)) {
          lucideRaw[name] = createIcon(paths);
        }
        const lucideModule = new Proxy(lucideRaw, {
          get(target, prop) {
            return prop in target ? target[prop] : fallbackIcon;
          },
        });

        const RAW_MODULES = ${JSON.stringify(modulesMap).replace(/<\/script/gi, '<\\/script')};
        const CACHE = {};

        function resolveModulePath(fromPath, request) {
          if (!request.startsWith('.')) return request;
          const cleanFrom = fromPath.replace(/^\\.\\//, '');
          const fromParts = cleanFrom.split('/').slice(0, -1);
          const reqParts = request.split('/');
          const out = [...fromParts];
          for (const part of reqParts) {
            if (part === '.' || part === '') continue;
            if (part === '..') out.pop();
            else out.push(part);
          }
          return './' + out.join('/');
        }

        function requireModule(fromPath, request) {
          if (request === 'react') return React;
          if (request === 'react-dom' || request === 'react-dom/client') return ReactDOM;
          if (request === 'lucide-react') return lucideModule;
          if (request === 'clsx') return { __esModule: true, default: clsx, clsx };
          if (request === 'zustand') return zustandModule;
          if (request === 'zustand/middleware') return zustandMiddlewareModule;

          const resolved = resolveModulePath(fromPath, request);
          if (CACHE[resolved]) return CACHE[resolved].exports;

          const code = RAW_MODULES[resolved];
          if (!code) {
            throw new Error('Module not found: ' + resolved + ' (requested from ' + fromPath + ')');
          }

          const mod = { exports: {} };
          CACHE[resolved] = mod;
          const fn = new Function('exports', 'require', 'module', 'React', code);
          fn(mod.exports, (req) => requireModule(resolved, req), mod, window.React);
          return mod.exports;
        }

        const AppModule = requireModule('./main', './App');
        const App = AppModule.default || AppModule.App;
        const root = window.ReactDOM.createRoot(document.getElementById('root'));
        root.render(window.React.createElement(App));
      })();
    </script>
  </body>
</html>`;

fs.writeFileSync(path.join(ROOT, 'TravelGuideStudio.html'), standaloneHtml, 'utf8');
fs.writeFileSync(path.join(ROOT, 'index.html'), standaloneHtml, 'utf8');
console.log('[build] Generated index.html and TravelGuideStudio.html successfully!');
