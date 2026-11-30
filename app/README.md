# 红利指数股息率观察

一个纯前端的 21 只红利类指数股息率观察页，支持“官方日频”和“盘中估算”两种模式。官方日频默认展示计算用股本口径（D/P2），可切换总股本口径（D/P1）；盘中估算使用官方持仓与实时个股行情，结果明确标注为估算值。

## 功能

- 官方股息率、日变动、近 20 日变动与趋势图
- 盘中估算每 60 秒更新，显示权重日期、有效覆盖和行情时间
- 近一年指数蜡烛 K 线与 B/S 阈值信号标记，信号状态变化时显示
- 近 20 个交易日估算走势与分钟走势可切换，分钟记录最多保留 500 个真实估算点
- 官方与估算图表支持 B/S 阈值信号标记，932305 使用独立阈值
- 前十大权重股明细及估算公式
- 每 5 分钟自动检查官方估值日期，支持手动刷新
- 搜索、市场/策略筛选、排序、关注名单与 CSV 导出
- 官方数据日期、刷新状态、失败回退与本地最近快照
- 桌面表格与移动端卡片布局

## 运行

```bash
npm install
npm run dev
```

构建：

```bash
npm run build
```

## 数据与口径

官方日频数据源为 `https://oss-ch.csindex.com.cn/` 下各指数的官方 `indicator.xls` 文件。股息率是官方日频估值，不是逐笔行情。页面先通过中证官网 `data-service/indexValuation` 检查最新估值日期，只有日期变化时才下载完整文件，以避免重复请求触发官方防火墙。网络失败时保留最近成功数据，不生成模拟值。本地预览通过 Vite 同源代理读取官方接口和文件，生产静态构建优先直接访问官方接口，失败时回退到官方文件。

盘中估算使用 `src/data/weights-snapshot.json` 中的中证官方成分权重，以及东方财富 `ulist.np/get` 的实时个股行情，按 `Σ（官方权重 × 实时个股股息率）÷ 有效权重` 计算。权重文件每天检查一次，实时行情使用主备两个节点并支持分组容错。分红统计口径可能与中证官方估值不同，因此估算结果不视为官网实时官方值。

近一年估算历史与指数 K 线位于 `src/data/daily-estimates-snapshot.json`，使用最新官方持仓、最新分红数据与不复权历史收盘价折算，按日保存真实估算结果；指数 K 线使用 Wind 日行情，B/S 在信号状态变化时显示。历史快照每天检查更新，接口失败时保留最近成功快照；分钟记录仅使用完整刷新的数据，异常分组不写入。

项目内置估值快照位于 `src/data/seed-data.json`，持仓快照位于 `src/data/weights-snapshot.json`。需要手动更新时，在安装 `pandas` 与 `xlrd` 的 Python 环境中运行 `python scripts/fetch_official_data.py`，并运行 `node scripts/fetch_weight_snapshot.mjs` 与 `node scripts/fetch_daily_estimates.mjs`，再重新构建。关注名单及最近成功快照仅保存于当前浏览器 `localStorage`。

## 技术

React、TypeScript、Vite、Tailwind CSS、SheetJS（解析官方 XLS）、原生 SVG 图表、Lucide 图标。项目为纯静态站点，无服务端、账号或数据库。

## 视觉与字体

界面采用复古像素风。中文使用 Fusion Pixel（缝合像素），拉丁标签与数字使用 Press Start 2P，字体均已本地打包，不依赖在线字体服务。字体来源与许可证见 `CREDITS.md` 和 `public/fonts/`。
