/* api.js — 畫面（app.js）要東西時來這裡拿：預覽圖、PDF、JPG、vCard、讀簽呈。全部在這個瀏覽器裡算，不連後端。 */
(() => {
  const JPG_WIDTH = 1500, VIEW_PPI = 300;   // 交件 JPG 寬（px）；預覽圖解析度（分頁縮圖的裁切位置照這個算，見 app.js 的 drawThumb）
  const json = (o) => new Response(JSON.stringify(o));
  const jpg = (cv) => new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('圖片存不出來'))), 'image/jpeg', 1));   // 品質 1：文字邊緣才不會有雜色
  window.cardApi = async (url, body) => {
    if (url === '/extract') return json(await Slip.extract(body));
    const q = JSON.parse(body), d = Card.cardData(url === '/vcard' ? q.fields : q);
    if (url === '/vcard') return json({ name: d.vcf, text: Card.vcard(d), qr: d.qr, state: 'new' });
    const card = await Card.compose(d);
    if (url === '/preview') return json({ img: (await Card.paint(card, Math.ceil(card.w * VIEW_PPI / 72))).toDataURL('image/png'), warn: await Card.tooLong(d) });
    if (url === '/image') return new Response(await jpg(await Card.paint(card, JPG_WIDTH)));
    if (url === '/pdf') return new Response(await Card.pdf(card));
    throw new Error('沒有這個功能：' + url);
  };
})();
