#!/bin/bash
#
# sv-card 安裝腳本
#
# 行為（全部 idempotent，可重複執行）：
#   1. 檢查必要依賴（Node.js＋背景瀏覽器, Python3, Adobe Illustrator（選裝）, qrcode / pypdf / pdfplumber 套件）
#   2. 提示使用者 illustrator-mcp-server 安裝狀態（不自動裝，因需 Claude Code MCP 設定）
#   3. 建立 skill 資料夾（預設 ~/.claude/skills/sv-card/）內的 symlink (SKILL.md/scripts/templates/docs)
#   4. 互動式問使用者偏好（SV_OUTPUT_BASE 等），寫入 ~/.config/sv-card/env
#
# 用法：
#   bash install.sh                                  # 互動模式，裝到全域（任何資料夾開 Claude 都叫得到）
#   bash install.sh --yes                            # 全部用預設值，不問
#   bash install.sh --skill-dir <專案>/.claude/skills/sv-card
#                                                    # 裝成「專案限定」：只有從 <專案> 底下開 Claude 才叫得到
#
set -e

REPO_DIR="$(cd "$(dirname "$0")" && pwd)"
SKILL_DIR="$HOME/.claude/skills/sv-card"
CONFIG_DIR="$HOME/.config/sv-card"
CONFIG_FILE="$CONFIG_DIR/env"

NON_INTERACTIVE=0
while [ $# -gt 0 ]; do
    case "$1" in
        --yes) NON_INTERACTIVE=1 ;;
        --skill-dir)
            [ -n "$2" ] || { echo "ERROR: --skill-dir 後面要接路徑" >&2; exit 1; }
            SKILL_DIR="$2"; shift ;;
        *) echo "ERROR: 不認得的參數：$1（可用：--yes、--skill-dir <路徑>）" >&2; exit 1 ;;
    esac
    shift
done
SKILL_DIR="${SKILL_DIR/#\~/$HOME}"   # 允許傳 ~/...
SKILL_DIR="${SKILL_DIR%/}"

echo "🚀 sv-card 安裝開始（repo: ${REPO_DIR}）"
echo

# ─── 1. 依賴檢查 ────────────────────────────────────────────────
echo "📋 檢查依賴..."

# Adobe Illustrator
if [ ! -d "/Applications/Adobe Illustrator 2026" ] \
    && [ ! -d "/Applications/Adobe Illustrator 2025" ] \
    && [ ! -d "/Applications/Adobe Illustrator 2024" ] \
    && ! ls -d /Applications/Adobe\ Illustrator* >/dev/null 2>&1; then
    echo "  ℹ️  未偵測到 Adobe Illustrator：預設流程用不到；要走「用 Illustrator 做」才需要（macOS CC 2024 以上）"
else
    echo "  ✅ Adobe Illustrator 已安裝"
fi

# 預設流程用網站出圖：Node.js ＋ 背景用的瀏覽器（只提醒，不自動裝）
if ! command -v node >/dev/null 2>&1; then
    echo "  ⚠️  未偵測到 Node.js（預設流程需要）。請先安裝 18 以上：https://nodejs.org"
elif [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
    echo "  ⚠️  Node.js 版本太舊（$(node --version)），請更新到 18 以上：https://nodejs.org"
elif ! ls -d "$HOME"/.npm/_npx/*/node_modules/playwright-core >/dev/null 2>&1 \
    || ! ls -d "$HOME"/Library/Caches/ms-playwright/chromium* >/dev/null 2>&1; then
    echo "  ⚠️  還沒裝背景用的瀏覽器（預設流程需要）。請跑一次：npx -y playwright install chromium"
else
    echo "  ✅ Node.js 和背景用的瀏覽器已安裝"
fi

# Python3
if ! command -v python3 >/dev/null 2>&1; then
    echo "  ❌ python3 未安裝。請先安裝 Python 3.9+" >&2
    exit 1
fi
echo "  ✅ python3: $(python3 --version)"

# qrcode 套件
if ! python3 -c "import qrcode" 2>/dev/null; then
    echo "  ⚠️  Python qrcode 套件未安裝"
    if [ "$NON_INTERACTIVE" = "1" ]; then
        echo "    → 自動執行 pip3 install qrcode"
        python3 -m pip install --user qrcode
    else
        read -p "    → 現在用 pip3 install --user qrcode 安裝？[Y/n] " yn
        case "$yn" in
            [Nn]*) echo "    略過。請手動執行：python3 -m pip install --user qrcode" ;;
            *) python3 -m pip install --user qrcode ;;
        esac
    fi
else
    echo "  ✅ Python qrcode 套件已安裝"
fi

# pypdf 套件（v0.8.5+ backup-pdf 必要）
if ! python3 -c "import pypdf" 2>/dev/null; then
    echo "  ⚠️  Python pypdf 套件未安裝（backup-pdf 必要）"
    if [ "$NON_INTERACTIVE" = "1" ]; then
        echo "    → 自動執行 pip3 install pypdf"
        python3 -m pip install --user pypdf
    else
        read -p "    → 現在用 pip3 install --user pypdf 安裝？[Y/n] " yn
        case "$yn" in
            [Nn]*) echo "    略過。請手動執行：python3 -m pip install --user pypdf" ;;
            *) python3 -m pip install --user pypdf ;;
        esac
    fi
else
    echo "  ✅ Python pypdf 套件已安裝"
fi

# pdfplumber 套件（v0.8.5+ backup-pdf / extract-pdf 必要）
if ! python3 -c "import pdfplumber" 2>/dev/null; then
    echo "  ⚠️  Python pdfplumber 套件未安裝（backup-pdf / extract-pdf 必要）"
    if [ "$NON_INTERACTIVE" = "1" ]; then
        echo "    → 自動執行 pip3 install pdfplumber"
        python3 -m pip install --user pdfplumber
    else
        read -p "    → 現在用 pip3 install --user pdfplumber 安裝？[Y/n] " yn
        case "$yn" in
            [Nn]*) echo "    略過。請手動執行：python3 -m pip install --user pdfplumber" ;;
            *) python3 -m pip install --user pdfplumber ;;
        esac
    fi
else
    echo "  ✅ Python pdfplumber 套件已安裝"
fi

# illustrator-mcp-server 偵測
MCP_HINT=""
for candidate in \
    "$HOME/mcp-servers/illustrator-mcp-server" \
    "$HOME/Projects/illustrator-mcp-server" \
    "$HOME/.local/share/illustrator-mcp-server"; do
    if [ -d "$candidate" ]; then
        MCP_HINT="$candidate"
        break
    fi
done

# 確認 ~/.claude.json 已有 illustrator MCP 設定
HAS_MCP_CONFIG=0
if [ -f "$HOME/.claude.json" ]; then
    if python3 -c "
import json, sys
try:
    with open('$HOME/.claude.json') as f:
        d = json.load(f)
    sys.exit(0 if 'illustrator' in d.get('mcpServers', {}) else 1)
except Exception:
    sys.exit(1)
"; then
        HAS_MCP_CONFIG=1
    fi
fi

if [ -n "$MCP_HINT" ] && [ "$HAS_MCP_CONFIG" = "1" ]; then
    echo "  ✅ illustrator-mcp-server 已安裝且設定於 $MCP_HINT"
elif ! ls -d /Applications/Adobe\ Illustrator* >/dev/null 2>&1; then
    echo "  ℹ️  沒有 Illustrator，跳過它的連線工具（預設流程用不到）"
else
    if [ -z "$MCP_HINT" ]; then
        echo "  ⚠️  未偵測到 illustrator-mcp-server"
    fi
    if [ "$HAS_MCP_CONFIG" = "0" ]; then
        echo "  ⚠️  ~/.claude.json 內未設定 mcpServers.illustrator"
    fi
    echo
    if [ "$NON_INTERACTIVE" = "1" ]; then
        echo "  → 自動執行 setup-mcp.sh 安裝 + 設定..."
        bash "$REPO_DIR/scripts/setup-mcp.sh" --yes || echo "  ⚠️  Illustrator 連線工具沒裝好，先繼續（只有「用 Illustrator 做」需要）"
    else
        read -p "  → 現在自動安裝 + 設定 MCP server？[Y/n] " yn
        case "$yn" in
            [Nn]*) echo "  → 跳過。請事後手動執行：bash $REPO_DIR/scripts/setup-mcp.sh" ;;
            *) bash "$REPO_DIR/scripts/setup-mcp.sh" || echo "  ⚠️  Illustrator 連線工具沒裝好，先繼續（只有「用 Illustrator 做」需要）" ;;
        esac
    fi
fi
echo

# ─── 2. 建立 skill 資料夾 symlink ─────────────────────────────
echo "🔗 設定 skill 資料夾 $SKILL_DIR ..."
mkdir -p "$SKILL_DIR"

link_into_skill() {
    local target="$1"
    local linkname="$2"
    local linkpath="$SKILL_DIR/$linkname"
    if [ -L "$linkpath" ]; then
        local current
        current="$(readlink "$linkpath")"
        if [ "$current" = "$target" ]; then
            echo "  ✅ $linkname (已正確 symlink)"
            return
        fi
        echo "  ♻️  $linkname 舊 symlink 指向 $current，更新為 $target"
        rm "$linkpath"
    elif [ -e "$linkpath" ]; then
        echo "  ⚠️  $linkpath 已存在且非 symlink，跳過（請手動處理）" >&2
        return
    fi
    ln -s "$target" "$linkpath"
    echo "  ✅ $linkname → $target"
}

# v0.31.0：SKILL.md 在 repo 根目錄（舊版誤指 skill/SKILL.md → 斷掉的 symlink，skill 載不起來）
link_into_skill "$REPO_DIR/SKILL.md"         "SKILL.md"
link_into_skill "$REPO_DIR/scripts"          "scripts"
link_into_skill "$REPO_DIR/templates"        "templates"
link_into_skill "$REPO_DIR/docs"             "docs"
echo

# ─── 2.5 模板完整性檢查 ────────────────────────────────────────
# 各版型模板缺一不可（缺失 = 該版型做到一半才會炸，故在安裝當下就硬失敗）。
# 檔名須與 scripts/card_helper.sh 的 SV_TEMPLATE* 預設一致。
echo "🗂️  檢查版型模板..."
tpl_missing=0
for tpl in \
    "20260930-名片模版_TW 街聲.ai|TW 街聲（有手機，預設）" \
    "20260930-名片模版_TW 街聲（無手機）.ai|TW 街聲（無手機）" \
    "20260930-名片模版_中子BVI.ai|中子 BVI（有手機，預設）" \
    "20260930-名片模版_中子BVI（無手機版）.ai|中子 BVI（無手機）" \
    "20260824-名片模版_台灣中子.ai|台灣中子（有手機，預設）" \
    "20260824-名片模版_台灣中子（無手機版）.ai|台灣中子（無手機）" \
    "20260622-名片模版_經典復刻款.ai|經典復刻款 BVI（半自動）"; do
    fname="${tpl%%|*}"
    label="${tpl##*|}"
    if [ -f "$REPO_DIR/templates/$fname" ]; then
        echo "  ✅ $label：$fname"
    else
        echo "  ❌ $label 模板缺失：templates/$fname" >&2
        tpl_missing=1
    fi
done
if [ "$tpl_missing" = "1" ]; then
    echo "  💥 有版型模板缺失，安裝中止。請確認 repo 完整 checkout（git status / git lfs pull）後重跑。" >&2
    exit 1
fi
echo

# ─── 2.6 模板字體安裝（v0.19.0+）────────────────────────────────
# 模板用了非系統內建字體（FakePearl / Mgen+ / Questrial / Noto Sans TC、SC 可變字體；Noto Sans CJK TC 是罕用字備援）。
# 缺字會讓 Illustrator 跳「遺失字體」，且「使用遺失字體的文字框無法被腳本編輯」→ 自動化失效。
# 故安裝時一併把 fonts/ 內字體複製到 ~/Library/Fonts/（idempotent）。
echo "🔤 安裝名片模板字體（fonts/ → ~/Library/Fonts/）..."
FONT_DST="$HOME/Library/Fonts"
mkdir -p "$FONT_DST"
font_new=0
font_exist=0
if ls "$REPO_DIR"/fonts/*.ttf "$REPO_DIR"/fonts/*.otf >/dev/null 2>&1; then
    for ff in "$REPO_DIR"/fonts/*.ttf "$REPO_DIR"/fonts/*.otf; do
        [ -e "$ff" ] || continue
        base="$(basename "$ff")"
        if [ -f "$FONT_DST/$base" ]; then
            echo "  ⏭  已存在：$base"
            font_exist=$((font_exist + 1))
        else
            cp "$ff" "$FONT_DST/" && { echo "  ✅ 新裝：$base"; font_new=$((font_new + 1)); }
        fi
    done
    echo "  ── 共 新裝 $font_new、已存在 $font_exist（字體↔模板對照與來源見 fonts/README.txt）"
    if [ "$font_new" -gt 0 ]; then
        echo "  ⚠️  有新字體安裝 → 請「完全關閉並重新開啟 Illustrator (⌘Q)」字體才會生效。"
    fi
else
    echo "  ⚠️  repo fonts/ 內找不到字體檔（請確認 repo 完整 checkout）。" >&2
fi
# v0.33.0 裝過的 Noto Sans TC 分開版跟可變版在 Illustrator 裡同名，會抓錯；只提醒，不動使用者的字體
font_old=""
for w in Light Regular Medium Bold; do
    [ -f "$FONT_DST/NotoSansTC-$w.otf" ] && font_old="${font_old} NotoSansTC-$w.otf"
done
if [ -n "$font_old" ]; then
    echo "  ⚠️  這些舊字體跟新的可變版同名，請到「字體簿」移除：${font_old}"
fi
echo

# ─── 3. 寫入使用者偏好 ─────────────────────────────────────────
echo "⚙️  寫入使用者偏好 $CONFIG_FILE ..."
mkdir -p "$CONFIG_DIR"

default_output="$HOME/Documents/名片"  # v0.14.0+：名片根目錄；TW 版自動接 /SV 子夾
default_template="$SKILL_DIR/templates/20260930-名片模版_TW 街聲.ai"

# 若已有舊設定，沿用為新預設
if [ -f "$CONFIG_FILE" ]; then
    # shellcheck disable=SC1090
    . "$CONFIG_FILE"
    [ -n "$SV_OUTPUT_BASE" ] && default_output="$SV_OUTPUT_BASE"
    [ -n "$SV_TEMPLATE" ]    && default_template="$SV_TEMPLATE"
fi

if [ "$NON_INTERACTIVE" = "1" ]; then
    out_base="$default_output"
    tpl="$default_template"
    confirmed=0   # 沒互動，留待首次製作名片時引導確認
else
    read -p "  名片輸出資料夾 [$default_output]: " out_base
    out_base="${out_base:-$default_output}"
    read -p "  模板 .ai 路徑 [$default_template]: " tpl
    tpl="${tpl:-$default_template}"
    confirmed=1
fi

# SV_TEMPLATE：只在使用者自訂了「非預設」模板時才寫死；用預設則留註解，靠 card_helper
# 內建預設（換模板檔名後免改 env，避免 env 寫死舊路徑造成 fallback；v0.16.2）
if [ "$tpl" = "$default_template" ]; then
    tpl_line='# SV_TEMPLATE="<自訂模板路徑；留註解則用 card_helper 內建預設>"'
else
    tpl_line="SV_TEMPLATE=\"$tpl\""
fi
cat > "$CONFIG_FILE" <<EOF
# sv-card 使用者偏好（由 install.sh 產生，可手動編輯）
# card_helper.sh 啟動時會 source 此檔
SV_OUTPUT_BASE="$out_base"
$tpl_line
SV_OUTPUT_CONFIRMED=$confirmed
EOF
echo "  ✅ 寫入 ${CONFIG_FILE}（SV_OUTPUT_CONFIRMED=$confirmed）"
echo

# ─── 4. 寫入 Claude Code allow 清單 ─────────────────────────
SETTINGS_FILE="$HOME/.claude/settings.json"
echo "🛡️  設定 Claude Code 權限白名單 ${SETTINGS_FILE}"
echo "    （將加入 sv-card 相關 Bash 腳本 + mcp__illustrator__run，"
echo "     日常做名片時不會被 permission prompt 中斷）"

if [ "$NON_INTERACTIVE" = "1" ]; then
    write_allow=1
else
    read -p "  → 寫入 allow 清單？[Y/n] " yn
    case "$yn" in [Nn]*) write_allow=0 ;; *) write_allow=1 ;; esac
fi

if [ "$write_allow" = "1" ]; then
    SETTINGS_FILE_EXPORT="$SETTINGS_FILE" SKILL_DIR_EXPORT="$SKILL_DIR" python3 <<'PYEOF'
import json, os, shutil
from pathlib import Path

path = Path(os.environ["SETTINGS_FILE_EXPORT"])
path.parent.mkdir(parents=True, exist_ok=True)

if path.exists():
    backup = Path(str(path) + ".bak")
    shutil.copy(path, backup)
    print(f"  ✅ 備份原檔: {backup}")
    try:
        data = json.loads(path.read_text())
    except json.JSONDecodeError:
        print("  ❌ settings.json 不是合法 JSON，跳過寫入")
        raise SystemExit(0)
else:
    data = {}

data.setdefault("permissions", {}).setdefault("allow", [])
allow = data["permissions"]["allow"]
# Claude Code 對 allow rule 是字面比對。
# v0.31.0：SKILL.md 用 ${CLAUDE_SKILL_DIR}，命令會以「絕對路徑」出現 → 一定要寫絕對路徑版；
# 在家目錄底下時也補 ~ 形式（相容舊版 SKILL.md／手打命令）。
# 為什麼不能只靠 SKILL.md 的 allowed-tools：它的授權只到使用者下一則訊息，
# 做名片中途有 GATE（Step 0／6／9b）會跨回合，GATE 之後的命令要靠這裡的規則。
skill_dir = os.environ["SKILL_DIR_EXPORT"]
home = os.path.expanduser("~")
forms = [skill_dir]
if skill_dir.startswith(home + "/"):
    forms.append("~" + skill_dir[len(home):])
to_add = []
for d in forms:
    to_add += [
        f"Bash({d}/scripts/card_helper.sh:*)",
        f"Bash(python3 {d}/scripts/make_card_artifacts.py:*)",
        f"Bash({d}/scripts/setup-mcp.sh:*)",
    ]
to_add.append("mcp__illustrator__run")
added = []
for rule in to_add:
    if rule not in allow:
        allow.append(rule)
        added.append(rule)

tmp = Path(str(path) + ".tmp")
tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False))
tmp.replace(path)
print(f"  ✅ 加入 {len(added)} 條規則")
for r in added:
    print(f"    + {r}")
PYEOF
else
    echo "  → 跳過。日常每次做名片時會被 permission prompt 中斷"
fi
echo

# ─── 5. 完成 ──────────────────────────────────────────────────
mkdir -p "$out_base"
echo "🎉 安裝完成！"
echo
echo "下一步："
echo "  1. 重啟 Claude Code，確認 ${SKILL_DIR}/SKILL.md 已被載入"
case "$SKILL_DIR" in
    "$HOME/.claude/skills/"*) ;;
    */.claude/skills/*) echo "     ⚠️  這是專案限定安裝：要從 ${SKILL_DIR%/.claude/skills/*} 底下開 Claude Code 才叫得到" ;;
esac
echo "  2. 在 Claude Code 中說「做名片」+ 附簽呈 PDF 即可觸發"
echo "     （第一次叫用會跳「Use skill?」確認框，選 don't ask again 之後就不會再問）"
echo "     （首次製作時會引導您確認存放位置）"
echo "  3. 若要改設定，編輯 ${CONFIG_FILE}"
echo
echo "目前生效值："
echo "  SV_OUTPUT_BASE      = $out_base"
echo "  SV_TEMPLATE         = $tpl"
echo "  SV_OUTPUT_CONFIRMED = $confirmed (0=首次製作會引導確認，1=已確認)"
