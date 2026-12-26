#!/usr/bin/env node
// 在背景開名片網站：匯入簽呈 → 改欄位 → 出圖存檔。簽呈只在這台電腦的瀏覽器裡處理，不會上傳。
// 平常從 card_helper.sh site 啟動（權限已經開好）；靠網站的 id 和按鈕文字操作，網站改了這裡要一起測。
//   node site_card.cjs read "<簽呈.pdf 或 .svcard>"                    只讀，不出圖
//   node site_card.cjs make "<簽呈.pdf 或 .svcard 或 .zip>" [選項]       出圖並存進名片根目錄
//     --set "欄位=值"   可重複：name surname given en title title_en email mobile ext color ver company no_qr no_logo form_no
//     --out "資料夾"    改存到別的根目錄（試跑用）
// 結束碼：0＝做好了｜2＝有事要先問使用者，沒有出圖｜1＝出錯。不會上傳 vCard。
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const URL_ = process.env.SV_CARD_SITE_URL || 'https://sv-designer.github.io/sv-card/';
class Stop extends Error {}
const HOME = os.homedir(), fail = (m) => { throw new Stop(m); };
const VERS = { tw: 'TW 街聲', bvi: '中子 BVI', taiwan: '台灣中子', classic: '經典復刻款 BVI' };
const TEXT = ['surname', 'given', 'en', 'title', 'title_en', 'email', 'mobile', 'ext', 'color'];
const LABEL = { ver: '版型', company: '公司', surname: '姓', given: '名', en: '英文名', title: '職稱', title_en: '英文職稱', email: 'Email', mobile: '手機', ext: '分機', color: '底色' };

function args(v) {
  const [cmd, file, ...rest] = v, set = {}; let out = '';
  if (!['read', 'make'].includes(cmd) || !file) fail('用法：node site_card.cjs read|make "<檔案>" [--set "欄位=值"] [--out "資料夾"]');
  for (let i = 0; i < rest.length; i += 2) {
    const a = rest[i], b = rest[i + 1];
    if (b === undefined || !['--set', '--out'].includes(a)) fail(`指令寫錯：${a}（檔名、欄位值有空格要加引號）`);
    if (a === '--out') { out = b; continue; }
    const k = b.split('=')[0].trim(), x = b.slice(b.indexOf('=') + 1).trim();
    if (!b.includes('=') || ![...TEXT, 'name', 'ver', 'company', 'no_qr', 'no_logo', 'form_no'].includes(k)) fail(`不認得的欄位：${b}`);
    if (k === 'ver' && !VERS[x]) fail(`沒有這個版型：${x}（可用 ${Object.keys(VERS).join('、')}）`);
    if (/^no_/.test(k) && !/^[01]$/.test(x)) fail(`${k} 只能寫 1（不放）或 0（要放）`);
    if (k === 'name' && !/^[\u3400-\u9fff\uf900-\ufaff]{2,4}$/.test(x)) fail('name 只收 2～4 個中文字；其他寫法請分開填 surname（姓）和 given（名）');
    if (k === 'ext' && !/^#?\d{0,6}$/.test(x)) fail('分機只能是數字');
    if (k === 'form_no' && !/^\d+$/.test(x)) fail('form_no 要是數字');
    set[k] = x;
  }
  if (!fs.existsSync(file)) fail(`找不到檔案：${file}`);
  if (!/\.(pdf|svcard|zip)$/i.test(file)) fail('只吃簽呈 PDF、.svcard 或網站下載的 zip');
  return { cmd, file: path.resolve(file), set, out };
}

function chromium() {   // 用 Playwright 自帶的 Chromium，沒有就用電腦裝好的 Chrome
  const npx = path.join(HOME, '.npm/_npx'), ls = (d) => (fs.existsSync(d) ? fs.readdirSync(d) : []);
  const core = ls(npx).map((d) => path.join(npx, d, 'node_modules/playwright-core')).filter((p) => fs.existsSync(p)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  if (!core) fail('找不到 playwright-core。請在終端機跑一次：npx -y playwright install chromium');
  const pw = require(core).chromium, cache = path.join(HOME, 'Library/Caches/ms-playwright');
  const find = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { const r = find(p); if (r) return r; } else if (/^(chrome-headless-shell|headless_shell|Chromium|Google Chrome for Testing)$/.test(e.name) && (fs.statSync(p).mode & 0o111)) return p; } return null; };
  let exe = pw.executablePath();
  if (!fs.existsSync(exe)) exe = ls(cache).filter((d) => /^chromium/.test(d)).sort().reverse().map((d) => find(path.join(cache, d))).find(Boolean) || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (!fs.existsSync(exe)) fail('找不到背景用的瀏覽器。請在終端機跑一次：npx -y playwright install chromium');
  return pw.launch({ executablePath: exe, headless: true });
}

const calm = (page) => page.waitForFunction(() => !document.getElementById('img').classList.contains('busy') && !/讀簽呈中/.test(document.getElementById('dropTxt').textContent), null, { timeout: 60000, polling: 100 });
const settle = async (page) => { await page.waitForTimeout(400); await calm(page); };   // 停手 0.3 秒才重畫

async function load(page, file) {
  if (/\.pdf$/i.test(file)) {
    await page.setInputFiles('#file', file);
    await page.waitForFunction(() => /^已讀取/.test(document.getElementById('dropTxt').textContent) || document.getElementById('signoffMsg').classList.contains('err'), null, { timeout: 60000, polling: 100 });
    if (await page.evaluate(() => document.getElementById('signoffMsg').classList.contains('err'))) fail(await page.textContent('#signoffMsg'));
  } else await page.setInputFiles('#workFile', file);
  await settle(page);
  if (page.alerts.length) fail(page.alerts[0]);
  const n = await page.locator('.tab').count(); if (n !== 1) fail(`這個檔裡有 ${n} 個人，一次只能處理一個人`);
}

async function change(page, set) {
  const pick = async (box, txt, why) => { const b = page.locator(`#${box} button`, { hasText: new RegExp(`^${txt.replace(/[()]/g, '\\$&')}$`) }); if (!(await b.count())) fail(why); await b.click(); };
  if (set.ver) await pick('f-ver', VERS[set.ver], '網站上沒有這個版型');
  if (set.company) { if (await page.locator('#companyBox').isHidden()) fail('這個版型不用選公司'); await pick('f-company', set.company, `網站上沒有這家公司：${set.company}（要寫全名，可用 ${(await page.locator('#f-company button').allTextContents()).join('、')}）`); }
  if (set.name) { const two = set.name.length === 4 || /^(歐陽|司馬|上官|諸葛|司徒|夏侯|范姜|張簡)/.test(set.name) ? 2 : 1; set = { ...set, surname: set.name.slice(0, two), given: set.name.slice(two) }; }
  // 姓名欄和備註不同人：先按按鈕選，再填字
  const alt = page.locator('[data-fix="name"] button');
  if ((set.surname || set.given) && await alt.count()) { const want = (set.surname || '') + (set.given || ''), hit = alt.filter({ hasText: new RegExp(`^${want}$`) }); await ((await hit.count()) ? hit : alt.last()).first().click(); }
  if ('color' in set && await page.locator('#palBox').isHidden()) {
    if (await page.locator('#palOpen').isVisible()) await page.click('#palOpen'); else fail('網站只有簽呈寫了要改底色才能改，這份沒有');
  }
  for (const k of TEXT) if (k in set) {
    const el = page.locator(`#f-${k}`); if (!(await el.isVisible())) fail(`這個版型用不到「${LABEL[k]}」`);
    await el.fill(set[k]); await el.blur();
  }
  await settle(page);
  for (const [k, id] of [['no_qr', 'showQr'], ['no_logo', 'showLogo']]) if (k in set) {
    if (await page.locator('#outBox').isHidden()) { if (set[k] === '1') fail(`網站只有外部夥伴（不是公司信箱）才能不放${k === 'no_qr' ? ' QR code' : '右上 SV Logo'}`); continue; }
    await page.locator('#' + id).setChecked(set[k] === '0', { force: true });
  }
  await settle(page);
}

const state = (page) => page.evaluate(({ TEXT }) => {
  const $ = (i) => document.getElementById(i), seen = (e) => !!e && e.getClientRects().length > 0, on = (i) => document.querySelector(`#${i} button.on`)?.textContent || '';
  const f = { ver: on('f-ver'), company: seen($('companyBox')) ? on('f-company') : '' };
  TEXT.forEach((k) => { if (seen($('f-' + k))) f[k] = $('f-' + k).value; });
  if (f.email && !f.email.includes('@')) f.email += $('domain').textContent;
  const msgs = [...document.querySelectorAll('[data-msg]')].filter((m) => seen(m) && m.textContent.trim()).map((m) => ({ k: m.dataset.msg, bad: m.classList.contains('err'), t: m.textContent.trim() }));
  const altBad = seen($('altBox')) && $('altMsg').classList.contains('err'), alt = seen($('altBox')) ? $('altMsg').textContent.trim() : '';
  const fix = [...document.querySelectorAll('[data-fix] button')].filter(seen).map((b) => b.textContent);
  return { f, msgs, alt, altBad, fix, notes: $('signoffMsg').textContent.trim(), note: seen($('slipNote')) ? $('slipNoteTxt').textContent : '', out: seen($('outBox')) ? [$('showQr').checked, $('showLogo').checked] : null, sys: $('sysMsg').textContent.trim() };
}, { TEXT });

const block = (title, rows) => { rows = rows.filter(Boolean); if (rows.length) console.log(`\n【${title}】\n` + rows.map((r) => '- ' + r.replace(/\n/g, '\n  ')).join('\n')); };
function report(s) {
  console.log('【欄位】');
  for (const [k, v] of Object.entries(s.f)) if (v || ['ver', 'en', 'mobile', 'ext'].includes(k)) console.log(`- ${LABEL[k]}：${k === 'mobile' && v ? '+886-' + v : v || '（空白）'}`);
  block('簽呈的「其他需求」', [s.note]);
  block('要請使用者看的地方', [s.notes, s.altBad ? '' : s.alt, ...s.msgs.filter((m) => !m.bad).map((m) => `${LABEL[m.k] || m.k}：${m.t}`),
    s.out && `疑似外部夥伴：QR code ${s.out[0] ? '有放' : '不放'}、右上 SV Logo ${s.out[1] ? '有放' : '不放'}（要改用 no_qr、no_logo）`, s.fix.length && !s.altBad && `網站上可以選：${s.fix.join('／')}`]);
}

function roots(out) {   // 名片根目錄和各版型的夾子，跟 card_helper.sh 同一份設定
  if (out) { const b = path.resolve(out); return [path.join(b, 'SV'), path.join(b, '中子'), path.join(b, '中子文化'), path.join(b, '台灣中子')]; }
  const sh = '[ -f "$HOME/.config/sv-card/env" ] && . "$HOME/.config/sv-card/env"; B="${SV_OUTPUT_BASE:-$HOME/Documents/名片}"; printf "%s\\n" "$B/SV" "${SV_OUTPUT_BASE_ZHONGZI:-$B/中子}" "${SV_OUTPUT_BASE_ZHONGZI_WENHUA:-$B/中子文化}" "${SV_OUTPUT_BASE_ZHONGZI_TAIWAN:-$B/台灣中子}"';
  return execFileSync('bash', ['-c', sh], { encoding: 'utf8' }).trim().split('\n');
}

const trash = (from, to) => { try { fs.renameSync(from, to); } catch (e) { if (e.code !== 'EXDEV') throw e; fs.copyFileSync(from, to); fs.unlinkSync(from); } };   // 外接碟要改用複製

// 回傳要問人的事（空的＝沒有）；save＝false 只檢查
function store(zip, set, out, save) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'svcard-'));
  try {
    execFileSync('ditto', ['-x', '-k', zip, tmp]);
    const person = fs.readdirSync(tmp).find((d) => fs.statSync(path.join(tmp, d)).isDirectory()), work = fs.readdirSync(tmp).find((d) => d.endsWith('.svcard'));
    const job = JSON.parse(fs.readFileSync(path.join(tmp, work), 'utf8')), t0 = job.tabs[0];
    if (set.form_no) {
      if (!t0.slip) fail('這個檔沒有附簽呈，不用填 form_no');
      const name = `簽呈編號-${set.form_no}.pdf`; if (name !== t0.slip.name) fs.renameSync(path.join(tmp, person, t0.slip.name), path.join(tmp, person, name));
      t0.slip.name = name; fs.writeFileSync(path.join(tmp, work), JSON.stringify(job));
    } else if (t0.slip?.name.includes('未知')) return ['表單號：讀不到，看簽呈上的號碼，加 --set "form_no=號碼"'];
    if (!save) return [];
    const f = t0.f, [sv, bvi, wen, tai] = roots(out);
    const root = f.ver === 'tw' ? sv : f.ver === 'taiwan' || f.company.includes('台灣中子') ? tai : f.company.includes('中子文化') ? wen : bvi;
    const src = path.join(tmp, person), list = fs.readdirSync(src), base = list.find((n) => n.endsWith('.jpg')).slice(0, -4), dir = path.join(root, person);
    const files = list.map((n) => [path.join(src, n), n]); files.push([path.join(tmp, work), base + '.svcard']);
    fs.mkdirSync(dir, { recursive: true }); const moved = [], done = [];
    for (const [from, n] of files) {
      const to = path.join(dir, n), data = fs.readFileSync(from);
      if (fs.existsSync(to) && !fs.readFileSync(to).equals(data)) {   // 內容不同的舊檔移到垃圾桶，救得回來
        const x = path.extname(n), t = new Date().toISOString().replace(/\D/g, '').slice(0, 17); trash(to, path.join(HOME, '.Trash', `${n.slice(0, -x.length)}_${t}${x}`)); moved.push(n);
      }
      fs.writeFileSync(to, data); done.push(n);
    }
    console.log(`\n【存在】${dir}\n` + done.map((n) => '- ' + path.join(dir, n)).join('\n'));
    block('同名舊檔已移到垃圾桶', moved); 
    const rest = fs.readdirSync(dir).filter((n) => !done.includes(n) && !n.startsWith('.')), old = rest.filter((n) => /^\d{8}-.*\.(pdf|jpg|svcard)$/.test(n) || /^簽呈編號-/.test(n));
    block('資料夾裡還有舊版（別送錯，問使用者要不要移到垃圾桶）', old); block('資料夾裡本來就有、沒動的檔', rest.filter((n) => !old.includes(n)));
    const v = done.find((n) => n.endsWith('.vcf')); console.log(v ? `\n【vCard】${path.join(dir, v)}（還沒上傳）` : '\n【vCard】這張沒有 QR code，不用上傳');
    return [];
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

(async () => {
  const a = args(process.argv.slice(2)), b = await chromium();
  try {
    const page = await (await b.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 1000 } })).newPage();
    page.alerts = []; page.on('dialog', (d) => { page.alerts.push(d.message()); d.dismiss().catch(() => {}); });
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const res = await page.goto(URL_, { waitUntil: 'load', timeout: 30000 }).catch(() => null);
    if (!res || !res.ok()) fail(`網站打不開：${URL_}（${res ? '網站回應 ' + res.status() : '請檢查網路'}）`);
    await page.waitForSelector('#img[src]', { timeout: 60000 }); await settle(page);
    await load(page, a.file); await change(page, a.set);
    let got = null; const wait = page.waitForEvent('download', { timeout: 90000 }).then((d) => (got = d), () => {});
    let s = await state(page);
    const bad = () => [s.altBad && `${s.alt}（${s.fix.join('／')}）`, ...s.msgs.filter((m) => m.bad).map((m) => `${LABEL[m.k] || m.k}：${m.t}`), s.sys].filter(Boolean);
    // 按「出圖＋存檔」：缺東西網站會標紅、不下載
    await page.click('#saveFile');
    for (let i = 0; i < 900 && !got; i++) { await page.waitForTimeout(100); s = await state(page); if (bad().length) break; }
    if (!got) { report(s); const x = bad(); if (!x.length) fail('網站沒有給檔案' + (errs.length ? '：' + errs[0] : '')); block('要先問人才能出圖', x); process.exitCode = 2; return; }
    report(s);
    const z = path.join(os.tmpdir(), `svcard-${process.pid}.zip`);
    try { await got.saveAs(z); const ask = store(z, a.set, a.out, a.cmd === 'make'); block('要先問人才能出圖', ask); if (ask.length) process.exitCode = 2; } finally { fs.rmSync(z, { force: true }); }
  } finally { await b.close(); }
})().catch((e) => { console.error('出錯：' + (e instanceof Stop ? e.message : e.stack.split('\n').slice(0, 3).join(' '))); process.exitCode = 1; });
