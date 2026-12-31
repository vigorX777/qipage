#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const qipageDir = path.resolve(__dirname, '..');
const rootDir = path.resolve(qipageDir, '..');
const distDir = path.join(qipageDir, 'dist');
const skipDocs = process.argv.includes('--skip-docs');

const results = [];
function check(name, fn) {
  try {
    const detail = fn();
    results.push({ ok: true, name, detail: detail || 'OK' });
  } catch (err) {
    results.push({ ok: false, name, detail: err instanceof Error ? err.message : String(err) });
  }
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function readTextIfExists(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}
function walkFiles(dir, predicate = () => true) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile() && predicate(full)) out.push(full);
    }
  }
  return out;
}
function rel(file) {
  return path.relative(rootDir, file).split(path.sep).join('/');
}

// 1. Version consistency
check('version-consistency', () => {
  const files = {
    'qipage/package.json': path.join(qipageDir, 'package.json'),
    'qipage/package-lock.json': path.join(qipageDir, 'package-lock.json'),
    'qipage/public/manifest.json': path.join(qipageDir, 'public/manifest.json'),
    'qipage/dist/manifest.json': path.join(distDir, 'manifest.json')
  };
  const missing = Object.entries(files).filter(([, file]) => !fs.existsSync(file)).map(([label]) => label);
  assert(missing.length === 0, `missing file(s): ${missing.join(', ')}`);

  const pkg = readJson(files['qipage/package.json']);
  const lock = readJson(files['qipage/package-lock.json']);
  const pubManifest = readJson(files['qipage/public/manifest.json']);
  const distManifest = readJson(files['qipage/dist/manifest.json']);
  const versions = {
    'package.json': pkg.version,
    'package-lock.json root': lock.version,
    'package-lock.json packages[""]': lock.packages?.['']?.version,
    'public/manifest.json': pubManifest.version,
    'dist/manifest.json': distManifest.version
  };
  const unique = new Set(Object.values(versions));
  assert(!unique.has(undefined) && !unique.has(''), `missing version value: ${JSON.stringify(versions)}`);
  assert(unique.size === 1, `version mismatch: ${JSON.stringify(versions)}`);
  const version = pkg.version;

  if (!skipDocs) {
    const docs = {
      'README.md': path.join(rootDir, 'README.md'),
      'CHANGELOG.md': path.join(rootDir, 'CHANGELOG.md')
    };
    for (const [label, file] of Object.entries(docs)) {
      const text = readTextIfExists(file);
      assert(text !== null, `missing file: ${label}`);
      assert(text.includes(version), `${label} does not contain current version ${version}`);
    }
  }
  return `all versions = ${version}${skipDocs ? ' (docs skipped)' : '; README.md and CHANGELOG.md contain version'}`;
});

// 2. Manifest and permission compliance
check('manifest-permissions', () => {
  const manifestFile = path.join(distDir, 'manifest.json');
  assert(fs.existsSync(manifestFile), 'missing qipage/dist/manifest.json');
  const manifest = readJson(manifestFile);
  const permissions = Array.isArray(manifest.permissions) ? manifest.permissions : [];
  const required = ['search', 'storage', 'unlimitedStorage', 'favicon', 'geolocation'];
  const missing = required.filter((perm) => !permissions.includes(perm));
  assert(missing.length === 0, `missing permission(s): ${missing.join(', ')}`);
  assert(!permissions.includes('scripting'), 'manifest still contains forbidden "scripting" permission');
  return `permissions = [${permissions.join(', ')}]`;
});

check('locale-metadata', () => {
  const locales = ['zh_CN', 'en'];
  const details = [];
  for (const locale of locales) {
    const file = path.join(distDir, '_locales', locale, 'messages.json');
    assert(fs.existsSync(file), `missing dist/_locales/${locale}/messages.json`);
    const messages = readJson(file);
    const name = messages.extName?.message;
    const desc = messages.extDescription?.message;
    assert(typeof name === 'string' && name.length > 0, `${locale} extName missing`);
    assert(typeof desc === 'string' && desc.length > 0, `${locale} extDescription missing`);
    const nameLen = Array.from(name).length;
    const descLen = Array.from(desc).length;
    assert(nameLen <= 75, `${locale} extName length ${nameLen} > 75`);
    assert(descLen <= 132, `${locale} extDescription length ${descLen} > 132`);
    details.push(`${locale}: extName ${nameLen}/75, extDescription ${descLen}/132`);
  }
  return details.join('; ');
});

// 3. Forbidden remnants
check('no-page-activity-bundle', () => {
  const file = path.join(distDir, 'page-activity-main.js');
  assert(!fs.existsSync(file), 'dist/page-activity-main.js still exists');
  return 'dist/page-activity-main.js absent';
});

check('no-forbidden-endpoints-in-dist-js', () => {
  const needles = ['nominatim.openstreetmap.org', 'chrome.scripting'];
  const jsFiles = walkFiles(distDir, (file) => file.endsWith('.js'));
  assert(jsFiles.length > 0, 'no .js files found in dist/');
  const hits = [];
  for (const file of jsFiles) {
    const text = fs.readFileSync(file, 'utf8');
    for (const needle of needles) {
      if (text.includes(needle)) hits.push(`${rel(file)} contains "${needle}"`);
    }
  }
  assert(hits.length === 0, hits.join('; '));
  return `scanned ${jsFiles.length} dist JS file(s); no forbidden endpoints or scripting API`;
});

check('default-search-api-present', () => {
  const jsFiles = walkFiles(distDir, (file) => file.endsWith('.js'));
  assert(jsFiles.length > 0, 'no .js files found in dist/');
  const searchApiPattern = /chrome\s*(?:\?\.|\.)\s*search/;
  const queryCallPattern = /search\s*(?:\?\.|\.)\s*query/;
  const matched = jsFiles.filter((file) => {
    const text = fs.readFileSync(file, 'utf8');
    return searchApiPattern.test(text) && queryCallPattern.test(text);
  });
  assert(
    matched.length > 0,
    'dist JS does not contain chrome.search / search.query call (default search must use Chrome Search API)'
  );
  return `chrome.search / search.query present in ${matched.map(rel).join(', ')}`;
});

check('brand-rebrand-qi', () => {
  const zhFile = path.join(distDir, '_locales', 'zh_CN', 'messages.json');
  const enFile = path.join(distDir, '_locales', 'en', 'messages.json');
  assert(fs.existsSync(zhFile), 'missing dist/_locales/zh_CN/messages.json');
  assert(fs.existsSync(enFile), 'missing dist/_locales/en/messages.json');
  const zh = readJson(zhFile);
  const en = readJson(enFile);
  const zhName = zh.extName?.message;
  const zhDesc = zh.extDescription?.message;
  const enName = en.extName?.message;
  const enDesc = en.extDescription?.message;
  assert(typeof zhName === 'string' && zhName.startsWith('启'), `zh_CN extName must start with 启, got: ${JSON.stringify(zhName)}`);
  assert(typeof zhDesc === 'string' && zhDesc.length > 0, 'zh_CN extDescription missing');
  assert(!zhName.includes('启页') && !zhName.includes('QiPage'), `zh_CN extName still contains old brand: ${zhName}`);
  assert(!zhDesc.includes('启页') && !zhDesc.includes('QiPage'), `zh_CN extDescription still contains old brand: ${zhDesc}`);
  assert(typeof enName === 'string' && enName.startsWith('Qi'), `en extName must start with Qi, got: ${JSON.stringify(enName)}`);
  assert(typeof enDesc === 'string' && enDesc.length > 0, 'en extDescription missing');
  assert(!enName.includes('QiPage'), `en extName still contains QiPage: ${enName}`);
  assert(!enDesc.includes('QiPage'), `en extDescription still contains QiPage: ${enDesc}`);

  const assetsDir = path.join(distDir, 'assets');
  const assetJs = walkFiles(assetsDir, (file) => file.endsWith('.js'));
  assert(assetJs.length > 0, 'no dist/assets/*.js files found');
  const oldWordmarkPattern = /data-qipage-brand-wordmark["']?\s*[:,]\s*["']qipage["']/;
  const newWordmarkPattern = /data-qipage-brand-wordmark["']?\s*[:,]\s*["']qi["']/;
  const hits = [];
  const matchedNew = [];
  for (const file of assetJs) {
    const text = fs.readFileSync(file, 'utf8');
    if (oldWordmarkPattern.test(text)) hits.push(`${rel(file)} contains old wordmark "qipage"`);
    if (text.includes('QiPageWatermark')) hits.push(`${rel(file)} contains "QiPageWatermark"`);
    if (newWordmarkPattern.test(text)) matchedNew.push(rel(file));
  }
  assert(hits.length === 0, `old QiPage wordmark still present: ${hits.join('; ')}`);
  assert(matchedNew.length > 0, 'dist/assets/*.js does not contain new wordmark data-qipage-brand-wordmark="qi"');
  return `zh_CN extName starts with 启, en extName starts with Qi, descriptions clean, new wordmark "qi" in ${matchedNew.join(', ')}, no old QiPage wordmark in ${assetJs.length} asset JS file(s)`;
});

// 4. Bundled licenses
check('root-license-files', () => {
  for (const name of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) {
    const file = path.join(rootDir, name);
    assert(fs.existsSync(file), `missing root ${name}`);
    assert(fs.statSync(file).size > 0, `root ${name} is empty`);
  }
  return 'LICENSE and THIRD_PARTY_NOTICES.md present';
});

check('bundled-license-files', () => {
  const required = [
    'licenses/react-MIT.txt',
    'licenses/hugeicons-MIT.txt',
    'licenses/ui-sdk-APACHE-2.0.txt',
    'licenses/meteocons-MIT.txt',
    'licenses/README.txt',
    'icons/LICENSE-Ant-Design.txt',
    'icons/flat-color-icons-UPSTREAM-LICENSE.txt',
    'icons/lucide-UPSTREAM-LICENSE.txt',
    'icons/ph-UPSTREAM-LICENSE.txt',
    'icons/simple-icons-UPSTREAM-LICENSE.txt'
  ];
  const missing = [];
  const empty = [];
  for (const entry of required) {
    const file = path.join(distDir, entry);
    if (!fs.existsSync(file)) missing.push(entry);
    else if (fs.statSync(file).size === 0) empty.push(entry);
  }
  assert(missing.length === 0, `missing in dist/: ${missing.join(', ')}`);
  assert(empty.length === 0, `empty in dist/: ${empty.join(', ')}`);
  return `${required.length} bundled license files present in dist/`;
});

// 5. Sensitive information and repository hygiene
check('no-handoff-file', () => {
  const file = path.join(rootDir, 'HANDOFF.md');
  assert(!fs.existsSync(file), 'HANDOFF.md still exists at repository root');
  return 'HANDOFF.md absent';
});

check('public-agents-sanitized', () => {
  const file = path.join(rootDir, 'AGENTS.md');
  const text = readTextIfExists(file);
  assert(text !== null, 'missing root AGENTS.md');
  const forbidden = ['@gmail.com', '1dbeeccf'];
  const found = forbidden.filter((needle) => text.includes(needle));
  assert(found.length === 0, `AGENTS.md contains sensitive marker(s): ${found.join(', ')}`);
  return 'AGENTS.md contains no @gmail.com or 1dbeeccf';
});

check('no-hardcoded-qweather-key', () => {
  const srcDir = path.join(qipageDir, 'src');
  const files = walkFiles(srcDir);
  const pattern = /qweatherApiKey:\s*['"][^'"]+['"]/g;
  const hits = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(pattern)) {
      hits.push(`${rel(file)}: ${match[0].slice(0, 80)}`);
    }
  }
  assert(hits.length === 0, `hardcoded non-empty qweatherApiKey found: ${hits.join('; ')}`);
  return `scanned ${files.length} source file(s); no hardcoded non-empty qweatherApiKey`;
});

// Report
let failed = 0;
for (const result of results) {
  if (!result.ok) failed += 1;
  console.log(`${result.ok ? 'PASS' : 'FAIL'} | ${result.name} | ${result.detail}`);
}
console.log(`\n${results.length - failed}/${results.length} checks passed${failed ? `, ${failed} failed` : ''}.`);
process.exit(failed === 0 ? 0 : 1);
