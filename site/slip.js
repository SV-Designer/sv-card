/* slip.js — 讀簽呈 PDF → 欄位（全部在瀏覽器裡做，簽呈不會傳到任何地方）
   規則同本機版 server.py 和 sv-card 的 extract_signoff_fields.py，那邊改了這裡要一起改。 */
(() => {
  const nfkc = (s) => s.normalize('NFKC');
  const find = (re, s, i = 1) => { const m = s.match(re); return m ? m[i].trim() : null; };

  /* ───────── PDF → 一行一行的字（帶位置） ───────── */
  const here = document.currentScript?.src || location.href;
  let pdfjs = null, pdflib = null;
  async function tools() {   // 有上傳簽呈才下載這兩個工具
    try {
      if (!pdfjs) { const lib = await import(new URL('vendor/pdf.min.mjs', here).href); lib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', here).href; pdfjs = lib; }
      if (!pdflib) { await import(new URL('vendor/pdf-lib.min.js', here).href); pdflib = window.PDFLib; }
    } catch (e) { throw new Error('網路不穩，讀簽呈的工具沒載到，請再試一次'); }
  }
  async function read(bytes) {
    let page, doc;
    try { doc = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, verbosity: 0 }).promise; page = await doc.getPage(1); }
    catch (e) { throw new Error(e?.name === 'PasswordException' ? '這份 PDF 有密碼，打不開' : '這份 PDF 打不開，可能壞了'); }
    const [x0, y0, x1, y1] = page.view, items = (await page.getTextContent()).items
      .filter((i) => i.str?.trim() && i.transform[4] >= x0 - 1 && i.transform[4] <= x1 && i.transform[5] >= y0 && i.transform[5] <= y1)
      .map((i) => ({ x: i.transform[4], y: y1 - i.transform[5], end: i.transform[4] + i.width, size: Math.abs(i.transform[3]) || i.height, str: i.str.replace(/[\u2e80-\u2fdf\uf900-\ufaff]/g, nfkc) }));   // PDF 裡有些字存成部首碼（⽚），轉回正常字
    const rows = [];   // 同一行＝基線差 3pt 以內
    for (const i of items.sort((a, b) => a.y - b.y)) { const r = rows.at(-1); if (r && i.y - r.y <= 3) r.items.push(i); else rows.push({ y: i.y, items: [i] }); }
    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x); r.segs = []; let text = '', prev = null;   // segs＝同一格的字；隔很開就是下一格
      for (const i of r.items) {
        const gap = prev ? i.x - prev.end : 0;
        if (!prev || gap > i.size) r.segs.push({ x: i.x, y: r.y, size: i.size, text: i.str }); else r.segs.at(-1).text += (gap > i.size * .2 ? ' ' : '') + i.str;
        text += (prev && gap > i.size * .2 ? ' ' : '') + i.str; prev = i;
      }
      r.text = text.replace(/[ \t\u00a0]+/g, ' ').trim();
    }
    return { doc, page, rows, segs: rows.flatMap((r) => r.segs), text: nfkc(rows.map((r) => r.text).join('\n')) };
  }

  /* ───────── 字 → 簽呈每一格 ───────── */
  const COMPOUND = '歐陽 上官 司徒 諸葛 慕容 皇甫 司馬 東方 夏侯 南宮 令狐 宇文 長孫 軒轅 鍾離 尉遲 鮮于 公孫'.split(' ');
  function parseSlip(text) {
    const o = {};
    o.form_no = find(/表單號[ \t]*[:：][ \t]*(\d+)/, text);
    o.applicant_name = find(/申請人[ \t]*[:：][ \t]*[^/\s]+\/(\S+?)(?:\s|$)/, text);
    o.card_name_raw = find(/名片上的姓名[ \t]+(\S+?)[ \t]+公司/, text);
    const cn = o.card_name_cn = o.card_name_raw ? o.card_name_raw.replace(/[（(]\d+[）)]/g, '').trim() : null;   // 後面的員編拿掉
    const two = cn && cn.length >= 3 && COMPOUND.includes(cn.slice(0, 2)) ? 2 : 1;
    o.surname_cn = cn && cn.slice(0, two); o.given_cn = cn && cn.slice(two);
    const m = text.match(/名片上的英文名[ \t]+(.+?)[ \t]+名片上的職稱[ \t]+(.+)/);
    o.english_name_full = m ? m[1].trim() : null; o.title = m ? m[2].trim() : null;
    o.email = find(/名片上的郵件地址[ \t]+(\S+@\S+)/, text);
    const t = text.match(/名片上的室內分機[ \t]+(.*?)名片上的個人手機號碼[ \t]*([^\n]*)/);
    o.office_ext = (t && t[1].trim()) || null; o.mobile = (t && t[2].trim()) || null;
    o.template_type = find(/名片版型[ \t]+(.+?)(?:\n|$)/, text);
    o.other_requests = find(/.*其他需求\s*(.*?)\s*所屬地區/s, text) || '';
    return o;
  }
  const is = (s, name) => nfkc(s.text).trim() === name;
  function companyOnSlip(rows) {   // 「公司」那格右邊的字
    for (const r of rows) { const i = r.segs.findIndex((s) => is(s, '公司')); if (i >= 0) return nfkc(r.segs[i + 1]?.text || '').trim(); }
    return '';
  }
  function noteOnSlip(rows, plain) {   // 「其他需求」原文，連空行、全形標點都照簽呈；跟讀到的字對不上就用讀到的
    const segs = rows.flatMap((r) => r.segs), top = segs.filter((s) => is(s, '其他需求')).at(-1), end = segs.filter((s) => is(s, '所屬地區')).at(-1);
    if (!top || !end) return plain;
    const lines = rows.filter((r) => r.y > top.y - 3 && r.y < end.y - 3).map((r) => { const s = r.segs.filter((x) => !is(x, '其他需求')); return { y: r.y, size: s[0]?.size, text: s.map((x) => x.text).join(' ').trimEnd() }; }).filter((l) => l.text.trim());
    const out = lines.map((l, n) => (n ? '\n'.repeat(Math.max(1, Math.round((l.y - lines[n - 1].y) / (l.size * 1.66)))) : '') + l.text).join('');   // 行距約字級的 1.66 倍，多出來的就是空行
    const same = (s) => nfkc(s).replace(/\s/g, '');
    return same(out) === same(plain) ? out : plain;
  }

  /* ───────── 各種特殊情況 ───────── */
  const VER_OF = { TW街聲: 'tw', 中子BVI: 'bvi', 台灣中子: 'taiwan', 經典復刻款BVI: 'classic' };
  function normMobile(raw, ask = '') {   // 台灣手機 → 9XX-XXX-XXX；不是 → 空白，交給人看。後面的括號照留，備註裡同一支號碼後面有寫也算
    let [no, note] = Card.splitMobile(raw || ''); const m = no.replace(/\D/g, '').match(/^(?:8860?|0)(9\d{8})$/); if (!m) return '';
    if (!note) for (const h of ask.matchAll(/([+\d][\d \-]{7,}\d)[ ]*[(（]([^()（）\n]{1,30})[)）]/g)) if (h[1].replace(/\D/g, '').endsWith(m[1])) { note = h[2].trim(); break; }
    return `${m[1].slice(0, 3)}-${m[1].slice(3, 6)}-${m[1].slice(6)}` + (note ? ` (${note})` : '');
  }
  function companyOf(ver, slip) {
    const c = slip.replace(/ /g, '');
    if (ver === 'classic' && c.includes('台灣中子')) return '台灣中子創新股份有限公司';
    if (['bvi', 'classic'].includes(ver) && !c.includes('台灣')) return c.includes('中子文化') ? '中子文化股份有限公司' : c.includes('中子創新') ? '中子創新有限公司' : '';
    return '';
  }
  const HUE = '紅|橘|橙|黃|綠|青|藍|靛|紫|粉|棕|褐|灰|黑|白|米|金|銀';
  const SURNAME = '陳林黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴周徐蘇葉莊呂江何蕭羅高潘簡朱鍾彭游詹胡施沈余趙盧梁顏柯翁魏孫戴范方宋鄧杜傅侯曹薛丁卓馬阮董唐溫藍蔣石古紀姚連馮歐程湯田康姜汪白鄒尤巫鐘涂龔嚴韓黎袁金童陸夏柳邵';
  // 整行只寫顏色名也算：「…色」結尾、或最多幾個字＋顏色字（霧霾藍）；像人名的（陳美紅）不算
  const BARE = new RegExp(`^(?:[\\u4e00-\\u9fffA-Za-z ]{1,8}色系?|(?![${SURNAME}][\\u4e00-\\u9fff]{1,2}$)[\\u4e00-\\u9fffA-Za-z ]{0,8}(?:${HUE})|(?:深|淺|淡|暗|亮)[\\u4e00-\\u9fff]{0,2}(?:${HUE})|(?:奶茶|咖啡|卡其|焦糖|珊瑚|橄欖|芥末|酒紅|天藍)|(?:(?:dark|light|deep|pale|forest|navy|sky|royal|olive|dusty|warm|cool)\\s+)+(?:green|blue|red|yellow|orange|purple|pink|brown|gr[ae]y)|navy|beige|burgundy|teal|khaki|ivory|maroon)$`, 'i');
  const NOT_COLOR = /角色|特色|各色|彩色|黑白|單色|原色|出色|字|logo|標誌|圖示|QR/i;
  function colorAsk(ask) {   // 備註有沒有要改底色 → [寫顏色的那幾行, 色碼]；只有描述 → 色碼空白
    let code = ''; const hits = [];
    for (let ln of nfkc(ask).split('\n')) {
      ln = ln.trim();
      if (/(不用|不必|不需要?|無需|不要|免)再?(改|換|調|動)[^,。;\n]{0,3}[底色]|(底色|顏色|背景色?)[^,。;]{0,4}(維持|照舊|沿用|預設|不變|不改|不用改|不動)|(維持|沿用)[^,。;]{0,4}(底色|顏色)/.test(ln)) continue;
      const cmyk = ln.match(/C\s*[:=]?\s*(\d{1,3})\D{0,4}M\s*[:=]?\s*(\d{1,3})\D{0,4}Y\s*[:=]?\s*(\d{1,3})\D{0,4}K\s*[:=]?\s*(\d{1,3})/i) || ln.match(/CMYK\D{0,4}(\d{1,3})\D{1,3}(\d{1,3})\D{1,3}(\d{1,3})\D{1,3}(\d{1,3})/i);
      const rgb = ln.match(/RGB\D{0,4}(\d{1,3})\D{1,3}(\d{1,3})\D{1,3}(\d{1,3})/i);
      let hex = ln.match(/#\s*([0-9a-f]{6})(?![0-9a-z])/i)?.[1];
      if (!hex && new RegExp(`色|${HUE}`).test(ln)) { const b = ln.match(/(?<![0-9a-z])([0-9a-f]{6})(?![0-9a-z])/i)?.[1]; if (b && ((/[a-f]/i.test(b) && /\d/.test(b)) || ln.includes('色'))) hex = b; }   // 沒寫 # 的色碼；全是數字的可能是編號，要有「色」字才算
      let one = '';
      if (cmyk && Math.max(...cmyk.slice(1).map(Number)) <= 100) one = cmyk.slice(1).map((v, i) => 'CMYK'[i] + +v).join(' ');
      else if (hex) one = '#' + hex.toLowerCase();
      else if (rgb && Math.max(...rgb.slice(1).map(Number)) <= 255) one = '#' + rgb.slice(1).map((v) => (+v).toString(16).padStart(2, '0')).join('');
      const base = /底色|背景|底板|卡片[^,。;]{0,4}色|名片[^,。;]{0,6}(色|改成|換成)|改色|換色|配色|顏色|色系|色碼|色號|Pantone|PMS/i.test(ln);
      const other = /(字|logo|標誌|圖示|線條?|QR)[^,。;]{0,4}(色|改|換)/i.test(ln) && !/底色|背景|底板/.test(ln);   // 講的是字或 Logo
      if ((BARE.test(ln.replace(/^[ .。!！\-•・#]+|[ .。!！\-•・#]+$/g, '')) && !NOT_COLOR.test(ln)) || ((base || one) && !other)) { hits.push(ln); code = code || one; }
    }
    return [hits.join('\n'), code];
  }
  // 存好的顏色（要跟 app.js 的 SW 一致）；其他描述只用來先估一個相近色給人調，不是標準色
  const NEAR = [['草綠', [75, 2, 100, 8]], ['森林綠|森林|forest', [85, 40, 90, 40]],
    ['墨綠', [80, 45, 75, 60]], ['橄欖|軍綠|olive', [40, 30, 85, 50]], ['薄荷|tiffany', [60, 0, 35, 5]], ['藍綠|湖水|湖綠|孔雀|teal', [80, 20, 40, 20]], ['海軍|navy|藏青', [100, 80, 20, 50]],
    ['天藍|天空|水藍|sky', [60, 15, 0, 5]], ['寶藍|寶石藍|royal', [95, 70, 0, 10]], ['酒紅|勃根地|burgundy|maroon', [25, 95, 70, 50]], ['磚紅', [10, 75, 75, 25]], ['珊瑚|鮭魚', [0, 60, 50, 5]], ['粉紅|pink', [0, 50, 25, 5]],
    ['奶茶', [10, 25, 35, 25]], ['焦糖', [0, 45, 75, 20]], ['咖啡', [35, 60, 75, 55]], ['大地|卡其|khaki', [15, 25, 50, 30]], ['芥末', [5, 30, 90, 20]], ['香檳', [5, 15, 35, 20]], ['米白|象牙|ivory', [0, 2, 8, 5]], ['米|杏|beige', [0, 7, 23, 30]]];
  const HEAD = { '紅|red': [0, 90, 80, 5], '橘|橙|orange': [0, 60, 90, 0], '黃|yellow': [0, 25, 85, 10], '綠|green': [75, 0, 70, 25], 青: [70, 10, 35, 15], '藍|blue': [85, 45, 0, 10], 靛: [95, 80, 0, 30], '紫|purple': [45, 60, 0, 20],
    粉: [0, 50, 25, 5], '棕|褐|brown': [20, 50, 65, 45], '灰|gray|grey': [0, 0, 0, 50], 黑: [0, 0, 0, 100], 白: [0, 0, 3, 3], 金: [10, 30, 75, 20], 銀: [0, 0, 0, 35] };
  function nearColor(text) {   // 看不出是什麼顏色 → 空白，讓人自己選
    const eq = (a, b) => a.join() === b.join();
    let v = NEAR.find(([k]) => new RegExp(k, 'i').test(text))?.[1], rest = text;
    if (!v || (eq(v, NEAR.at(-1)[1]) && new RegExp(`米[^,。]{0,2}(?:${HUE})`).test(text))) {
      const found = Object.entries(HEAD).flatMap(([k, c]) => [...text.matchAll(new RegExp(k, 'gi'))].map((m) => [m.index, c])); if (!found.length) return '';
      const [at, head] = found.reduce((a, b) => (b[0] > a[0] ? b : a)); v = head; rest = text.slice(0, at);   // 「灰藍」是藍、「藍灰」是灰：看最後一個
      const two = found.filter(([i, c]) => i < at && !eq(c, head) && !eq(c, HEAD.粉) && !eq(c, HEAD['灰|gray|grey'])).sort((a, b) => a[0] - b[0]).at(-1);
      if (two) v = v.map((a, i) => a * .65 + two[1][i] * .35);   // 橘紅、藍灰：摻一點前面那個顏色
    }
    let [c, m, y, k] = v;
    if (/淺|淡|亮|粉(?!紅)|light|pale/i.test(rest) && !eq(v, HEAD.粉)) { c *= .6; m *= .6; y *= .6; k *= .5; }
    if (/霧|莫蘭迪|灰|奶油|dusty/i.test(rest) && !text.slice(rest.length).includes('灰')) { c *= .65; m *= .65; y *= .65; k += 20; }
    if (/深|暗|墨(?!綠)|dark|deep/i.test(rest)) k += (100 - k) * .35;
    return [c, m, y, k].map((n, i) => 'CMYK'[i] + Math.min(100, n % 1 === .5 ? 2 * Math.round(n / 2) : Math.round(n))).join(' ');
  }
  function nameInNote(ask, en, name) {   // 幫別人申請時，本人常寫在備註：「中文名＋同一個英文名」
    if (!en.trim()) return '';
    const m = ask.match(new RegExp('(?:^|[^\\u4e00-\\u9fff])([\\u4e00-\\u9fff]{2,4})[ \\t　/,，]*' + en.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'i'));
    return m && m[1] !== name ? m[1] : '';
  }
  function splitName(name) { const n = [...name].length === 4 || /^(歐陽|司馬|上官|諸葛|司徒|夏侯|范姜|張簡)/.test(name) ? 2 : 1; return [name.slice(0, n), name.slice(n)]; }

  function toFields(f, slipCompany) {
    const tips = [], rawVer = f.template_type || '', ver = VER_OF[rawVer.replace(/ /g, '')] || '', ask = (f.other_requests || '').trim();
    const o = { ver, company: companyOf(ver, slipCompany), surname: f.surname_cn || '', given: f.given_cn || '', en: f.english_name_full || '', title: f.title || '', title_en: '', color: '', palette: '', color_auto: '',
      no_qr: /(不用|不要|不放|不需要?|無需|免|拿掉|移除|隱藏)[^,，。;；\n]{0,4}QR|QR\s*(code)?[^,，。;；\n]{0,3}(不用|不要|不放|拿掉|移除|隱藏)/i.test(ask) ? '1' : '',
      alt_name: '', proxy: '', ext: (f.office_ext || '').replace(/[#\s]/g, ''), mobile: normMobile(f.mobile, ask), email: (f.email || '').split('@')[0] };
    if (!f.form_no && !f.card_name_raw && !f.email && !f.template_type) {
      o.palette = 'unread';   // 備註也讀不到，讓人自己說有沒有要改底色
      return [o, ['⚠️ 這份簽呈的字讀不出來（中子的簽呈常這樣，字被存成圖片）。請點「完整簽呈在此」對照，自己選版型和填字']];
    }
    const name = o.surname + o.given, applicant = (f.applicant_name || '').split('/')[0].trim(), other = nameInNote(ask, o.en, name);
    if (other && name === applicant) { [o.surname, o.given] = splitName(other); o.proxy = `${applicant}>${other}`; }   // 幫別人送的簽呈 → 直接換成本人
    else if (other) o.alt_name = other;
    else if (name === applicant && /(幫|代|替)[^,，。;；\n]{0,12}申請/.test(ask)) tips.push('⚠️ 備註看起來是幫別人申請，但姓名欄寫的是申請人自己，請確認名片要顯示誰');
    if (!rawVer) tips.push('⚠️ 簽呈上讀不到名片版型，請自己選');
    else if (!ver) tips.push(`⚠️ 簽呈的版型是「${rawVer}」，還沒有這個模板，不能出圖。要改做別的版型，請在下面自己選`);
    if (['bvi', 'classic'].includes(o.ver) && !o.company) tips.push(slipCompany ? `⚠️ 簽呈的公司是「${slipCompany}」，對不出名片要顯示哪一家，請自己選` : '⚠️ 簽呈上讀不到公司，請自己選');
    if (f.mobile && !o.mobile) tips.push(`⚠️ 簽呈手機是「${f.mobile}」，不是台灣手機格式，沒有自動填，請自己確認`);
    if (ask) { const [want, code] = colorAsk(ask); if (want) { o.palette = want; o.color = code || nearColor(want); o.color_auto = code ? '' : o.color; } }
    if (/[\u4e00-\u9fff]/.test(o.en)) tips.push('英文名含暱稱，確認無誤即可');
    if (/[（(][^）)]*[A-Za-z]{2,}[^）)]*[）)]/.test(o.title)) tips.push('⚠️ 職稱中英文都寫了，請在下面職稱欄選要顯示哪個');
    if (f.applicant_name && f.card_name_cn && !o.alt_name && !o.proxy && applicant !== f.card_name_cn) tips.push('⚠️ 名片姓名跟申請人不一樣，請確認是不是幫別人申請');
    return [o, tips];
  }

  /* ───────── 簽呈擷取：標題到表格底線，不含「表單註釋」以下 ───────── */
  async function tableBottom(page, limit) {   // 註釋上面最低的那條長線（離上緣的距離）
    const { fnArray: fn, argsArray: args } = await page.getOperatorList(), O = pdfjs.OPS, top = page.view[3], stack = []; let m = [1, 0, 0, 1, 0, 0], best = 0;
    const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    fn.forEach((op, i) => {
      if (op === O.save) stack.push(m); else if (op === O.restore) m = stack.pop() || m; else if (op === O.transform) m = mul(m, args[i]);
      else if (op === O.paintFormXObjectBegin) { stack.push(m); if (args[i][0]) m = mul(m, args[i][0]); } else if (op === O.paintFormXObjectEnd) m = stack.pop() || m;
      else if (op === O.constructPath && ![O.clip, O.eoClip, O.endPath].includes(fn[i + 1])) {   // 只拿來裁切的不算
        const [x0, x1, y0, y1] = args[i][2], c = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], top - (m[1] * x + m[3] * y + m[5])]);
        const w = Math.max(...c.map((p) => p[0])) - Math.min(...c.map((p) => p[0])), low = Math.max(...c.map((p) => p[1]));
        if (w > 100 && low <= limit) best = Math.max(best, low);
      }
    });
    return best;
  }
  async function crop(bytes, page, segs) {
    const { PDFDocument } = pdflib, out = await PDFDocument.create(), src = await PDFDocument.load(bytes, { updateMetadata: false }), [x0, y0, x1, y1] = page.view;
    const note = segs.filter((s) => nfkc(s.text).includes('表單註釋')); let box = { left: x0, bottom: y0, right: x1, top: y1 };   // 找不到界線（字是圖片）→ 整頁留著
    if (note.length) {
      const limit = Math.min(...note.map((s) => s.y - s.size)), line = await tableBottom(page, limit), bottom = line ? Math.min(line + 7, limit - 1) : limit - 1;
      box = { left: x0 + 3, bottom: y1 - bottom, right: x1 - 7, top: y1 - 3 };
    }
    const pic = await out.embedPage(src.getPage(0), box); out.addPage([pic.width, pic.height]).drawPage(pic, { x: 0, y: 0 });
    const u8 = await out.save(); let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768));
    return btoa(s);
  }

  async function extract(buffer) {
    const bytes = new Uint8Array(buffer);
    if (!new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF')) throw new Error('這不是 PDF 檔');
    await tools();
    const { doc, page, rows, segs, text } = await read(bytes), f = parseSlip(text), [fields, warnings] = toFields(f, companyOnSlip(rows));
    let slip = null;
    try { slip = { name: `簽呈編號-${f.form_no || '未知'}.pdf`, data: await crop(bytes, page, segs) }; }
    catch (e) { warnings.push('⚠️ 簽呈擷取失敗，出圖不會有「簽呈編號」那份 PDF'); }
    doc.destroy();
    return { fields, warnings, slip, mail: f.email || '', note: noteOnSlip(rows, f.other_requests) };
  }
  window.Slip = { extract, toFields, colorAsk, nearColor, use: (js, lib) => { pdfjs = js; pdflib = lib; } };
})();
