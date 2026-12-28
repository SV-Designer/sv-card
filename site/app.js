/* SV Card｜畫面和操作：分頁、自動暫存、擋下載、出圖＋存檔、匯入舊檔。
   畫圖在 card.js、讀簽呈在 slip.js，這裡只送欄位、收圖（中間接 api.js）。 */
(() => {
  const $ = (id) => document.getElementById(id);
  const KEYS = ['surname', 'given', 'en', 'title', 'title_en', 'email', 'mobile', 'ext', 'color'];   // 要打字的欄位
  const ALL = [...KEYS, 'ver', 'company', 'mail_ok', 'mail_back', 'palette', 'color_auto', 'alt_name', 'proxy', 'no_qr', 'no_logo'];   // mail_ok＝有值就是 Email 自己改過，換版型時不再用簽呈的蓋回去；mail_back＝按「改顯示」之前的信箱，同一顆鈕可以按回來；palette＝簽呈備註要改底色的原文（空白＝沒要求、不出現調色盤；unread＝簽呈讀不到；manual＝自己說有；white＝選了不改色）；color_auto＝網站自動配的底色（還沒動過就提醒看一下）；alt_name＝備註裡寫的另一個姓名，選過就清掉；proxy＝「申請人>本人」，幫別人送的簽呈，姓名已自動換成本人
  const REQUIRED = ['surname', 'given', 'title', 'email'];   // 必填，另見 needed；手機、分機空白＝不顯示
  const SAMPLE = { surname: '王', given: '小明', en: 'Ming Wang', title: '美術設計', title_en: 'Designer', email: 'Ming', mobile: '0909050269', ext: '375', color: 'C0 M7 Y23 K30' };
  // 版型：名稱、Email 網域、公司選項要跟 card.js 的 VERSIONS 一致
  const ZZ = ['中子創新有限公司', '中子文化股份有限公司'];
  const VERS = {
    tw: { name: 'TW 街聲', domain: '@streetvoice.com' },
    bvi: { name: '中子 BVI', domain: '@neuin.com', companies: ZZ },
    taiwan: { name: '台灣中子', domain: '@neuin.com' },
    classic: { name: '經典復刻款 BVI', domain: '@neuin.com', companies: [...ZZ, '台灣中子創新股份有限公司'] },
  };
  const DROP_TXT = '可一次上傳多份簽呈';
  const APP = 'sv-card-maker', EXT = '.svcard';
  const X = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

  /* ───────── 資料：一個分頁＝一個人 ───────── */
  let uid = 0;
  const newTab = (f = {}) => ({ id: ++uid, f: { ...Object.fromEntries(ALL.map((k) => [k, String(f[k] ?? '')])), ver: String(f.ver ?? 'tw') }, signoff: '', slip: null, mail: '', note: '', notes: [], shot: null, warn: {}, seq: 0, vc: null, vcSeq: 0 });
  let tabs = [newTab()], cur = 0;
  let strict = false;   // 點過出圖、被擋下來之後，才標「必填」
  const tab = () => tabs[cur];
  const isEmpty = (t) => KEYS.every((k) => !t.f[k].trim());
  const label = (t) => (t.f.surname + t.f.given).trim() || t.f.en.trim() || '未命名';

  // 手機：整理成 9XX-XXX-XXX（去掉開頭 0／886，自動加「-」）
  // 號碼後面的括號（例：(WhatsApp)）照留，會一起顯示在名片上
  const splitMobile = (v) => { const m = v.match(/^([^(（]*)(?:[(（]([^()（）]*))?/); return [m[1], (m[2] || '').trim()]; };
  function fmtMobile(v) {
    const [no, note] = splitMobile(v), d = no.replace(/\D/g, '').replace(/^886/, '').replace(/^0/, '');
    return [d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join('-') + (note ? ` (${note})` : '');
  }
  // 預覽用：整張都還沒填 → 全部放範例；填了一部分 → 只有必填的空格先放範例
  function previewFields(t) {
    const { ver, company } = t.f, base = { ver, company: company || VERS[ver].companies?.[0] || '' };
    if (isEmpty(t)) return { ...SAMPLE, color: '', ...base };
    return { ...Object.fromEntries(KEYS.map((k) => [k, t.f[k].trim() || (needed(t).includes(k) ? SAMPLE[k] : '')])), ...(colorOk(t.f.color) ? {} : { color: '' }), ...base, no_qr: fieldsOf(t).no_qr, no_logo: fieldsOf(t).no_logo };
  }
  /* Email：平常只留 @ 前面、網域跟版型走；別的網域（外部夥伴、版型選錯）留完整的、照樣顯示，只提醒不擋；只留一顆「改顯示」，按了還能按回來 */
  const domOf = (t) => VERS[t.f.ver]?.domain || '';
  const stripMail = (t, v) => { const d = domOf(t); return d && v.toLowerCase().endsWith(d) ? v.slice(0, -d.length) : v; };
  const mailFull = (v) => /^[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}$/.test(v);
  const mailAsk = (t) => { const v = t.f.email.trim(); return domOf(t) && mailFull(v) ? v : ''; };
  function mailWhy(t, v) {   // 提醒文字
    const who = v.toLowerCase().endsWith('@streetvoice.com') ? '街聲' : v.toLowerCase().endsWith('@neuin.com') ? '中子' : '';
    return who ? `此為${who}信箱，但版型為「${VERS[t.f.ver].name}」，確認無誤即可；\n若為版型誤選，請至上方切換。` : '提醒：此非公司信箱，確認無誤即可';   // ，藍字
  }
  // 簽呈讀進來、換版型之後：Email 還是簽呈那個的話，用簽呈寫的完整信箱重新判斷
  function syncMail(t) {
    const m = t.mail.trim(), v = t.f.email.trim();
    if (!t.f.mail_ok && m.includes('@') && v.toLowerCase() === m.split('@')[0].toLowerCase()) t.f.email = m;
    t.f.email = stripMail(t, t.f.email.trim());
  }
  /* 底色：CMYK → 螢幕色，係數是拿預覽程式（Typst）算出的 1296 色擬合的，平均差 5 以內 */
  const FIT = [[252.2, -286.5, -6.8, 18.5, -198.8, -3.8, -4.4, -3.3, -24.5, 93.8, 8.3, 248.6, -16.4, 10.3, -20.6, 2.9, -92.3, -4.8, 16.6], [256.7, -87.6, -212.5, -13.8, -203.8, 3.8, -19.7, -0.7, -22.2, 103.9, 4.3, 65.3, 26.4, 185.9, 9.2, -8.3, -84.0, 2.4, -18.1], [256.8, -15.5, -117.7, -218.9, -193.7, -4.7, 5.6, -4.7, -25.3, 16.5, 68.0, 14.5, 109.2, 72.6, 169.8, -38.6, 1.6, -48.5, -61.7]];
  function rgbOf(v) {
    const [c, m, y, k] = v.map((x) => x / 100), f = [1, c, m, y, k, c * c, m * m, y * y, k * k, c * m, c * y, c * k, m * y, m * k, y * k, c * m * y, c * m * k, c * y * k, m * y * k];
    return FIT.map((r) => Math.min(255, Math.max(0, Math.round(r.reduce((n, w, i) => n + w * f[i], 0)))));
  }
  const cmykOf = (s) => (s.match(/\d+(\.\d+)?/g) || []).map(Number);
  const cmykTxt = (v) => v.map((n, i) => 'CMYK'[i] + n).join(' ');
  const isHex = (s) => /^#?[0-9a-f]{6}$/i.test(s.trim());
  function hexToCmyk(s) {   // 螢幕色碼 → 最接近的 CMYK（印刷本來就印不出一模一樣的）
    const want = [0, 2, 4].map((i) => parseInt(s.trim().replace('#', '').slice(i, i + 2), 16)), top = Math.max(...want), K = Math.round((1 - top / 255) * 100);
    const v = [...want.map((x) => (top ? Math.round((1 - x / top) * 100) : 0)), K], off = (a) => rgbOf(a).reduce((n, x, i) => n + (x - want[i]) ** 2, 0) + (a[0] + a[1] + a[2]) * .01;
    for (let step = 16, best = off(v); step >= 1;) {
      let moved = false;
      for (let i = 0; i < 4; i++) for (const d of [-step, step]) { const a = [...v]; a[i] += d; if (a[i] < 0 || a[i] > 100) continue; const o = off(a); if (o < best) { best = o; v[i] = a[i]; moved = true; } }
      if (!moved) step = step >> 1;
    }
    return cmykTxt(v);
  }
  const whiteRatio = (v) => { const [r, g, b] = rgbOf(v).map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return 1.05 / (.2126 * r + .7152 * g + .0722 * b + .05); };   // 白字放上去清不清楚
  const palOn = (t) => VERS[t.f.ver] && ((t.f.palette && t.f.palette !== 'unread') || !!t.f.color.trim());
  /* 疑似外部夥伴＝TW 街聲，而且簽呈或欄位的信箱不是公司的 → 出現 QRcode、右上SV Logo 兩個勾選，打勾＝有 */
  const outside = (m) => mailFull(m.trim()) && !/@(streetvoice|neuin)\.com$/i.test(m.trim());
  const canHide = (t) => t.f.ver === 'tw' && (outside(t.f.email) || outside(t.mail));
  const noQr = (t) => canHide(t) && t.f.no_qr === '1';
  const noVcard = (t) => t.f.ver !== 'tw' || noQr(t);   // 沒有 QR code 就不用 vCard，整塊不顯示
  const fieldsOf = (t) => ({ ...t.f, no_qr: noQr(t) ? '1' : '', no_logo: canHide(t) ? t.f.no_logo : '' });   // 勾選框沒出現時，勾過也不算
  // 會擋下載的問題：[[欄位, 說明], ...]
  const colorOk = (s) => { const n = s.match(/\d+(\.\d+)?/g) || []; return !s.trim() || (n.length === 4 && !s.includes('#') && n.every((x) => +x <= 100)); };
  const needed = (t) => noVcard(t) ? REQUIRED : [...REQUIRED, 'en'];   // QR code 和 vCard 的檔名是英文名 → 有 QR 就必填
  const missing = (t) => needed(t).filter((k) => !t.f[k].trim()).map((k) => [k, '必填']);
  function invalid(t) {
    const list = [], { mobile, email, ver, company, color } = t.f;
    if (!VERS[ver]) return [['ver', '還沒選版型，選好才能出圖']];
    if (VERS[ver].companies && !VERS[ver].companies.includes(company)) list.push(['company', '請選公司']);
    if (t.f.alt_name) list.push(['alt', '還沒選']);   // 說明寫在 altMsg，不另外標紅字
    if (!colorOk(color)) list.push(['color', '要寫成 C0 M7 Y23 K30 這樣，四個 0～100 的數字；也可以貼 #色碼']);
    else if (palOn(t) && !color.trim() && t.f.palette !== 'white') list.push(['color', '還沒選底色。簽呈寫得不清楚就先問申請人；確定不改就選「原色」']);
    if (mobile.trim() && !/^9\d{8}$/.test(splitMobile(fmtMobile(mobile))[0].replace(/\D/g, ''))) list.push(['mobile', '手機號碼不對，要 09 開頭共 10 碼']);
    if (!noVcard(t) && t.f.en.trim() && !/[A-Za-z]/.test(t.f.en)) list.push(['en', '要有英文字母，QR code 才做得出來']);
    const v = email.trim();
    if (v.includes('@') ? !mailFull(v) : v && !/^[A-Za-z0-9._-]+$/.test(v)) list.push(['email', v.includes('@') ? 'Email 不完整或有打錯，要像 ming@gmail.com 這樣' : '只能用英文、數字和 . _ -']);
    return list;
  }

  /* ───────── 拿圖 ───────── */
  async function post(url, body) {
    try { return await cardApi(url, body); }
    catch (e) { throw new Error('出錯：' + e.message); }
  }
  const draw = (t) => (t.job = redraw(t));
  async function redraw(t) {
    const my = ++t.seq; t.fail = false;
    if (!VERS[t.f.ver]) { t.shot = null; t.warn = {}; if (t === tab()) { showShot(); showMsgs(); } drawThumb(t); return checkVcard(t); }   // 還沒有模板的版型：不畫圖，免得誤會
    if (t === tab()) { if (!t.shot) showShot(); $('img').classList.add('busy'); }   // 重試時換回「載入中」
    try {
      const j = await (await post('/preview', JSON.stringify(previewFields(t)))).json();
      if (my !== t.seq) return;
      t.shot = j.img; t.warn = isEmpty(t) ? {} : j.warn;
      $('sysMsg').textContent = '';
    } catch (e) {
      if (my !== t.seq) return;
      t.fail = true; $('sysMsg').textContent = e.message;
    }
    if (t === tab()) { showShot(); showMsgs(); }
    drawThumb(t);
    checkVcard(t);
  }

  /* ───────── vCard：資料一進來就自動生成（這裡只能下載，上傳要另外做） ───────── */
  async function checkVcard(t) {
    const my = ++t.vcSeq;
    if (noVcard(t)) t.vc = { state: 'na' };
    else if (missing(t).length || invalid(t).length) t.vc = { state: 'wait' };
    else {
      t.vc = { state: 'checking', qr: t.vc?.qr }; if (t === tab()) showVcard();
      let r;
      try { r = await (await post('/vcard', JSON.stringify({ fields: fieldsOf(t), check: true }))).json(); if (!r.name) r = { state: 'wait' }; }
      catch (e) { r = { state: 'unknown' }; }
      if (my !== t.vcSeq) return;
      t.vc = r;
    }
    if (t === tab()) showVcard();
  }
  const VC = {
    na: ['', ''],   // 其他版型、QRcode 取消勾選：整塊不顯示
    wait: ['', '左邊都填好、選好就會自動生成'],
    checking: ['', '生成中…'],
    new: ['warn', 'vcf已生成，記得上傳至Transmit'],
    unknown: ['err', '生成失敗，請重新整理再試一次'],
  };
  // QR code 放大版：樣式同名片（圓點＋方形定位眼，見 card_tw.typ）
  function qrSvg(q) {
    const n = q.length, eye = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    let dots = '';
    q.forEach((row, r) => row.forEach((v, c) => { if (v && !eye(r, c)) dots += `<circle cx="${c + .5}" cy="${r + .5}" r=".5"/>`; }));
    const eyes = [[0, 0], [0, n - 7], [n - 7, 0]].map(([r, c]) => `<rect x="${c + .5}" y="${r + .5}" width="6" height="6" fill="none" stroke="currentColor"/><rect x="${c + 2}" y="${r + 2}" width="3" height="3"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" fill="currentColor" role="img" aria-label="名片上的 QR code 放大版">${dots}${eyes}</svg>`;
  }
  function showVcard() {
    const v = tab().vc || { state: 'wait' }, [cls, txt] = VC[v.state];
    $('vcBox').hidden = noVcard(tab());
    $('vcName').textContent = v.name || ''; $('vcDl').hidden = !v.text;
    const q = $('vcQr'); q.hidden = !v.qr; q.innerHTML = v.qr ? qrSvg(v.qr) : ''; q.classList.toggle('busy', v.state === 'checking');   // 還在重算時先淡掉
    const m = $('vcMsg'); m.className = 'msg ' + cls; m.textContent = txt;
  }
  $('vcDl').onclick = () => { const v = tab().vc; save(new Blob([v.text], { type: 'text/vcard' }), v.name); };
  function showShot() {
    const t = tab(), im = $('img');
    if (t.shot) im.src = t.shot; else im.removeAttribute('src');
    const wait = t.shot ? '' : !VERS[t.f.ver] ? '選好版型就會出現預覽' : t.fail ? '預覽沒載到' : '名片載入中…';
    if (wait) $('shot').dataset.wait = wait; else delete $('shot').dataset.wait;
    im.classList.remove('busy'); im.classList.toggle('classic', t.f.ver === 'classic');
  }
  let timer = 0;
  function schedule() {   // 停手 0.3 秒才重畫
    const t = tab(); clearTimeout(timer); $('img').classList.add('busy');
    t.vcSeq++; t.vc = noVcard(t) ? { state: 'na' } : missing(t).length || invalid(t).length ? { state: 'wait' } : { state: 'checking', qr: t.vc?.qr }; showVcard();   // 欄位一改，舊的 vCard 就不算數
    timer = setTimeout(() => { timer = 0; draw(t); }, 300); autosave();
  }

  /* ───────── 分頁 ───────── */
  function go(i) { flush(); cur = i; strict = false; syncUI(); renderTabs(); if (!tab().shot) draw(tab()); autosave(); }
  // 切走前，把還在等的重畫先做掉，縮圖才會是最新的
  function flush() { if (timer) { clearTimeout(timer); timer = 0; const t = tab(); if (t) draw(t); } }
  function renderTabs() {
    const nav = $('tabs'); nav.innerHTML = '';
    tabs.forEach((t, i) => {
      const d = document.createElement('div'); d.className = 'tab' + (i === cur ? ' on' : ''); d.draggable = true;
      const b = document.createElement('button'); b.type = 'button'; if (i === cur) b.setAttribute('aria-current', 'true');
      const cv = document.createElement('canvas'); cv.width = 240; cv.height = 144; cv.id = 'thumb-' + t.id;
      const sp = document.createElement('span'); sp.textContent = sp.title = label(t);
      b.append(cv, sp); b.onclick = () => { if (cur !== i) go(i); };
      d.appendChild(b);
      if (tabs.length > 1) {
        const x = document.createElement('button'); x.type = 'button'; x.className = 'x'; x.title = '刪除這張'; x.setAttribute('aria-label', '刪除這張'); x.innerHTML = X;
        x.onclick = (e) => {
          e.stopPropagation(); if (!confirm(`刪除「${label(t)}」這張？`)) return;
          const keep = tab(); tabs.splice(i, 1);
          const at = tabs.indexOf(keep); go(at >= 0 ? at : Math.min(i, tabs.length - 1));
        };
        d.appendChild(x);
      }
      // 拖曳換順序
      d.ondragstart = (e) => { e.dataTransfer.setData('text/tab', i); d.classList.add('dragging'); };
      d.ondragend = () => d.classList.remove('dragging');
      d.ondragover = (e) => {
        if (![...e.dataTransfer.types].includes('text/tab')) return;
        e.preventDefault(); const r = d.getBoundingClientRect(), right = e.clientX >= r.left + r.width / 2;
        d.classList.toggle('drop-l', !right); d.classList.toggle('drop-r', right);
      };
      d.ondragleave = () => d.classList.remove('drop-l', 'drop-r');
      d.ondrop = (e) => {
        if (![...e.dataTransfer.types].includes('text/tab')) return;
        e.preventDefault(); const from = +e.dataTransfer.getData('text/tab'); let to = i + (d.classList.contains('drop-r') ? 1 : 0);
        d.classList.remove('drop-l', 'drop-r');
        if (from < to) to--; if (from === to) return;
        const keep = tab(), [m] = tabs.splice(from, 1); tabs.splice(to, 0, m); cur = tabs.indexOf(keep); renderTabs(); autosave();
      };
      nav.appendChild(d); drawThumb(t);
    });
    const add = document.createElement('button'); add.type = 'button'; add.className = 'tab-add'; add.innerHTML = '<b>＋</b>新增一張';
    add.onclick = () => { tabs.push(newTab()); go(tabs.length - 1); $('f-surname').focus(); };
    nav.appendChild(add);
  }
  function drawThumb(t) {   // 縮圖只截背面（有名字那面）
    const cv = $('thumb-' + t.id); if (!cv) return;
    cv.nextSibling.textContent = cv.nextSibling.title = label(t);
    if (!t.shot) { cv.width = cv.width; return; }   // 清掉舊縮圖
    const box = t.f.ver === 'classic' ? [248, 165, 1023, 614] : [1275, 188, 1066, 640];   // 經典款的中文名在正面
    const im = new Image(); im.onload = () => cv.getContext('2d').drawImage(im, ...box, 0, 0, cv.width, cv.height); im.src = t.shot;
  }

  /* ───────── 左側欄位 ───────── */
  const inputs = [...document.querySelectorAll('[data-k]')];
  inputs.forEach((el) => {
    const k = el.dataset.k; el.placeholder = '例：' + SAMPLE[k];
    el.addEventListener('input', () => {
      if (k === 'email') { const v = stripMail(tab(), el.value.replace(/＠/g, '@').replace(/\s/g, '')); if (v !== el.value) el.value = v; }   // 貼公司信箱只留 @ 前面；外部信箱整個留著
      if (k === 'ext' && /[#\s]/.test(el.value)) el.value = el.value.replace(/[#\s]/g, '');                       // 名片會自己印 #
      if (k === 'color' && isHex(el.value)) el.value = hexToCmyk(el.value);
      if (k === 'email') Object.assign(tab().f, { mail_ok: '1', mail_back: '' });
      tab().f[k] = el.value; if (k === 'color') { if (tab().f.palette === 'white' && el.value.trim()) tab().f.palette = 'manual'; showPal(); } if (k === 'email') showDomain(); showMsgs(); drawThumb(tab()); schedule();
    });
    el.addEventListener('blur', () => {   // 手機：離開欄位才整理格式，打字中不動
      if (k === 'mobile') { const v = fmtMobile(el.value); if (v !== el.value) { el.value = tab().f.mobile = v; autosave(); } }
      if (k === 'email' && /@$/.test(el.value)) { el.value = tab().f.email = el.value.replace(/@+$/, ''); showDomain(); schedule(); }   // 只多打一個 @
      showMsgs();
    });
  });
  const showDomain = () => { const s = $('domain'); s.textContent = domOf(tab()); s.hidden = tab().f.email.includes('@'); };   // 打完整信箱時，後面不再接公司網域
  /* 調色盤：簽呈備註有寫要改底色才出現。色票只有存好的顏色，備註提到的排前面 */
  const BASE = { tw: [0, 80, 70, 0], bvi: [71, 64, 61, 15], taiwan: [62, 15, 23, 0], classic: [0, 0, 0, 0] };   // 各版原本的底色
  const SW = [['森林綠', [85, 40, 90, 40]], ['草綠', [75, 2, 100, 8]]];   // 常用的底色；要跟 slip.js 的 NEAR 前兩個一致
  function setColor(s, white) { const t = tab(); t.f.color = s; t.f.palette = white ? 'white' : t.f.palette === 'white' || !t.f.palette ? 'manual' : t.f.palette; $('f-color').value = s; showPal(); showMsgs(); schedule(); }
  function showPal() {
    const t = tab(), on = palOn(t), now = t.f.color.trim(), v = now && colorOk(now) ? cmykOf(now) : null;
    $('palBox').hidden = !on; $('palOpen').hidden = !(VERS[t.f.ver] && t.f.palette === 'unread' && !on);
    if (!on) return;
    const base = BASE[t.f.ver];
    const box = $('palSw'), list = [...SW].sort((a, b) => t.f.palette.includes(b[0]) - t.f.palette.includes(a[0])), key = t.id + t.f.ver + list.map((x) => x[0]).join();
    if (box.dataset.key !== key && !box.contains(document.activeElement)) {   // 正在點的時候不重排
      box.dataset.key = key; box.innerHTML = '';
      [['原色', null], ...list].forEach(([name, c]) => {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.tag = name; b.setAttribute('aria-label', name); b.dataset.c = c ? cmykTxt(c) : ''; b.title = c ? cmykTxt(c) : '維持版型原本的底色';
        b.style.background = `rgb(${rgbOf(c || base)})`; b.onclick = () => setColor(b.dataset.c, !c); box.appendChild(b);
      });
      // 彩虹圈：自己調色，選色工具同 SV maker（colorpicker.js），選好換算成最接近的 CMYK
      const pk = document.createElement('button'); pk.type = 'button'; pk.className = 'picker'; pk.dataset.tag = '自己調'; pk.title = '自己調色'; pk.setAttribute('aria-label', '自己調色'); pk.appendChild(document.createElement('span'));
      pk.onclick = () => { const c = tab().f.color.trim(); SVColor.open(pk, 'rgb(' + rgbOf(c && colorOk(c) ? cmykOf(c) : BASE[tab().f.ver]) + ')', null, (hex) => setColor(hexToCmyk(hex)), { opaque: true, solidOnly: true }); };
      box.appendChild(pk);
    }
    const plain = [...box.children].slice(0, -1); let hitOne = false;
    plain.forEach((b) => { const yes = b.dataset.c ? !!v && b.dataset.c === cmykTxt(v) : !now && t.f.palette === 'white'; hitOne = hitOne || yes; b.classList.toggle('on', yes); b.setAttribute('aria-pressed', yes); });
    box.lastChild.classList.toggle('on', !!v && !hitOne); box.lastChild.setAttribute('aria-pressed', !!v && !hitOne);
    $('palNow').style.background = `rgb(${rgbOf(v || base)})`;
  }
  $('palOpen').onclick = () => { tab().f.palette = 'manual'; showPal(); showMsgs(); schedule(); };
  /* 版型、公司：按了就換；要顯示哪些欄位跟著版型走 */
  function chips(box, list, on, pick) {
    box.innerHTML = '';
    list.forEach(([v, txt]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.classList.toggle('on', v === on); b.setAttribute('aria-pressed', v === on);
      b.onclick = () => pick(v); box.appendChild(b);
    });
  }
  function showVer() {
    const t = tab(), { ver, company } = t.f, V = VERS[ver];
    chips($('f-ver'), Object.entries(VERS).map(([k, x]) => [k, x.name]), ver, (v) => {
      if (v === t.f.ver) return;
      t.f.ver = v; const c = VERS[v].companies; if (!c?.includes(t.f.company)) t.f.company = c && !t.signoff ? c[0] : '';   // 有簽呈的要自己確認公司，不亂猜
      syncMail(t); $('f-email').value = t.f.email;
      t.shot = null; showVer(); showMsgs(); schedule();
    });
    $('companyBox').hidden = !V?.companies;
    chips($('f-company'), (V?.companies || []).map((c) => [c, c]), company, (c) => { t.f.company = c; showVer(); showMsgs(); schedule(); });
    document.querySelectorAll('[data-only]').forEach((x) => { x.hidden = x.dataset.only !== ver; });
    showPal();
    showDomain();
    $('pvName').textContent = V?.name || '還沒選版型'; $('pvType').textContent = V ? '正面＋背面，JPG' : '';
  }
  /* 中英文寫在同一格 → 給按鈕選要印哪個；不按就照簽呈原樣印 */
  function fixes(t) {
    const set = (o) => () => { Object.assign(t.f, o); syncUI(); schedule(); }, out = { title: [], email: [], name: [] };
    const alt = t.f.alt_name, two = alt.length === 4 || /^(歐陽|司馬|上官|諸葛|司徒|夏侯|范姜|張簡)/.test(alt) ? 2 : 1;
    if (alt) out.name = [[alt, set({ surname: alt.slice(0, two), given: alt.slice(two), alt_name: '' })], [t.f.surname + t.f.given, set({ alt_name: '' })]];
    const ask = mailAsk(t), own = ask.split('@')[0].replace(/[^A-Za-z0-9._-]/g, ''), back = t.f.mail_back;
    if (ask && own) out.email = [[`改顯示 ${own}${domOf(t)}`, set({ email: own, mail_ok: '1', mail_back: ask })]];
    else if (back && domOf(t) && stripMail(t, back) === back) out.email = [[`改顯示 ${back}`, set({ email: back, mail_back: '' })]];
    const m = t.f.title.match(/^(.*?[\u4e00-\u9fff].*?)\s*[（(]\s*(?:英文\s*[:：]?)?\s*([A-Za-z][^）)]*?)\s*[）)]\s*$/);
    if (m) out.title = t.f.ver === 'classic' ? [['中文放正面、英文放背面', set({ title: m[1], title_en: m[2] })]] : [['只顯示中文', set({ title: m[1] })], ['只顯示英文', set({ title: m[2] })]];
    return out;
  }
  function syncUI() {
    const t = tab(); showVer(); $('slipOpen').hidden = !t.slip;
    inputs.forEach((el) => { el.value = t.f[el.dataset.k]; });
    $('dropTxt').textContent = t.signoff ? `已讀取 ${t.signoff}，點此改選檔案` : DROP_TXT;
    $('slipNote').hidden = !t.note; $('slipNoteTxt').textContent = t.note;   // 「其他需求」照簽呈原文，沒填就不出現
    const m = $('signoffMsg'); m.className = 'msg warn'; m.textContent = t.notes.join('\n');
    showShot(); showMsgs(); showVcard();
  }
  [['showQr', 'no_qr'], ['showLogo', 'no_logo']].forEach(([id, k]) => { $(id).onchange = (e) => { tab().f[k] = e.target.checked ? '' : '1'; schedule(); }; });
  function showMsgs() {
    $('enReq').hidden = !needed(tab()).includes('en'); inputs.forEach((el) => el.setAttribute('aria-required', needed(tab()).includes(el.dataset.k)));   // 紅色星號
    $('outBox').hidden = !canHide(tab()); $('showQr').checked = tab().f.no_qr !== '1'; $('showLogo').checked = tab().f.no_logo !== '1';   // 打勾＝有
    const t = tab(), bad = new Map([...invalid(t), ...(strict ? missing(t) : [])]);
    const fx = fixes(t);
    const [by, who] = t.f.proxy.split('>'), swapped = !!who && who === t.f.surname + t.f.given;   // 自己又改了名字，小字就收掉
    $('altBox').hidden = !t.f.alt_name && !swapped; $('altBox').classList.toggle('bad', !!t.f.alt_name && strict);
    $('altMsg').className = 'msg' + (t.f.alt_name ? ' err' : ' warn');
    $('altMsg').textContent = t.f.alt_name ? '姓名欄和備註寫的不同人，名片要顯示誰？' : swapped ? `${by}為填表人，已改為申請人姓名` : '';
    document.querySelectorAll('[data-fix]').forEach((box) => {
      const key = JSON.stringify([t.id, t.f, fx[box.dataset.fix].map((x) => x[0])]);
      if (box.dataset.key === key) return;   // 內容沒變就不重做：正在打字時按按鈕，按鈕才不會中途被換掉
      box.dataset.key = key; box.innerHTML = '';
      fx[box.dataset.fix].forEach(([txt, fn]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost'; b.textContent = txt; b.onclick = fn; box.appendChild(b); });
    });
    const near = palOn(t) && t.f.color && t.f.color === t.f.color_auto ? (SW.some(([n, c]) => t.f.palette.includes(n) && cmykTxt(c) === t.f.color) ? ''   /* 存好的顏色不用提醒 */ : `簽呈只寫「${t.f.palette}」，先配了相近色，請看一下預覽，要調就點彩虹圈`) : '';
    const pale = palOn(t) && t.f.color.trim() && colorOk(t.f.color) && whiteRatio(cmykOf(t.f.color)) < 1.9 ? '這個底色太淺，白字會看不清楚，建議調深一點' : '';
    document.querySelectorAll('[data-msg]').forEach((m) => {
      const k = m.dataset.msg, el = $('f-' + k);
      const typing = !strict && el === document.activeElement;   // 打到一半先不罵
      const ask = k === 'email' ? mailAsk(t) : '';   // 信箱不是這個版型的：藍字提醒，不擋下載
      const err = typing ? '' : bad.get(k) || '', warn = [ask && mailWhy(t, ask), k === 'color' && near, k === 'color' && pale, t.warn[k]].filter(Boolean).join('\n');
      m.textContent = err || warn; m.className = 'msg' + (err ? ' err' : warn ? ' warn' : '');
      m.closest('.field').classList.toggle('bad', !!err); el.setAttribute('aria-invalid', !!err);
    });
  }

  /* ───────── 上傳簽呈：一份一個分頁 ───────── */
  async function addSignoffs(files) {
    const pdfs = [...files].filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    const m = $('signoffMsg');
    if (!pdfs.length) { m.className = 'msg err'; m.textContent = '請選 PDF 檔'; return; }
    $('dropTxt').textContent = '讀簽呈中…';
    // 只有一份 → 填進目前這張；多份 → 目前這張是空的就先用它，其他各開一張
    let target = pdfs.length === 1 || isEmpty(tab()) ? tab() : null, first = null; const fails = [];
    for (const f of pdfs) {
      try {
        const j = await (await post('/extract', await f.arrayBuffer())).json();
        let t = target; target = null;
        if (!t || !tabs.includes(t)) { t = newTab(); tabs.push(t); }
        ALL.forEach((k) => { t.f[k] = String(j.fields[k] ?? ''); });
        t.signoff = f.name; t.mail = j.mail || ''; t.f.mail_ok = t.f.mail_back = ''; syncMail(t); if (isHex(t.f.color)) t.f.color = hexToCmyk(t.f.color); t.shot = null; t.slip = j.slip; t.note = j.note || ''; t.notes = j.warnings; first = first || t;
        draw(t);
      } catch (e) { fails.push(`${f.name} 讀不到：${e.message.replace(/^出錯：/, '').trim().split('\n').pop()}`); }
    }
    clearTimeout(timer); timer = 0;
    if (first) { cur = tabs.indexOf(first); strict = false; }
    syncUI(); renderTabs(); autosave();
    if (fails.length) { m.className = 'msg err'; m.textContent = [...tab().notes, ...fails].join('\n'); }
  }
  $('slipOpen').onclick = () => {   // 另開一頁看簽呈，方便對照
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(tab().slip.data), (c) => c.charCodeAt(0))], { type: 'application/pdf' }));
    open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const drop = $('drop');
  $('file').onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) addSignoffs(fs); };
  const isFile = (e) => [...e.dataTransfer.types].includes('Files');
  // 整頁都接得住，免得沒拖準、瀏覽器直接打開 PDF 把這頁蓋掉
  addEventListener('dragover', (e) => { if (isFile(e)) { e.preventDefault(); drop.classList.add('over'); } });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) drop.classList.remove('over'); });
  addEventListener('drop', (e) => { if (!isFile(e)) return; e.preventDefault(); drop.classList.remove('over'); addSignoffs(e.dataTransfer.files); });

  /* ───────── 出圖＋存檔 ───────── */
  function blocked(list) {   // 缺字、格式不對 → 跳到那張、標紅，不下載
    const t = list.find((x) => missing(x).length || invalid(x).length); if (!t) return false;
    if (t !== tab()) go(tabs.indexOf(t));
    strict = true; showMsgs();
    document.querySelector('.field.bad input, .field.bad button')?.focus();
    return true;
  }
  const bytesOf = async (url, body) => new Uint8Array(await (await post(url, JSON.stringify(body))).arrayBuffer());
  // 檔名：資料夾「王小明_Ming Wang」，檔案「20261226-王小明_Ming Wang」，PDF 尾巴加 _CMYK
  const person = (t) => [t.f.surname + t.f.given, t.f.en].map((x) => x.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean).join('_');
  function save(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const today = () => { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
  async function busy(btn, job) {
    if (btn.disabled) return;
    btn.disabled = true; $('sysMsg').textContent = '';
    try { await job(); const n = tabs.filter((t) => t.vc?.state === 'new').length; $('saveState').textContent = '已下載' + (n ? `，記得上傳 ${n} 份 vCard` : ''); }
    catch (e) { $('sysMsg').textContent = e.message; }
    finally { btn.disabled = false; }
  }
  $('dl').onclick = () => { const t = tab(); flush(); if (!blocked([t])) busy($('dl'), async () => { await t.job; save(new Blob([await bytesOf('/image', fieldsOf(t))], { type: 'image/jpeg' }), `${today()}-${person(t)}.jpg`); }); };
  $('saveFile').onclick = () => {
    if (blocked(tabs)) return;
    busy($('saveFile'), async () => {
      flush(); await Promise.all(tabs.map((t) => t.job));
      const files = [], used = new Set(), work = JSON.stringify(packAll()), day = today();
      for (const t of [...tabs]) {   // 一人一個子夾：PDF、JPG、vCard、簽呈擷取
        const f = fieldsOf(t), slip = t.slip, base = person(t);
        let n = base, i = 2; while (used.has(n)) n = `${base}-${i++}`;   // 同名的人加 -2
        used.add(n);
        const [pdf, jpg, v] = await Promise.all([bytesOf('/pdf', f), bytesOf('/image', f), post('/vcard', JSON.stringify({ fields: f })).then((r) => r.json())]);
        files.push({ name: `${n}/${day}-${n}_CMYK.pdf`, data: pdf }, { name: `${n}/${day}-${n}.jpg`, data: jpg });
        if (slip) files.push({ name: `${n}/${slip.name}`, data: Uint8Array.from(atob(slip.data), (c) => c.charCodeAt(0)) });
        if (v.name) files.push({ name: `${n}/${v.name}`, data: new TextEncoder().encode(v.text) });
      }
      files.push({ name: `${today()} 名片${EXT}`, data: new TextEncoder().encode(work) });
      save(makeZip(files), `${today()} 名片.zip`);
    });
  };

  // 簡易 zip（不壓縮；檔案很小，不用壓）
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u8) => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function makeZip(files) {
    const enc = new TextEncoder(), parts = [], central = []; let offset = 0;
    const d = new Date(), dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);   // 檔案日期（沒寫會變成 1979）
    for (const f of files) {
      const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034B50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
      h.setUint16(10, tm, true); h.setUint16(12, dt, true); h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true); h.setUint16(26, name.length, true);
      parts.push(h, name, f.data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014B50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(12, tm, true); c.setUint16(14, dt, true); c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true); c.setUint16(28, name.length, true);
      c.setUint32(42, offset, true); central.push(c, name);
      offset += 30 + name.length + size;
    }
    const cSize = central.reduce((s, x) => s + x.byteLength, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054B50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, cSize, true); e.setUint32(16, offset, true);
    return new Blob([...parts, ...central, e], { type: 'application/zip' });
  }
  async function textFromZip(file, ext) {
    const u8 = new Uint8Array(await file.arrayBuffer()), dv = new DataView(u8.buffer), dec = new TextDecoder();
    let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054B50) e--; if (e < 0) return null;
    let p = dv.getUint32(e + 16, true);
    for (let i = 0, n = dv.getUint16(e + 10, true); i < n; i++) {
      const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), off = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
      if (!name.toLowerCase().endsWith(ext) || name.includes('__MACOSX')) continue;
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = u8.subarray(start, start + size);
      if (method === 0) return dec.decode(raw);
      if (method === 8) return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    return null;
  }

  /* ───────── 製作檔＋瀏覽器自動暫存 ───────── */
  const packAll = () => ({ app: APP, v: 1, cur, tabs: tabs.map(({ f, signoff, slip, mail, note, notes }) => ({ f, signoff, slip, mail, note, notes })) });
  function unpackAll(o) {
    if (!o || o.app !== APP || !Array.isArray(o.tabs) || !o.tabs.length) return false;
    tabs = o.tabs.map((x) => Object.assign(newTab(x.f || {}), { old: !('mail_ok' in (x.f || {})), signoff: String(x.signoff || ''), mail: String(x.mail || ''), note: String(x.note || ''), slip: x.slip?.name && x.slip?.data ? { name: String(x.slip.name).replace(/[\\/]/g, ''), data: String(x.slip.data) } : null, notes: Array.isArray(x.notes) ? x.notes.map(String) : [] }));
    tabs.forEach((t) => { if (t.old) syncMail(t); delete t.old; });   // 以前存的檔只留了 @ 前面，補回簽呈的完整信箱
    cur = Math.min(Math.max(0, o.cur | 0), tabs.length - 1); return true;
  }
  function showAll() { clearTimeout(timer); timer = 0; strict = false; syncUI(); renderTabs(); tabs.forEach(draw); autosave(); }
  $('openFile').onclick = () => $('workFile').click();
  $('workFile').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const txt = /\.zip$/i.test(f.name) ? await textFromZip(f, EXT) : await f.text();
      if (!txt || !unpackAll(JSON.parse(txt))) throw 0;
      showAll();
    } catch (err) { alert('這個檔案打不開：請選「出圖＋存檔」下載的 zip 或 .svcard'); }
  };
  $('reset').onclick = () => {
    if (!confirm('清空頁面？目前做的都會不見（建議先「出圖＋存檔」）')) return;
    tabs = [newTab()]; cur = 0; showAll();
  };
  const DB = { name: APP, store: 'draft' };
  function idb(fn) {
    return new Promise((ok, no) => {
      const req = indexedDB.open(DB.name, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(DB.store);
      req.onerror = () => no(req.error);
      req.onsuccess = () => { const tx = req.result.transaction(DB.store, 'readwrite'); const r = fn(tx.objectStore(DB.store)); tx.oncomplete = () => ok(r && r.result); tx.onerror = () => no(tx.error); };
    });
  }
  let saveTimer = 0, ready = false;
  function autosave() {
    if (!ready) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => idb((s) => s.put(packAll(), 'last')).then(() => ($('saveState').textContent = '已自動暫存')).catch(() => {}), 600);
  }

  /* ───────── 右下角說明 ───────── */
  const hb = $('helpBtn'), hp = $('helpPop');
  const setHelp = (on) => { hp.hidden = !on; hb.setAttribute('aria-expanded', on); hb.classList.toggle('on', on); };
  hb.addEventListener('click', (e) => { e.stopPropagation(); setHelp(hp.hidden); });
  document.addEventListener('click', (e) => { if (!hp.hidden && !hp.contains(e.target)) setHelp(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setHelp(false); });

  /* ───────── 開站 ───────── */
  (async () => {
    try { unpackAll(await idb((s) => s.get('last'))); } catch (e) { /* 沒有暫存 */ }
    showAll(); ready = true;
  })();
})();
