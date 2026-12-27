# SV Card

https://sv-designer.github.io/sv-card/ （瀏覽器打開即用，建議 Chrome）

街聲名片出圖網站：上傳簽呈 PDF 或手動填寫，下載印刷用的 CMYK PDF（文字已轉外框）、JPG 和 vCard。

- 全部在瀏覽器裡處理，簽呈和名片資料不會傳出去。
- vCard 下載後記得上傳至 Transmit，名片上的 QR code 才掃得到。

## 使用的開源專案

字型外框取自 Noto Sans TC／SC、Noto Sans CJK TC、Questrial、FakePearl（SIL OFL 1.1）與 Rounded Mgen+（Apache 2.0），只留外框、不是可安裝的字型；讀 PDF 用 [PDF.js](https://github.com/mozilla/pdf.js)（Apache 2.0）、[pdf-lib](https://github.com/Hopding/pdf-lib)（MIT）；QR code 用 [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)（MIT）。網站圖示改自 [Lucide](https://github.com/lucide-icons/lucide)（ISC）。授權全文在 `licenses/`。
