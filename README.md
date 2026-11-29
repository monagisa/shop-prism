# ShopPrism

**电商商品素材与评价数据工作台** · 一个跑在浏览器里的 Manifest V3 扩展

[![version](https://img.shields.io/badge/version-1.16.0-0551fd)](https://github.com/monagisa/shop-prism)
[![manifest](https://img.shields.io/badge/Manifest-V3-0f1115)](https://developer.chrome.com/docs/extensions/develop/migrate)
[![license](https://img.shields.io/badge/license-MIT-22c55e)](./LICENSE)

ShopPrism 在商品详情页右侧挂一个面板，把这一页里散落的东西一次收拢：商品字段、主图、主图视频、SKU 图、详情图、完整评价、买家秀、店铺档案、店铺榜单、评价词云。所有数据都从**当前页面已加载的内容**与平台自己的公开接口里取，不经过任何第三方服务器。

![商品面板](docs/screenshot-panel.png)

---

## 功能

### 商品信息
一次读出店铺、宝贝 ID、店铺 ID、已售、SKU 数、销售额估算、评价数、好评率、收藏人数、月收货人数、问大家人数、付款人数、规格、发货地。数值类字段用品牌蓝高亮，宝贝 ID / 店铺 ID / 店铺名可点击复制。

![商品信息](docs/screenshot-info.png)

### 素材下载
主图 / 主图视频 / SKU 图 / 详情图四组，整格点选即可勾选，支持全选、清空、按组下载、全部打包、导出商品信息 CSV。下载任务有独立进度弹窗：分阶段进度（下载 → 打包 → 保存）、逐文件状态图标、失败降级为 `原名(请自行下载).txt`、失败可重试。

![下载进行中](docs/screenshot-modal-progress.png)

### 商品评价
点击「评价」打开评价工作台，四个标签页：

| 标签 | 内容 |
| --- | --- |
| 评价 / 买家秀下载 | 13 列表格、排序、日期与 SKU 筛选、全局搜索、批量下载 |
| 评价分析 | 好中差结构、评价趋势、SKU 差评率、问题关键词 |
| SKU 分析 | 规格维度勾选、占比饼图、时间轴、SKU 明细 |
| 词频分析 | Canvas 词云（悬停提示、点击定位）+ 词频排行 + 导出图片 |

分页采集按需推进：「加载下一页」「自动加载 [x]~[y] 页」「加载速度」，底部实时显示 `已成功加载：N/M 条数据`。

![评价表格](docs/screenshot-rates.png)

### 买家秀下载
按 SKU / 按日期归类，图片尺寸可选原图或 800px，支持评价文字、晒图、视频、Excel 数据四类内容勾选，下载前可预览。

### 下载筛选
「下载设置」支持三个维度叠加筛选：按 SKU（带搜索、计数）、按评价类型（好评 / 中评 / 差评 / 未标注）、按时间（起止日期与近 7 / 30 / 90 天）。三者为「与」关系，底部实时显示「筛选后 N 条 · 将下载 M 个文件」。

![下载设置](docs/screenshot-dlset.png)

### 词语云
词频分析的词云改成 Canvas 渲染：阿基米德螺旋布局 + 矩形碰撞检测，字号按频次映射，悬停出「词 · N 次」提示，点击定位到右侧排行行，可一键导出 PNG。

![词云](docs/screenshot-wordcloud.png)

### 店铺档案
综合体验星级与评分、宝贝质量 / 物流速度 / 服务保障三项评分、信用等级、店铺标签，数据来自详情页内嵌的 `storeCardVO`。

![店铺档案](docs/screenshot-shopcard.png)

### 店铺榜单
销量榜 / 收藏榜 / 新品榜三个视图，从店铺商品列表读取商品并按收藏、销量排序。

![店铺榜单](docs/screenshot-shoprank.png)

### 其他
- 面板可收起成 46px 竖条，展开收起有过渡动画；展开拖顶栏、收起拖竖条都能调位置，位置记忆在本地
- 面板内不显示滚动条，仍可滚动

![收起态](docs/screenshot-collapsed.png)

---

## 安装

1. 下载仓库或 Release 里的 zip，解压到任意目录（目录里应直接看到 `manifest.json`）
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`）
3. 右上角打开「开发者模式」
4. 点「加载已解压的扩展程序」，选择解压后的目录

要求 Chrome / Edge 104 及以上。

---

## 使用

打开支持的商品详情页，页面右侧会自动出现面板：

| 平台 | 详情页 |
| --- | --- |
| 淘宝 / 天猫 | `item.taobao.com/item.htm?id=…`、`detail.tmall.com/item.htm?id=…` |
| 京东 | `item.jd.com/…html` |
| 1688 | `detail.1688.com/offer/…html` |
| 抖店 | `haohuo.jinritemai.com/views/product/detail?id=…` |
| 拼多多 | `mobile.yangkeduo.com/goods.html?goods_id=…` |

评价、买家秀、店铺档案依赖登录态与平台接口，未登录时部分数据会显示 `—`。

---

## 数据来源与口径

| 数据 | 来源 | 说明 |
| --- | --- | --- |
| 标题 / 店铺 / 规格 / 发货地 | 页面 DOM + 内嵌 JSON | 多选择器兜底，适配新版 Vue / React 页面 |
| 价格 / 已售 / SKU 数 | 页面内嵌 `priceVO` 等 | 页面不展示时留空 |
| 收藏人数 / 类目 ID | `mtop.taobao.detail.getdetail` | 天猫商品可用；淘宝 C 店该接口 `data.item` 为空 |
| 好评率 | `componentsVO.rateVO.favorableRate` | 兼容字符串 / 数字 / `{rateText}` 三种形态 |
| 完整评价 | `mtop.taobao.rate.detaillist.get`（淘宝）、`club.jd.com/comment/productPageComments.action`（京东） | 走页面主世界代发，签名由页面生成 |
| 店铺档案 | `componentsVO.storeCardVO` | 星级、三项评分、标签 |
| 主图 / SKU 图 | 页面缩略图容器 + 图片 URL 归一化 | 京东 `pcpubliccms/s{size}_jfs` → `/jfs` |

**口径提醒**：`付款人数`在淘宝/天猫等同「已售」；`月收货人数`属 30 天服务端聚合数据，前端拿不到时显示 `—`，不猜数。

---

## 架构

```
manifest.json          MV3 声明：content script / service worker / DNR 规则
script/
  content_scripts.js   路由命中、适配器注入、页面桥（DTS_PING / DTS_ITEM / DTS_RATES）
  service_worker.js    跨域抓取、下载、cookie、标签页
source/
  adapters/            淘宝、京东、1688、抖音、拼多多（_generic 提供通用能力）
  core/                采集、下载、ZIP、评价接口、本地存储、工具函数
  ui/                  详情页面板、下载弹窗、大图预览、买家秀、店铺档案、店铺榜单
  tokens.css           设计变量（颜色 / 圆角 / 按钮高度 / 动效曲线）
page/
  rates.html|css|js    商品评价工作台（四标签页）
  wordcloud.js         Canvas 词云
  rates-polish.css     界面覆盖层
```

设计取舍：

- **不用框架**：面板与工作台都是原生 DOM + 模板字符串，安装包体积保持在 1 MB 内
- **不用 JSZip**：`core/zip.js` 手写 STORE 模式打包，省掉一个 100 KB 依赖
- **下载走 background**：绕开 CORS 与图片防盗链，统一经过 `FetchRequest`
- **视频播放回到商品页**：`pingjia.alicdn.com` 一类 CDN 校验 referer，扩展页直连会卡在 `readyState=0`，改为在商品页内挂一个遮罩播放

---

## 已知限制

- 京东新版详情图由 `api.m.jd.com` 带 h5st 签名异步加载，前端抓不到
- 淘宝/天猫类目以 `根类目 > 子类目` 的 ID 展示，中文名需要类目表
- `月收货人数` 需要服务端聚合，页面没有暴露
- 抖店、拼多多的 DOM 适配为通用实现，选择器可能随站点改版失效
- 部分接口需要登录态；未登录时字段显示 `—`

---

## 开发

```bash
# 生成图标（纯 Node，无依赖）
node tools/gen-icon-prism.js

# 重载已加载的扩展（Chrome 130+ 走 CDP Extensions.loadUnpacked）
node tools/load-ext.js "<扩展目录>" 9222

# 本地联调页面（模拟详情页，带假数据）
node tools/serve.js            # http://localhost:8899/fixture.html?dts_test=jd
```

调试脚本位于 `tools/`，包含面板探针、截图、分页与悬停验证等，不随安装包分发。

---

## 许可

[MIT](./LICENSE)

ShopPrism 只在本地读取当前页面的数据，不上传任何内容到第三方服务器。

---

## 更新记录

### v1.16.1
- **修复评价采集失败**：`page/rates.js` 的 `bindEvents()` 里一处选择器被写成 `$('[data-wf]')`（单元素查询却调 `.forEach`），抛 `TypeError` 导致整个事件绑定中断——评价不再自动采集、底部分页按钮点了没反应。已改回 `$$(...)`，实测恢复「已成功加载：50/100 条」。
- **词云剔除系统默认好评**：`该用户未及时主动评价，系统默认好评` 这类占位文案不再参与词频统计；页面上会提示「已剔除 N 条系统默认好评」。首屏全是占位评价时，词云区域给出「样本不足，可加载下一页」的说明，而不是拿占位词凑图。
- 截图全部按实机重新采集（淘宝 `item.htm?id=1083768594766` 系列）。
### v1.16.2
- **「未标注」其实是差评**：淘宝部分评价的 `rateType` 字段缺失（或为 `0`），旧逻辑一律落到「未标注」，于是「质量太差了粘都粘不上」这类明显差评被标成未标注。现在平台没给类型时按评价文本兜底判一次（差评/中评关键词），并把「未标注」加上 `title` 说明「平台未提供这条评价的类型」。
- 实测同一页：`["好评","好评","差评","差评","好评",…]`，原先两条未标注已正确显示为差评。
### v1.16.3
- **词云里不再出现「及时主动评价 / 未及时主动评价 / 系统默认好评 / 未填写评价内容」**：这些是平台占位文案，先在文本层整段剔除，词频候选再过一层黑名单（评价、默认、系统、未及时、主动、未填写…），最后按句子碎片规则丢掉跨词残片（含「了/的/地/得」且长度 ≥3 的候选）。
- 加了单元测试 `tools/_test-topwords.js`：直接用真实文本跑 `topWords`，6 组用例（占位文案 3 组 + 真实评价 3 组）全部通过；`好评` 这类正常词仍保留。
### v1.17.0
- **打开即全量采集**：去掉「加载下一页 / 自动加载 [x]~[y] 页 / 加载速度」这一整套分页控件，打开评价页直接按接口总页数把所有评价拉回来，底部只留「已成功加载：N/M 条数据」和一行状态（加载中带转圈、完成后打勾显示「已全部加载」）。
- 表格右侧的翻页（‹ 1 / N › 前往）保留，用来浏览已经拉回来的数据，不再触发网络请求。
- 顺带删掉 `loadNext()` / `autoLoad()` / `syncLoadUI()` 里的按钮状态机与三个控件的事件监听，避免残留引用。