/* card.js — 欄位 → 名片（全部在瀏覽器裡算，不用後端）
   排版＝一串「顏色＋外框路徑」：同一份拿去寫 CMYK PDF（印刷用，字已是外框、沒有字型和 RGB），也拿去畫螢幕圖。
   位置、字級、字距（pt，原點＝左上角）照本機版的 card_*.typ，改那邊要一起改這裡。 */
(() => {
  const VCARD_URL = 'http://drive.streetvoice.com/vcard/';
  const TEL = '+886-2-2741-7065', PRE = '+886-';   // 公司電話、手機國碼固定
  const VERSIONS = {
    tw: { domain: '@streetvoice.com' },
    bvi: { domain: '@neuin.com', companies: ['中子創新有限公司', '中子文化股份有限公司'] },
    taiwan: { domain: '@neuin.com' },
    classic: { domain: '@neuin.com', companies: ['中子創新有限公司', '中子文化股份有限公司', '台灣中子創新股份有限公司'] },
  };
  const COMPANY_EN = { 中子創新有限公司: 'Neutron Innovation (BVI) Ltd.', 中子文化股份有限公司: 'Neutron Culture Co., Ltd.', 台灣中子創新股份有限公司: 'Neutron Innovation (Taiwan) Ltd.' };
  const LAYOUT = {   // 各版每行的高度；_nm＝沒有手機的排法
    tw: { tel: 106.984, mobile: 114.593, email: 125.903, track: .353 }, tw_nm: { tel: 108.81, email: 122.4, track: .353 },
    bvi: { tel: 106.984, mobile: 114.593, email: 125.9, track: .378 }, bvi_nm: { tel: 108.81, email: 122.4, track: .378 },
    taiwan: { tel: 106.984, mobile: 114.593, email: 136.93, track: .378 }, taiwan_nm: { tel: 107.1, email: 131.42, track: .378 },
  };
  const COMPANIES = [   // TW 三組公司，由上到下；其他版型的在底圖裡
    { name: '街聲股份有限公司', extra: '統編 24560657', addr: '台北市 105 松山區光復北路 11 巷 35 號 11 樓', y: 122.66, track: -.055 },
    { name: '北京中子街聲文化發展有限公司', addr: '北京市朝陽區八里莊北里保利東郡 9 號大樓 D 單元 401', y: 149.588, track: -.11 },
    { name: '上海奇我文化發展有限公司', addr: '上海市長寧區古北路 666 號嘉麒大廈 4 樓 401-10 室', y: 176.516, track: -.055 },
  ];
  const WHITE = [0, 0, 0, 0], TXT = [0, 0, 0, 92], QR = [0, 0, 0, 88];

  /* ───────── 素材：用到才下載 ───────── */
  const cache = new Map();
  function load(path) {
    if (!cache.has(path)) {
      const p = fetch('data/' + path).then((r) => { if (!r.ok) throw 0; return r.json(); });
      p.catch(() => cache.delete(path));   // 失敗的不留著，下次再試
      cache.set(path, p);
    }
    return cache.get(path).catch(() => { throw new Error('網路不穩，字型或底圖沒載到，請再試一次'); });
  }
  const BACKUP = { RoundTC: 'Medium', Questrial: 'Regular', Mgen: 'Regular' };   // 這個字型沒有的字，改用 Noto
  const EARLY = ['Regular', 'Light'];   // 開站就要的字型；其他只有經典復刻款用，選到才下載
  const base = {}, glyph = {};
  async function need(font, text) {   // 把這串字要用的外框先準備好；缺的幾段同時下載
    base[font] = base[font] || (await load(EARLY.includes(font) ? 'font/base.json' : 'font/base-classic.json'))[font];
    const has = base[font], g = glyph[font] = glyph[font] || { ...has.g }, code = (ch) => ch.codePointAt(0);
    const miss = [...new Set(text)].filter((ch) => !g[code(ch)]), parts = new Set(miss.map((ch) => (code(ch) >> 8).toString(16)));
    await Promise.all([...parts].filter((p) => has.parts.includes(p)).map(async (p) => Object.assign(g, await load(`font/${font}/${p}.json`))));
    const lack = miss.filter((ch) => !g[code(ch)]);
    if (lack.length) {
      if (!BACKUP[font]) throw new Error(`字型裡沒有這個字：${lack.join('、')}`);
      await need(BACKUP[font], lack.join(''));
    }
  }
  function look(font, ch) {
    const cp = ch.codePointAt(0), f = glyph[font]?.[cp] ? font : BACKUP[font], g = glyph[f]?.[cp];
    if (!g) throw new Error(`字型裡沒有這個字：${ch}`);
    return { adv: g[0] / base[f].upm, d: g[1], u: 1 / base[f].upm };
  }

  /* ───────── 路徑 ───────── */
  const parsed = new Map();
  function parse(d) {   // SVG 路徑 → [[m|l|c|z, 絕對座標…]]
    if (parsed.has(d)) return parsed.get(d);
    const out = []; let x = 0, y = 0, sx = 0, sy = 0;
    for (const [, cmd, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
      const op = cmd.toLowerCase(), n = (rest.match(/-?\d*\.?\d+/g) || []).map(Number), rel = cmd === op;
      if (op === 'z') { out.push(['z']); x = sx; y = sy; continue; }
      const step = { m: 2, l: 2, c: 6, q: 4 }[op];
      for (let i = 0; i < n.length; i += step) {
        const p = n.slice(i, i + step).map((v, j) => (rel ? v + (j % 2 ? y : x) : v));
        if (op === 'q') out.push(['c', x + 2 / 3 * (p[0] - x), y + 2 / 3 * (p[1] - y), p[2] + 2 / 3 * (p[0] - p[2]), p[3] + 2 / 3 * (p[1] - p[3]), p[2], p[3]]);
        else out.push([op === 'm' && i ? 'l' : op, ...p]);   // moveto 後面多的座標＝直線
        x = p[step - 2]; y = p[step - 1]; if (op === 'm' && !i) { sx = x; sy = y; }
      }
    }
    parsed.set(d, out); return out;
  }
  const rect = (x, y, w, h) => [['m', x, y], ['l', x + w, y], ['l', x + w, y + h], ['l', x, y + h], ['z']];
  const K = .5522847498;
  const dot = (x, y, r) => [['m', x + r, y], ['c', x + r, y + r * K, x + r * K, y + r, x, y + r], ['c', x - r * K, y + r, x - r, y + r * K, x - r, y], ['c', x - r, y - r * K, x - r * K, y - r, x, y - r], ['c', x + r * K, y - r, x + r, y - r * K, x + r, y], ['z']];

  /* ───────── 排字 ───────── */
  const width = (s, font, size, track) => [...s].reduce((n, ch) => n + look(font, ch).adv * size + track, 0) - (s ? track : 0);   // 最後一個字後面不加字距
  async function put(items, x, y, font, size, track, s, color = TXT, { stroke = 0, up = false } = {}) {   // y＝基線；回傳字串結束的 x；up＝逆時針轉 90 度
    await need(font, s);
    const x0 = x;
    for (const ch of s) {
      const { adv, d, u } = look(font, ch), k = size * u, dx = x;
      const segs = parse(d).map(([op, ...p]) => {
        const q = [op];
        for (let i = 0; i < p.length; i += 2) { const a = dx + p[i] * k, b = p[i + 1] * k; if (up) q.push(x0 + b, y - (a - x0)); else q.push(a, y + b); }
        return q;
      });
      if (segs.length) items.push({ c: color, segs, stroke });
      x += adv * size + track;
    }
    return s ? x - track : x;
  }

  /* ───────── 欄位整理（規則同本機版 render.py） ───────── */
  const vcfName = (en) => { const s = (en || '').replace(/[^\x21-\x7E]|[/\\:*?"<>|#%&+]/g, '').replace(/^\.+|\.+$/g, ''); return /[A-Za-z]/.test(s) ? s + '.vcf' : ''; };
  const emailFull = (v, domain) => { const s = (v || '').split('@')[0].trim().replace(/ /g, ''); return s ? s + domain : ''; };
  const splitMobile = (s) => { const m = (s || '').match(/^([^(（]*)(?:[(（]([^()（）]*))?/); return [m[1].trim(), (m[2] || '').trim()]; };
  function mobileFull(v) {
    const [no, note] = splitMobile(v);
    let s = no.replace(/^\s*(\+?886[-\s]?)/, '').trim().replace(/^0/, ''), d = s.replace(/\D/g, '');
    if (d.length === 10 && d.startsWith('09')) d = d.slice(1);
    if (d.length === 9 && d.startsWith('9')) s = `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
    return s ? PRE + s + (note ? ` (${note})` : '') : '';
  }
  function parseColor(s) {
    s = String(s || '').trim(); if (!s) return null;
    const n = (s.match(/\d+(?:\.\d+)?/g) || []).map(Number);
    if (n.length !== 4 || Math.max(...n) > 100 || s.includes('#')) throw new Error('底色要寫成 C0 M7 Y23 K30 這樣（四個 0～100 的數字）');
    return n;
  }
  function qrMatrix(text) {
    const q = qrcode(0, 'M'); q.addData(text, 'Byte'); q.make();
    const n = q.getModuleCount(); return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => (q.isDark(r, c) ? 1 : 0)));
  }
  function cardData(f) {
    const d = Object.fromEntries(['surname', 'given', 'en', 'title', 'ext', 'mobile', 'email', 'title_en'].map((k) => [k, String(f[k] ?? '').trim()]));
    d.ext = d.ext.replace(/[#\s]/g, ''); d.mobile = mobileFull(d.mobile);
    const ver = d.ver = f.ver ?? 'tw', v = Object.hasOwn(VERSIONS, ver) && VERSIONS[ver]; if (!v) throw new Error('還沒選版型');
    const mail = d.email;
    d.email = mail.includes('@') && !mail.toLowerCase().endsWith(v.domain) && /^[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}$/.test(mail) ? mail : emailFull(mail, v.domain);   // 別的網域照填的顯示，網頁會提醒
    if (v.companies && !v.companies.includes(f.company)) throw new Error('還沒選公司');
    d.company = v.companies ? f.company : ''; d.company_en = COMPANY_EN[d.company] || '';
    d.key = ver + (d.mobile ? '' : '_nm'); d.local = d.mobile ? '0' + d.mobile.slice(PRE.length) : '';
    d.color = parseColor(f.color); d.noLogo = ver === 'tw' && f.no_logo === '1';
    d.vcf = ver === 'tw' && f.no_qr !== '1' ? vcfName(d.en) : ''; d.qr = d.vcf ? qrMatrix(VCARD_URL + d.vcf) : null;
    return d;
  }

  /* ───────── 版面 ───────── */
  async function compose(d) {
    return d.ver === 'classic' ? classic(d) : normal(d);
  }
  async function normal(d) {   // TW 街聲、中子 BVI、台灣中子
    const L = LAYOUT[d.key], it = [];
    const [art] = await Promise.all([load(`art/${d.key}.json`), need('Regular', d.surname + d.given + d.en + d.title + d.email + d.mobile + d.ext)]);   // 底圖和字同時下載
    for (const [c, path, tag] of art) {
      if (tag === 'logo' && d.noLogo) continue;
      it.push({ c: tag === 'base' && d.color ? d.color : c, segs: parse(path) });
    }
    let x = await put(it, 320.483, 75.052, 'Regular', 12, 1.81, d.surname);
    x = await put(it, x + 6.25, 75.052, 'Regular', 12, 1.81, d.given);
    await put(it, x + 6.48, 75.052, 'Regular', 7, .089, d.en);
    await put(it, 331.762, 95.06, 'Regular', 6.175, .463, d.title);
    x = await put(it, 331.762, L.tel, 'Regular', 6.019, .543, TEL);
    if (d.ext) await put(it, x + .84, L.tel, 'Regular', 6.019, .543, '#' + d.ext);
    if (d.mobile) await put(it, 331.762, L.mobile, 'Regular', 6.019, .543, d.mobile);
    await put(it, 331.762, L.email, 'Regular', 6.019, L.track, d.email);
    if (d.key === 'tw') for (const c of COMPANIES) {
      await need('Regular', c.name + (c.extra || '')); await need('Light', c.addr);
      const tail = c.extra ? 4.36 + width(c.extra, 'Regular', 5, .375) : 0;
      x = await put(it, 547.607 - tail - width(c.name, 'Regular', 6.5, .487), c.y, 'Regular', 6.5, .487, c.name);
      if (c.extra) await put(it, x + 4.36, c.y, 'Regular', 5, .375, c.extra);
      await put(it, 548.008 - width(c.addr, 'Light', 5.5, c.track), c.y + 8.527, 'Light', 5.5, c.track, c.addr);
    }
    if (d.company) { await need('Regular', d.company); await put(it, 547.54 - width(d.company, 'Regular', 6.094, .457), 125.35, 'Regular', 6.094, .457, d.company); }
    if (d.qr) {   // 圓點身體＋方形定位眼
      const n = d.qr.length, m = 39.686 / n, X = 321.65, Y = 145.718, eye = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
      d.qr.forEach((row, r) => row.forEach((v, c) => { if (v && !eye(r, c)) it.push({ c: QR, segs: dot(X + (c + .5) * m, Y + (r + .5) * m, m / 2) }); }));
      const back = (x1, y1, w) => [['m', x1, y1], ['l', x1, y1 + w], ['l', x1 + w, y1 + w], ['l', x1 + w, y1], ['z']];   // 反方向畫＝挖空
      for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
        it.push({ c: QR, segs: [...rect(X + c * m, Y + r * m, 7 * m, 7 * m), ...back(X + (c + 1) * m, Y + (r + 1) * m, 5 * m)] }, { c: QR, segs: rect(X + (c + 2) * m, Y + (r + 2) * m, 3 * m, 3 * m) });
      }
    }
    return { w: 606.619, h: 243.594, trim: [5.6693, 5.6693, 600.949, 237.925], back: [255, 255, 255], items: it };
  }
  async function classic(d) {   // 經典復刻款：沒有底圖。換底色 → 字和直條翻白，只有直排公司英文用底色
    const ground = d.color || WHITE, ink = d.color ? WHITE : [0, 0, 0, 50], bar = d.color ? WHITE : [0, 0, 0, 100], Q = 'Questrial', M = 'Mgen';
    await Promise.all([need('Medium', d.title), need('RoundTC', d.surname + d.given), need(Q, d.en + d.title_en + d.email + d.mobile + d.ext)]);   // 字同時下載
    const it = [{ c: ground, segs: rect(59.594, 39.685, 260.787, 147.402) }, { c: ground, segs: rect(359.934, 39.685, 260.787, 147.402) }, { c: bar, segs: rect(293.047, 39.685, 12.732, 147.402) }];
    const t = (x, y, font, size, track, s, stroke = 0) => put(it, x, y, font, size, track, s, ink, { stroke });
    await put(it, 302.229, 170.68, Q, 8.768, .135, d.company_en, ground, { stroke: .5, up: true });
    await t(80.62, 120.82, 'Medium', 6.916, .294, d.title);
    await t(80.62, 134.56, 'RoundTC', 10.009, 4.86, d.surname + d.given);
    if (d.local) await t(80.62, 155.79, Q, 7.046, .483, d.local, .25);
    await t(80.62, d.local ? 163.73 : 155.79, Q, 7.046, .482, d.email, .25);
    await t(375.72, 71.04, Q, 9.131, .299, d.company_en, .5);
    await t(376.33, 111.13, Q, 7.117, .218, d.title_en, .25);
    await t(376.33, 122.97, Q, 9.07, .285, d.en, .4);
    await t(466.32, 111.17, M, 6.825, .182, d.company);
    await t(466.32, 122.2, M, 6.825, .194, '台北市105松山區光復北路11巷35號11樓');
    await t(465.69, 132.18, Q, 7.046, -.277, '11F., No.35, Ln. 11, Guangfu N. Rd., Taipei, Taiwan');
    await t(466.53, 142.66, Q, 6.643, .259, 'Tel: +886-2-27417065' + (d.ext ? ` ext.${d.ext}` : ''));
    await t(467.04, 152.35, Q, 6.643, .243, 'Fax: +886-2-27488490');
    if (d.mobile) await t(467.04, 161.86, Q, 6.643, .25, 'Mobile: ' + d.mobile);
    await t(467.25, d.mobile ? 171.32 : 161.86, Q, 6.643, .259, 'http://www.streetvoice.com');
    return { w: 680.315, h: 226.772, trim: [0, 0, 680.315, 226.772], back: d.color ? [255, 255, 255] : [76, 76, 76], items: it };   // back＝螢幕圖的襯底，PDF 不放
  }

  /* ───────── 字太長的提醒（界線同本機版） ───────── */
  async function tooLong(d) {
    const out = {}, w = async (s, size, track, font = 'Regular') => { await need(font, s); return s ? width(s, font, size, track) + track : 0; };
    if (d.ver === 'classic') {
      const Q = 'Questrial';
      for (const [k, s, x, size, track, font, limit, msg] of [
        ['title', d.title, 80.62, 6.916, .294, 'Medium', 290, '職稱太長，會碰到正面的直條'],
        ['given', d.surname + d.given, 80.62, 10.009, 4.86, 'RoundTC', 290, '姓名太長，會碰到正面的直條'],
        ['email', d.email, 80.62, 7.046, .482, Q, 290, 'Email 太長，會碰到正面的直條'],
        ['mobile', d.local, 80.62, 7.046, .483, Q, 290, '手機後面的括號太長，會碰到正面的直條'],
        ['title_en', d.title_en, 376.33, 7.117, .218, Q, 462, '英文職稱太長，會碰到背面右邊的地址'],
        ['en', d.en, 376.33, 9.07, .285, Q, 462, '英文名太長，會碰到背面右邊的地址'],
      ]) if (x + await w(s, size, track, font) > limit) out[k] = msg;
      if (d.mobile && 467.04 + await w('Mobile: ' + d.mobile, 6.643, .25, Q) > 606) out.mobile = '手機後面的括號太長，會超出名片背面';
      return out;
    }
    const logo = d.ver === 'tw' && !d.noLogo, wide = d.ver === 'taiwan';
    if (320.483 + await w(d.surname + d.given, 12, 1.81, 'Regular') + 12.73 + await w(d.en, 7, .089, 'Regular') > (logo ? 508 : 540)) out.en = '姓名＋英文名太長，會' + (logo ? '碰到右上角 SV 標誌' : '超出名片');
    if (331.762 + await w(d.title, 6.175, .463) > 540) out.title = '職稱太長，會超出名片';
    if (331.762 + await w(d.email, 6.019, .353) > (wide ? 540 : 438)) out.email = `Email 太長，會${wide ? '超出名片' : '碰到右邊的公司名和地址'}。請看預覽，真的碰到就換短一點的信箱`;
    if (d.mobile && 331.762 + await w(d.mobile, 6.019, .543) > 438) out.mobile = '手機後面的括號太長，會碰到右邊的公司名和地址';
    return out;
  }

  /* ───────── 輸出一：印刷用 CMYK PDF ───────── */
  const num = (v) => String(+v.toFixed(3));
  async function pdf(card) {
    const { w, h, trim, items } = card, out = [], ink = (c) => c.map((v) => +(v / 100).toFixed(4)).join(' '); let now = '';
    for (const { c, segs, stroke } of items) {
      if (ink(c) !== now) { now = ink(c); out.push(`${now} k ${now} K`); }
      if (stroke) out.push(`${stroke} w 0 J 0 j 4 M`);
      for (const [op, ...p] of segs) out.push(op === 'z' ? 'h' : p.map((v, i) => num(i % 2 ? h - v : v)).join(' ') + ' ' + op);
      out.push(stroke ? 'B' : 'f');
    }
    const enc = new TextEncoder(); let body = enc.encode(out.join('\n')), filter = '';
    if (typeof CompressionStream !== 'undefined') { body = new Uint8Array(await new Response(new Blob([body]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); filter = '/Filter/FlateDecode'; }
    const page = `[0 0 ${w} ${h}]`, objs = [
      '<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
      `<</Type/Page/Parent 2 0 R/MediaBox${page}/CropBox${page}/BleedBox${page}/TrimBox[${trim.join(' ')}]/Resources<</ProcSet[/PDF]>>/Contents 4 0 R>>`,
      [`<<${filter}/Length ${body.length}>>\nstream\n`, body, '\nendstream'], '<</Producer(SV Card)>>'];
    const parts = [], at = []; let n = 0; const add = (x) => { const u = typeof x === 'string' ? enc.encode(x) : x; parts.push(u); n += u.length; };
    add('%PDF-1.6\n'); add(new Uint8Array([37, 226, 227, 207, 211, 10]));
    objs.forEach((o, i) => { at.push(n); add(`${i + 1} 0 obj\n`); [].concat(o).forEach(add); add('\nendobj\n'); });
    const xref = n; add(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((a) => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R/Info 5 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
    const all = new Uint8Array(n); let o = 0; for (const u of parts) { all.set(u, o); o += u.length; }
    return all;
  }

  /* ───────── 輸出二：螢幕圖 ───────── */
  let LUT = null;
  function rgb(c) {   // CMYK → 螢幕色：查 9×9×9×9 的表再內插
    const N = 8, lo = c.map((v) => Math.min(N - 1, Math.floor(v / 100 * N))), fr = c.map((v, i) => v / 100 * N - lo[i]), out = [0, 0, 0];
    for (let b = 0; b < 16; b++) {
      let wt = 1, at = 0; for (let i = 0; i < 4; i++) { const hi = (b >> i) & 1; wt *= hi ? fr[i] : 1 - fr[i]; at = at * 9 + lo[i] + hi; }
      if (wt) for (let j = 0; j < 3; j++) out[j] += wt * LUT[at * 3 + j];
    }
    return out.map(Math.round);
  }
  async function paint(card, width) {
    LUT = LUT || await load('lut.json');
    const cv = api.canvas(width, Math.round(card.h * width / card.w)), g = cv.getContext('2d'), k = width / card.w;
    g.fillStyle = `rgb(${card.back})`; g.fillRect(0, 0, cv.width, cv.height); g.setTransform(k, 0, 0, k, 0, 0); g.lineJoin = 'miter'; g.miterLimit = 4;
    for (const { c, segs, stroke } of card.items) {
      g.beginPath();
      for (const [op, ...p] of segs) if (op === 'm') g.moveTo(...p); else if (op === 'l') g.lineTo(...p); else if (op === 'c') g.bezierCurveTo(...p); else g.closePath();
      g.fillStyle = g.strokeStyle = `rgb(${rgb(c)})`; g.fill(); if (stroke) { g.lineWidth = stroke; g.stroke(); }
    }
    return cv;
  }

  /* ───────── vCard（內容同 sv-card 的 make_vcard.py） ───────── */
  function vcard(d) {
    if (!d.vcf) return '';
    const no = splitMobile(d.mobile)[0]; let n = no.replace(/\D/g, ''); if (n.startsWith('886')) n = '0' + n.slice(3);
    const cell = n.length === 10 && n.startsWith('09') ? `${n.slice(0, 4)}-${n.slice(4, 7)}-${n.slice(7)}` : no;
    return ['BEGIN:VCARD', 'VERSION:3.0', 'PRODID:-//StreetVoice CardGen//EN', `N:${d.surname};${d.given};;;`, `FN:${d.given} ${d.surname}`, `NICKNAME:${d.en}`,
      'ORG:街聲股份有限公司 (StreetVoice);', `TITLE:${d.title}`, `EMAIL;type=INTERNET;type=pref:${d.email}`, 'TEL;type=WORK;type=VOICE;type=pref:02-27417065',
      ...(no ? [`TEL;type=CELL;type=VOICE:${cell}`] : []), 'TEL;type=WORK;type=FAX:02-27488490',
      'ADR;type=WORK;type=pref:;;松山區光復北路 11 巷 35 號 11 樓;松山區;台北市;105;台灣', 'URL;type=WORK;type=pref:www.streetvoice.com', 'END:VCARD', ''].join('\r\n');
  }

  const api = { cardData, compose, tooLong, pdf, paint, rgb, vcard, splitMobile, load, canvas: (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }) };
  window.Card = api;
})();
