# sv-card

StreetVoice 街聲名片自動化製作。

兩種用法：

- **網站**：https://sv-designer.github.io/sv-card/ ，上傳簽呈就能下載名片，不用安裝。vCard 要自己上傳至 Transmit。
- **Claude Code skill**：說「做名片」並附上簽呈 PDF，Claude 會用同一個網站出圖、存好檔，再幫你上傳 vCard。

產出：送印用的 CMYK PDF（字已轉外框）、JPG 預覽、vCard、簽呈備份、可再修改的製作檔。

---

# 🐷 懶人包

> 安裝skill前，請先部屬好您的Claude code。


## 1. 首次安裝步驟

**將此頁 URL 貼給 Claude Code 說「幫我安裝這個 skill」。**

Claude 會自動照進階區的步驟跑完整套，過程中只會跟你確認 1-2 次（重啟 Claude Code 那一步）。

> 🔗 URL：https://github.com/SV-Designer/sv-card

完整系統需求清單見下方「進階 → 系統需求」，最低是 **macOS + Node.js + Claude Code**。Illustrator 是選裝，要走「用 Illustrator 做」才需要。


## 2. 怎麼用？

**在 Claude Code 說「做名片」，並將簽呈 PDF 拖進對話框。**

> Claude 會讀取簽呈自動判斷版型，若遇特殊案例會停下來問你。

Claude 會自動：
1. 從簽呈 PDF 萃取你的個人資料
2. 在背景開名片網站，匯入簽呈
3. 出圖，存進你的名片資料夾
4. 停下來問你「**請確認資訊無誤**」← ‼️唯一需要手動的地方‼️
5. 你確認 OK 後，上傳 vCard 到 server（有同名檔會先問你）

想自己調？開網站按「匯入舊檔」，選資料夾裡的 `.svcard`。
要 `.ai` 檔？說「用 Illustrator 做」，會走原本的 Illustrator 流程。

完成後交付檔會放在 `~/Documents/名片/SV/{你的中文名}_{英文名}/`（路徑可改，見下方「設定覆寫」）。



## 3. 問題排解

| 狀況 | 怎麼處理 |
|---|---|
| 安裝過程卡住 | 直接告訴 Claude 卡在哪一步，它會自己處理 |
| 出現「找不到背景用的瀏覽器」或「找不到 playwright-core」 | 在終端機跑一次 `npx -y playwright install chromium` |
| （用 Illustrator 做時）Illustrator 沒開起來 | 第一次跑時 Claude 會說「好的，準備開始！請完全關閉 illustrator (⌘Q)」，先把 Illustrator 關掉（⌘Q）再重觸發 |
| 簽呈 PDF 資料萃取錯了 | 直接告訴 Claude「職稱應該是 XXX」，它會重做 |
| 想換名片存放路徑 | 編輯 `~/.config/sv-card/env`，改 `SV_OUTPUT_BASE="你的新路徑"` |
| 讀簽呈時出現 `No module named 'pdfplumber'` | 通常是 Homebrew 升級了 Python、套件沒跟過去。腳本會自動改找裝齊套件的 Python（含 macOS 內建 `/usr/bin/python3`）；都找不到時跟 Claude 說「幫我補裝 sv-card 的 Python 套件」，或在 `~/.config/sv-card/env` 加 `SV_PYTHON="/你的/python3"` 指定 |
| 想找以前做過的名片 | 都在 `~/Documents/名片/SV/`（或你自己設的路徑）內，依中文姓名分資料夾 |

如 Claude 無法正常運作，請截圖 slack 洽產品工程部。

---

# 🔧 進階 / 內部細節

> 以下是給「協助安裝的 Claude」「想了解內部」「需要 debug」的人看的。日常使用者不用看這段。

## 給協助安裝的 Claude

如果使用者把這個連結傳給你並要求協助安裝，請依下列步驟操作。**全程主動進行，僅在標註 ⏸ 的地方停下來與使用者確認。**

### 前置確認 ⏸
跟使用者確認他符合以下系統需求（任一不符就先停下來告知使用者）：
- macOS
- Node.js 18 以上（`node --version` 確認），並跑過一次 `npx -y playwright install chromium`
- （選裝）Adobe Illustrator CC 2024 以上：要走「用 Illustrator 做」才需要
- Claude Code **v2.1.310 以上**（`claude --version` 確認；SKILL.md 用了 `${CLAUDE_SKILL_DIR}` 路徑變數，這是實測可用的版本，更舊版未驗證）
- 已安裝 `uv`（Python 套件管理器）— `command -v uv` 確認；沒裝可建議 `brew install uv`

### 安裝步驟（idempotent，可重複跑）

1. **clone repo**（預設位置 `~/Projects/sv-card`，可依使用者偏好調整）
   ```bash
   git clone https://github.com/SV-Designer/sv-card.git ~/Projects/sv-card
   ```

2. **🔐 授權驗證 ⏸**：跑 install.sh 前，跟使用者明確徵詢授權：
   > 「我即將安裝 sv-card skill，這會：
   > 1. clone illustrator-mcp-server 到 `~/mcp-servers/`
   > 2. 修改你的 `~/.claude.json`（加 MCP server 設定，會先備份）
   > 3. 修改你的 `~/.claude/settings.json`（加 sv-card 相關 allow 規則，會先備份）
   > 4. 在 `~/.claude/skills/sv-card/` 建 symlink（或你指定的專案資料夾，見 step 3）、寫 `~/.config/sv-card/env`
   >
   > 是否授權？」

   收到授權後才繼續 step 3。**這是整個安裝流程唯一需要使用者明確點頭的關卡。**

3. **跑 install.sh**（會自動串接 setup-mcp.sh）
   ```bash
   bash ~/Projects/sv-card/install.sh --yes
   ```
   `--yes` 模式會使用預設值（輸出 `~/Documents/名片/SV`、模板用 repo 內附範例、`SV_OUTPUT_CONFIRMED=0` 留待首次製作時引導確認）。

   **裝在哪**（預設全域，多數人用預設即可）：

   | 裝法 | 指令 | 效果 |
   |---|---|---|
   | 全域（預設） | `bash ~/Projects/sv-card/install.sh --yes` | 任何資料夾開 Claude Code 都叫得到 |
   | 專案限定 | `bash ~/Projects/sv-card/install.sh --yes --skill-dir <專案資料夾>/.claude/skills/sv-card` | 只有從 `<專案資料夾>` 底下開 Claude Code 才叫得到 |

   權限白名單會依實際安裝位置寫入，不用手改。

4. **install.sh 內部會做的事**（你不需手動拆解，但需要時可知道）：
   - 檢查 Node.js 和背景用的瀏覽器（缺了只提醒）/ Adobe Illustrator（選裝）/ python3 / `qrcode` 套件（缺 qrcode 會自動 pip install）
   - 自動跑 `scripts/setup-mcp.sh`：clone `spencerhhubert/illustrator-mcp-server` 到 `~/mcp-servers/`、套 sv-card patch（去掉 Claude activate + 加 600s timeout）、寫入 `~/.claude.json` 的 `mcpServers.illustrator`（會先備份 `.bak`）
   - 在 skill 資料夾（預設 `~/.claude/skills/sv-card/`）建 symlink（SKILL.md / scripts / templates / docs）→ 指回 repo
   - 寫使用者偏好到 `~/.config/sv-card/env`（含 `SV_OUTPUT_CONFIRMED` marker）
   - 寫入 `~/.claude/settings.json` 的 `permissions.allow`：加 sv-card 相關 Bash + `mcp__illustrator__run` 規則，日常做名片不會再被 prompt 中斷

5. **驗證 ⏸**：跟使用者說「**請重啟 Claude Code，然後跟我說一聲**」
   - **MCP server** 必須重啟 Claude Code 才會載入
   - **`~/.claude/settings.json` 的 allow 清單**也是 session 啟動時讀一次，重啟才會生效（否則安裝完當下不會 reload，做名片每個 Bash 還是會 prompt）

6. **重啟後再驗證**（只有要用 Illustrator 流程才需要）：請使用者跟你說「`mcp__illustrator__run` 工具存在嗎？」你可用 ToolSearch 確認。沒有的話，可能是 `~/.claude.json` 寫入位置不對（user-level vs project-level），改寫入 project-level 看看

7. **完成**：告訴使用者「現在可以對 Claude Code 說『做名片』+ 附簽呈 PDF 就會觸發了（Claude 會讀簽呈自動判斷版型）。首次製作時會引導確認名片存放位置。**第一次叫用會跳一個『Use skill?』確認框，選 don't ask again，之後就不會再問。**」

### 常見錯誤 & 修法

| 症狀 | 原因 | 修法 |
|---|---|---|
| `setup-mcp.sh` 報 `uv: command not found` | 缺 uv | `brew install uv`，再重跑 |
| `git apply --check` 失敗 | server.py 已被別人改過 | 看 `scripts/mcp-patches/illustrator-mcp-server.patch` 手動 merge |
| 重啟後 Claude 仍看不到工具 | settings 寫到 project-level 而非 user-level | 直接 grep `~/.claude.json` 看 `mcpServers.illustrator` 是否在頂層 |
| 模板 `.ai` 缺失 | repo 內 templates/ 沒抓到 | 確認 `~/.claude/skills/sv-card/templates/20260930-名片模版_TW 街聲.ai` symlink 沒斷 |
| 首次 upload-vcard 跳 Keychain 對話框 | 正常 — macOS 第一次 access keychain 會問 | 按 "Always Allow" |

## 結構

```
sv-card/
├── install.sh           主安裝腳本
├── site/                名片網站的原始檔（推上 main 會自動上線）
├── scripts/
│   ├── setup-mcp.sh     副安裝腳本（裝 illustrator-mcp-server）
│   ├── mcp-patches/     對 mcp-server 的修改 patch
│   ├── card_helper.sh   Bash 操作合集（site / init / artifacts / finalize / upload-vcard）
│   ├── site_card.cjs    在背景開網站自動出圖（預設流程）
│   ├── make_card_artifacts.py    vCard + QR + 預處理
│   ├── replace_fields.jsx        ExtendScript：替換 7 個 PH_* 欄位
│   ├── place_qr.jsx              ExtendScript：QR 置入 + CMYK 染色
│   └── finalize.jsx              ExtendScript：GATE 後合併收尾
├── templates/           Illustrator 模板（假名範例 20260930-名片模版_TW 街聲.ai）
├── SKILL.md             Claude Code skill 入口
├── docs/site-flow.md    預設流程：用網站做
└── docs/SOP.md          Illustrator 流程的完整 SOP 與已知問題
```

## 系統需求

- macOS（流程使用 `osascript`、`sips`、`open -a`）
- Node.js 18 以上＋Playwright 的 Chromium（預設流程出圖用）
- （選裝）Adobe Illustrator CC 2024 以上，建議 2026（「用 Illustrator 做」才需要）
- Python 3.9+
- [`uv`](https://docs.astral.sh/uv/) — `brew install uv`
- Claude Code v2.0+
- Transmit 5+（用於 vCard 上傳；favorite 名為 `Streetvoice`，可由 `SV_TRANSMIT_FAVORITE` env 覆寫）

`qrcode` Python 套件與 `illustrator-mcp-server` 會由 install.sh 自動處理。

## 設定覆寫

`~/.config/sv-card/env` 範例：

```bash
SV_OUTPUT_BASE="$HOME/Documents/名片"   # v0.14.0+：名片根目錄；TW 版自動接 /SV，中子各版接 /中子 等子夾
SV_TEMPLATE="$HOME/.claude/skills/sv-card/templates/20260930-名片模版_TW 街聲.ai"
SV_TRANSMIT_FAVORITE="Streetvoice"
SV_TRANSMIT_REMOTE_DIR="/vcard"
```

`card_helper.sh` 啟動時會 source 此檔；環境變數覆寫優先。

## 產出位置

`$SV_OUTPUT_BASE/SV/{中文姓名}_{英文名}/`（TW 街聲版，v0.14.0+ 根目錄下 `SV` 子夾；中子各版在 `中子`／`中子文化`／`台灣中子`），不在本 repo：

| 檔案 | 用途 |
|---|---|
| `{YYYYMMDD}-{中文名}_{英文名}_CMYK.pdf` | 送印（字已轉外框） |
| `{YYYYMMDD}-{中文名}_{英文名}.jpg` | 預覽，寬 1500px |
| `{無空格英文名}.vcf` | vCard（只有 TW 街聲；你確認後上傳到 `drive.streetvoice.com/vcard/`） |
| `簽呈編號-{表單號}.pdf` | 簽呈備份 |
| `{YYYYMMDD}-{中文名}_{英文名}.svcard` | 製作檔，匯入網站可以再改 |

「用 Illustrator 做」時改產出這些（英文名有暱稱時，資料夾名稱會去掉暱稱，跟網站流程可能分成兩夾）：

| 檔案 | 用途 |
|---|---|
| `{YYYYMMDD}-{中文名}_{英文名}.ai` | 原檔（可編輯） |
| `OL-{YYYYMMDD}-{中文名}_{英文名}.ai` | OL CS6（送印） |
| `{YYYYMMDD}-{中文名}_{英文名}.jpg` | 預覽 2000×780 |
| `{無空格英文名}.vcf` | vCard（已自動上傳到 `drive.streetvoice.com/vcard/`） |
| `QR Code.svg` | QR 原檔 |

## 文件

- 執行手冊（精簡）：[`SKILL.md`](SKILL.md)
- 預設流程：[`docs/site-flow.md`](docs/site-flow.md)
- 完整 SOP（含已知問題深度說明）：[`docs/SOP.md`](docs/SOP.md)
- 變更紀錄：[`CHANGELOG.md`](CHANGELOG.md)
- 測試說明：[`tests/README.md`](tests/README.md)

## 測試

煙霧測試（不需 Illustrator、不需 FTP）：

```bash
bash tests/smoke.sh
```

每次 push 到 `main` 或 PR 時，GitHub Actions 也會自動跑（見 [`.github/workflows/ci.yml`](.github/workflows/ci.yml)）。詳見 [`tests/README.md`](tests/README.md)。

## 已知限制

- 已支援 TW 街聲版、中子 BVI 版、台灣中子版、經典復刻款 BVI。CN / EN 版尚未支援
- 以下兩點只跟 Illustrator 流程有關：
- 中文路徑 saveAs 會 8700 cancel —— 流程用 /tmp 中轉繞過
- Illustrator 必須冷啟動（已運行時 `open` 可能被歡迎頁攔截）
- vCard 上傳走 FTP（密碼存 macOS Keychain，首次跑會 prompt 一次）
