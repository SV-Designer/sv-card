SV 名片模板字體包
===================

用途：在新機器或缺字的機器上，一次裝齊所有名片模板會用到的字體。
裝好後 Illustrator 開模板就不會跳「遺失字體」，文字也才編輯得動。

────────────────────────────────────────
一、怎麼安裝（二選一）
────────────────────────────────────────

【最簡單】
  在 repo 資料夾執行 install.sh → 會自動把字體複製到
  ~/Library/Fonts/ → 完成後請「完全關閉並重開 Illustrator」(⌘Q)。

【手動】
  選取本資料夾所有 .ttf / .otf → 雙擊 → 字體簿(Font Book)按「安裝」
  → 完成後完全關閉並重開 Illustrator。

※ 重點：Illustrator 只在「啟動時」掃描字體，新裝字體一定要重開才生效。

────────────────────────────────────────
二、字體 ↔ 模板對照
────────────────────────────────────────

  FakePearl-SemiBold.ttf .............. 經典款
  questrial-regular.ttf .............. 經典款
  rounded-mgenplus-1c-regular.ttf .... 經典款
  NotoSansTC-Bold.otf ................ 經典款
  NotoSansTC-Medium.otf .............. 經典款 / 台灣中子
  NotoSansTC-DemiLight.otf ........... TW街聲 / 無手機 / 中子BVI / 台灣中子
  NotoSansTC-Regular.otf ............. TW街聲 / 無手機 / 中子BVI / 台灣中子
  NotoSansTC-Light.otf ............... TW街聲 / 無手機
  NotoSansSC-DemiLight.otf ........... 中子BVI（只用在簡體地址）
  NotoSansCJKtc-Light / DemiLight / Regular / Medium.otf ... 模板沒用到；
      Noto Sans TC 沒有的罕用字、簡體字，網站出圖時用這套補，別刪

  ※ 模板裡的 Noto Sans TC／SC 文字，「字元」面板的語言要設「中文」。
    設成英文，數字會被換成另一組字形，從 PDF 複製或讓程式讀都會變亂碼。

  （HelveticaNeue 為 macOS 內建系統字體，所有 Mac 都有，故未收錄。）

────────────────────────────────────────
三、字體來源 / 授權
────────────────────────────────────────

  以下歸屬取自各字型檔內建的 license 欄位（name table nameID 13/14），非二手轉述。

  【SIL Open Font License 1.1】→ 全文見同資料夾 OFL.txt
    Noto Sans TC ............ Google（Bold / Medium / Regular / DemiLight / Light）2.004 版
    Noto Sans SC ............ Google（DemiLight）2.004 版
    Noto Sans CJK TC ........ Google（Medium / Regular / DemiLight / Light）
    Questrial ............... Google Fonts
    FakePearl（假粉圓體）.... (c) 2020 Chun yu Yao，Reserved Font Name: FakePearl
    rounded-mgenplus-1c ..... (c) 2014, 2015 Adobe Systems Incorporated，Reserved Font Name: 'Source'；
                              (c) 2015 M+ FONTS PROJECT

  皆可自由使用 / 隨模板一起散布。OFL 1.1 要求授權全文隨附，
  故本資料夾附上 OFL.txt，散布時請一併保留。

  ※ Reserved Font Name：FakePearl 若經修改，改作版不得再使用「FakePearl」這個名稱。
