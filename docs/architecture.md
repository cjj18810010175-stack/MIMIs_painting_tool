# MIMI 画室（MIMI Studio）架构设计文档

> 面向使用 SAI2 纯手搓、主攻国内约稿/私稿（米画师、画加、小红书/微博/闲鱼）的居家画师一站式桌面工作台。

---

## 1. 核心产品原则与红线

1. **零像素污染与严格隔离**
   - 绘制阶段 100% 保持 SAI2 纯手搓；AI 仅用于**画前灵感参考图生成**及**画外/审图辅助**。
   - 所有 AI 生成的灵感参考图强制存放在 `<DataRoot>/ai_inspiration_isolated/` 独立目录，数据库标记 `source = 'ai_isolated'`，界面（含置顶悬浮参考窗）永久展示 `AI 灵感参考` 角标，禁止被归入作品集或交付打包。
2. **双区视觉与色感保护**
   - **主工作台（Atelier Paper）**：温柔画室手账风（米白画纸质感 + 暖灰 + 莫兰迪陶土/鼠尾草点缀），支持一键切换护眼深色模式。
   - **看图与调色画布（Neutral Canvas）**：置顶参考浮窗、画面体检画布、后期预览区严格锁死低饱和中性灰底色（色度 0），绝不干扰画师的色彩判断。
3. **离线优先与原稿隐私**
   - 未配置 API Key 或断网时，所有非 AI 功能（置顶参考浮窗、素材库、色卡提取、`.sai2` 防崩备份、本地画面体检、后期滤镜、水印打包）100% 可用。
   - API Key 使用 Windows 本机 `safeStorage`（DPAPI）加密保存，绝不写入明文 `config.json` 或 `studio.sqlite`。
   - 调用视觉 AI 审图/打标前，默认在本地将图片等比缩放至长边 `<= 1536px` 再上传，保护超清原稿并降低 Token 成本。

---

## 2. 技术栈与进程架构

- **桌面壳与前端**：Electron + React 18 + TypeScript + Vite (`electron-vite`)
- **本地数据库**：SQLite（`sql.js` WASM 版 + 原子写盘 `tmp -> rename`，零 C++ 原生编译依赖，纯便携 `.sqlite` 文件）
- **文件监控**：`chokidar`（带 `awaitWriteFinish` 防半写入拷贝）
- **本地图像处理**：Chromium HTML5 Canvas 2D / WebGL2 + Electron `nativeImage`（无需额外 Python 环境）
- **AI 适配层**：通用 OpenAI 兼容协议客户端（独立配置文本 / 视觉 / 生图三组 `baseUrl`、`apiKey`、`model`）
- **安全本地资源访问**：自定义 `mimi-file://` 协议，严格校验路径白名单（仅允许 `<DataRoot>` 与已登记的监听目录）

```mermaid
flowchart LR
  subgraph Renderer["Renderer Process (React + TS)"]
    MainUI["主工作台\n温柔画室手账风"]
    PinUI["置顶参考浮窗\n中性灰无边框画布"]
  end

  subgraph Preload["Preload (contextBridge)"]
    API["window.mimiApi\n强类型 IPC 桥"]
  end

  subgraph Main["Main Process (Electron + Node)"]
    IPC["IPC Router"]
    Storage["StorageService\n单目录治理 + mimi-file://"]
    Secret["SecretService\nsafeStorage DPAPI"]
    DB["DbService\nSQLite (sql.js)"]
    Backup["BackupService\nchokidar .sai2 增量防崩"]
    AI["AiService\nOpenAI 兼容三通道"]
    Tray["Tray & Hotkeys\n托盘守护 + 全局快捷"]
  end

  MainUI --> API
  PinUI --> API
  API --> IPC
  IPC --> Storage
  IPC --> Secret
  IPC --> DB
  IPC --> Backup
  IPC --> AI
  Tray --> PinUI
  Tray --> Backup
```

---

## 3. 单一可迁移数据目录布局

首次启动引导用户选择非系统盘目录（如 `D:\MIMI_Studio_Data\`），整夹拷贝即可完整迁移：

```text
<DataRoot>/
├── studio.sqlite                  # SQLite 主库（素材、AI灵感、备份快照、浮窗状态、M2约稿/审图）
├── config.json                    # 非敏感设置（主题、监听目录、备份策略、AI BaseURL/Model）
├── materials/                     # 本地参考素材原图
│   └── thumbs/                    # 缩略图缓存
├── ai_inspiration_isolated/       # AI 灵感参考图隔离区（绝不混入手绘作品）
│   └── thumbs/
├── sai2_backups/                  # .sai2 / .psd 增量防崩快照
│   └── <artwork_hash>/
│       └── 20261215_204512.sai2
├── orders/                        # [M2] 约稿单与甲方人设参考图
└── exports/                       # [M3] 后期输出与防盗交付包
```

> 加密密钥独立存于 Electron `userData/secrets.enc.json`（绑定当前 Windows 账户 DPAPI）。

---

## 4. SQLite 数据模型（覆盖 M1，预留 M2/M3）

- `materials`: `id`, `title`, `file_path`, `thumb_path`, `width`, `height`, `file_size`, `tags_json`, `palette_json`, `source_type` (`local` | `clipboard` | `order_ref`), `notes`, `created_at`
- `ai_inspirations`: `id`, `title`, `file_path`, `thumb_path`, `zh_description`, `selected_tags_json`, `translated_prompt`, `model_used`, `palette_json`, `created_at` *(强制隔离表，不与 `materials` 混淆)*
- `backup_artworks`: `id`, `source_path`, `display_name`, `ext`, `thumb_path`, `last_backed_up_at`, `snapshot_count`, `total_bytes`
- `backup_snapshots`: `id`, `artwork_id`, `snapshot_path`, `file_size`, `content_hash`, `is_starred`, `note`, `created_at`
- `pinboard_items`: `id`, `source_kind` (`material` | `ai_inspiration` | `clipboard`), `source_id`, `file_path`, `label`, `is_ai_isolated`, `x`, `y`, `width`, `height`, `flip_x`, `grayscale`, `z_index`
- *(M2 预留)* `orders`, `order_assets`, `art_reviews`

---

## 5. 关键机制设计

### 5.1 `.sai2` 防崩增量备份治理
- **防半写入保护**：`awaitWriteFinish` 等待文件大小稳定 `1200ms` 后才校验哈希并备份。
- **防抖节流**：同一源文件默认间隔 `>= 5 分钟` 且内容哈希变化才生成新快照（手动点击“立即快照”可跳过节流）。
- **双上限滚动清理**：
  - 单文件最多保留最近 `20` 份**未星标**快照；
  - 全局总容量上限默认 `10 GB`，超限时按时间从旧到新清理**未星标**快照（绝不自动删除星标里程碑或某画稿仅剩的最后 1 份快照）。
- **安全恢复**：恢复永远默认“另存为带时间戳的新副本”（`原名_恢复_YYYYMMDD_HHmm.sai2`），绝不静默覆盖当前工程。

### 5.2 AI 三通道（OpenAI 兼容）
- **文本通道**：`/v1/chat/completions`（中文美术标签转生图 Prompt、M2 需求提取与话术、M3 宣发文案）。
- **视觉通道**：`/v1/chat/completions`（带 `image_url` data URL，发送前本地缩放到长边 `<= 1536px`，用于素材中文打标、M2 审图与人设查漏）。
- **生图通道**：`/v1/images/generations`（兼容 `b64_json` 与 `url` 返回，同时支持兼容模式走 chat completions 返回图片的中转站），产出后自动落盘至 `ai_inspiration_isolated/`。

---

## 6. 三阶段里程碑规划（v1.0.0 已全量交付）

| 里程碑 | 核心目标 | 交付内容 |
| :--- | :--- | :--- |
| **M1（已完成）** | 画画当下即可用 | Electron 温柔画室底座 + 首次数据目录引导 + OpenAI 兼容三通道配置 + 托盘 `.sai2` 防崩增量备份 + 置顶参考浮窗（多图/翻转/黑白/透明度/吸色色卡）+ 本地素材库（AI 中文打标）+ 隔离式 AI 灵感参考生成 |
| **M2（已完成）** | 接单与审图闭环 | 约稿排单看板与月历 + AI 粘贴提取甲方人设需求卡/话术/收款简表 + 本地画面体检（镜像/黑白/剪影/饱和度热力图/构图线）+ AI 分画风阶段审图与对照人设查漏 |
| **M3（已完成）** | 后期、防盗与远程更新发行 | SAI2 后期氛围滤镜与签名文字 + 平铺/隐形盲水印（含离线验真器）与轻量防采集保护 + 一键交付与米画师/小红书宣发打包 + GitHub Releases 远程一键更新与 GitHub Actions 自动打包流水线 |
