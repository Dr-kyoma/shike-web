# 拾课 Web 部署与新学期更新指南

`拾课 Web` 是一个 **100% 纯静态前端 PWA 应用**（零后端、零云端数据库），构建产物位于 `./dist`，可一键部署到任意静态托管平台。由于采用相对资源路径（`base: "./"`）与 Hash 路由（`#search` / `#timetable` / `#graduation` / `#completed` / `#data`），无论部署在根域名还是子路径（如 GitHub Pages `/repo-name/`）均不会出现刷新 404。

---

## 1. 隐私与安全前置检查（必做）

在每次部署或推送公开仓库之前，请务必运行零隐私审计脚本，确保仓库与 `dist/` 中不包含任何个人成绩单、本地 `.db`、`.xlsx`/`.xls` 或个人路径信息：

```bash
npm run build
python scripts/audit_privacy.py --include-dist
```

---

## 2. 推荐托管方案

### 方案 A：腾讯 EdgeOne Pages（中国大陆手机与微信直连最快）

适合校内同学在手机浏览器、微信内直接点开秒开：

1. 将 `拾课Web` 目录内容推送到 GitHub / GitLab / Gitee 仓库。
2. 登录 **Tencent EdgeOne Pages** 控制台，选择「从 Git 仓库导入」。
3. 配置构建参数：
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm ci && npm run build`
   - **Output Directory**: `dist`
   - **Node Version**: `22`
4. 点击部署；自动生效 `public/_headers` 与 `public/_redirects` 缓存策略。

### 方案 B：Cloudflare Pages / Workers Static Assets（全球免费高速）

1. **控制台一键部署（Cloudflare Pages）**：
   - 绑定 Git 仓库
   - Build command：`npm ci && npm run build`
   - Build output directory：`dist`
   - 环境变量：`NODE_VERSION=22`
2. **命令行部署（Cloudflare Workers Static Assets）**：
   本项目已内置 `wrangler.jsonc`（指向 `./dist`）：
   ```bash
   npm run build
   npx wrangler deploy
   ```

### 方案 C：GitHub Pages（零成本自动 CI/CD）

本项目已内置 `.github/workflows/deploy-pages.yml`：

1. 将本目录作为独立仓库推送到 GitHub（默认分支 `main`）。
2. 打开仓库 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。
3. 每次推送到 `main` 分支会自动执行：
   - Node 22 `npm ci`
   - `npm run typecheck` + `npm run test`
   - `npm run build`
   - `python3 scripts/audit_privacy.py --include-dist`（零隐私门禁）
   - 自动发布至 GitHub Pages。

---

## 3. 新学期公共课表更新流程

当学校公布新学期预排课表与通识课程库后，维护者只需在本地桌面版 `拾课 v2` 导入最新公共表，再同步脱敏公共目录即可：

1. 在桌面版 `拾课 v2` 的数据管理中导入新学期「预排课表」和「通识课程库」。
2. 在 `拾课Web` 根目录执行脱敏同步脚本（严格只读打开源库，自动过滤全部个人数据表）：
   ```bash
   python scripts/sync_public_catalog.py
   ```
3. 运行零隐私审计与生产构建：
   ```bash
   npm run build
   python scripts/audit_privacy.py --include-dist
   ```
4. 提交更新后的 `public/data/public-catalog.json` 与 `public/data/catalog-meta.json` 并推送至远程仓库。
5. 已安装手机 PWA 的用户下次打开应用时，Service Worker 会自动比对 `catalog-meta.json` 中的 `content_hash`，并在顶部提示「检测到最新公共课表目录，立即更新」，且**完全保留用户的本地个人数据与选课方案**。
