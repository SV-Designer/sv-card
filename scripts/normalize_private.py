#!/usr/bin/env python3
"""normalize_private.py — 清 .ai「AI 私有區」（zstd 壓縮層）裡的 %%For 帳號名

為什麼需要：Illustrator 存檔時，除了表頭的 %%For，還會在 AI 私有區
（/AIPrivateData 物件串接後、%AI24_ZStandard_Data 開頭的 zstd 資料）再寫一份
%%For（登入帳號）。normalize_template.sh 的等長取代只碰得到外層，碰不到壓縮層，
所以壓縮層要另外處理。

作法：解壓 → 把 %%For: (任何值) 換成 (owner) → 重新壓縮（-19）→ 尾端補一個
zstd skippable frame 把長度補回原樣 → 依原本切塊寫回。檔案總長、每個物件的
/Length 都不變，所以 PDF 結構不用重算。寫回前會再解壓一次確認內容一致。

用法：
  normalize_private.py --check a.ai [b.ai ...]   # 只檢查；有檔需要處理 → exit 1
  normalize_private.py a.ai [b.ai ...]           # 處理（呼叫端負責先備份）
需要：zstd 指令（Homebrew：brew install zstd）。
"""
import re
import shutil
import struct
import subprocess
import sys

OWNER = b"owner"
HEADER = b"%AI24_ZStandard_Data"
FOR_RE = re.compile(rb"(%%For: \()([^)\r\n]*)(\))")


def zstd(args, data):
    return subprocess.run(["zstd", *args], input=data, capture_output=True, check=True).stdout


def private_parts(buf):
    refs = sorted((int(n), int(o)) for n, o in re.findall(rb"/AIPrivateData(\d+) (\d+) 0 R", buf))
    parts = []
    for _, obj in refs:
        m = re.search(rb"(?<!\d)%d 0 obj\s*<<(.*?)>>\s*stream\r?\n" % obj, buf, re.S)
        if not m:
            return None, "找不到私有區物件 %d" % obj
        dic = m.group(1)
        if b"/Filter" in dic:
            return None, "私有區有壓縮濾鏡，這支不處理"
        length = re.search(rb"/Length (\d+)", dic)
        if not length:
            return None, "私有區物件沒有 /Length"
        parts.append((m.end(), int(length.group(1))))
    return parts, None


def handle(path, check_only):
    """回傳 'clean' / 'dirty' / 'fixed' / 'skip:<原因>'"""
    buf = bytearray(open(path, "rb").read())
    parts, err = private_parts(bytes(buf))
    if err:
        return "skip:" + err
    if not parts:
        return "clean"
    data = b"".join(bytes(buf[s:s + n]) for s, n in parts)
    if not data.startswith(HEADER):
        return "clean"  # 沒有 zstd 私有區（舊版或其他格式）
    comp = data[len(HEADER):]
    raw = zstd(["-dc", "-q"], comp)
    if all(v == OWNER for _, v, _ in FOR_RE.findall(raw)):
        return "clean"
    if check_only:
        return "dirty"
    new = FOR_RE.sub(lambda m: m.group(1) + OWNER + m.group(3), raw)
    packed = zstd(["-19", "-q", "-c", "--no-check"], new)
    room = len(comp) - len(packed)
    if room < 8:
        return "skip:重壓後空間不夠補位，請人工處理"
    packed += struct.pack("<II", 0x184D2A50, room - 8) + b"\0" * (room - 8)
    if zstd(["-dc", "-q"], packed) != new:
        return "skip:重壓後解回來不一致，未寫入"
    out = HEADER + packed
    pos = 0
    for s, n in parts:
        buf[s:s + n] = out[pos:pos + n]
        pos += n
    open(path, "wb").write(buf)
    return "fixed"


def main():
    args = sys.argv[1:]
    check_only = "--check" in args
    files = [a for a in args if a != "--check"]
    if not shutil.which("zstd"):
        print("  🚫 沒有 zstd 指令，查不了 AI 私有區（brew install zstd）")
        sys.exit(2)
    need = 0
    for f in files:
        name = f.rsplit("/", 1)[-1]
        try:
            open(f, "rb").close()
        except OSError:
            continue  # 找不到的檔，normalize_template.sh 已經印過「跳過」
        r = handle(f, check_only)
        if r == "clean":
            print("  ✅ %s 私有區已正規化" % name)
        elif r == "dirty":
            need = 1
            print("  ⚠️ %s 私有區的 %%%%For 還沒換成 owner" % name)
        elif r == "fixed":
            print("  → %s 私有區 %%%%For 已換成 owner（檔長未變）" % name)
        else:
            need = 1
            print("  🚫 %s %s" % (name, r[5:]))
    sys.exit(1 if need else 0)


if __name__ == "__main__":
    main()
