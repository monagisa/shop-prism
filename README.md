# ShopPrism

**电商商品素材与评价数据工作台** · Manifest V3 浏览器扩展

[![version](https://img.shields.io/badge/version-1.17.0-0551fd)](https://github.com/monagisa/shop-prism/releases)
[![manifest](https://img.shields.io/badge/Manifest-V3-0f1115)](https://developer.chrome.com/docs/extensions/develop/migrate)
[![license](https://img.shields.io/badge/license-MIT-22c55e)](./LICENSE)

在淘宝/天猫、京东、1688、抖店、拼多多的商品详情页右侧挂一个面板，把这一页的商品字段、主图、视频、SKU 图、详情图、完整评价、买家秀、店铺数据一次收拢，并导出为文件。

数据全部来自当前页面已加载的内容与平台公开接口，不经过任何第三方服务器。

![商品面板](docs/screenshot-panel.png)

---

## 功能

- **商品信息** — 店铺、宝贝 ID、已售、SKU 数、销售额估算、评价数、好评率、收藏人数、问大家人数、付款人数、规格、发货地；数值单位自动补齐，拿不到的字段显示 `—`
- **素材下载** — 主图 / 主图视频 / SKU 图 / 详情图四组，逐张勾选、打包下载，附商品信息 CSV 导出
- **商品评价** — 打开自动采集（首屏 11 页约 550 条，翻到末页点 › 继续加载），13 列表格支持排序、日期与 SKU 筛选、全文搜索、批量下载
- **评价分析** — 好中差结构与趋势、SKU 差评率、问题关键词
- **SKU 分析** — 规格维度勾选、占比饼图、时间轴、SKU 明细
- **词频分析** — Canvas 词云 + 词频排行，占位文案自动剔除，可导出图片
- **买家秀下载** — 按 SKU / 日期归类，图片尺寸可选原图或 800px
- **店铺档案** — 综合体验星级、宝贝质量 / 物流速度 / 服务保障评分、店铺标签
- **店铺榜单** — 店铺商品列表，按销量、收藏排序

### 商品信息

![](docs/screenshot-info.png)

### 商品评价

打开工作台后自动采集，底部显示 `已成功加载：N/M 条数据`；右侧翻页只用于浏览已采集的数据。

![](docs/screenshot-rates.png)

### 评价分析

![](docs/screenshot-analysis.png)

### SKU 分析

![](docs/screenshot-sku.png)

### 下载筛选

按 SKU、评价类型、评价时间三个维度叠加筛选，只影响批量下载与导出，设置存本地。

![](docs/screenshot-dlset.png)

### 下载任务

分阶段进度（下载 → 打包 → 保存）、逐文件状态、失败重试，失败项降级为 `原名(请自行下载).txt`。

![](docs/screenshot-modal-progress.png)

![](docs/screenshot-modal-done.png)

### 店铺档案

![](docs/screenshot-shopcard.png)

---

## 安装

1. 下载 [Release](https://github.com/monagisa/shop-prism/releases) 中的 zip 并解压（目录内应直接看到 `manifest.json`）
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`）
3. 开启右上角「开发者模式」
4. 点击「加载已解压的扩展程序」，选择解压后的目录

要求 Chrome / Edge 104+。更新扩展后需重载扩展并刷新商品页。

---

## 工具栏 popup

点扩展图标弹出的小窗口只做三件事，不再铺满跳转入口：

1. **当前页状态**（置顶，带左侧状态色条）：识别到面板显示绿色「素材面板已就绪」，
   加载中显示橙色并给「刷新」按钮，不支持则灰色说明该开什么页面
2. **常用平台** 6 个（淘宝 / 天猫 / 京东 / 1688 / 拼多多 / 抖音），其余折进「更多平台」
3. **商家后台** 10 个默认折叠

原来的版本把 12 个买家端 + 10 个商家端全部铺开，还要滚很久才能看完，
状态反而被挤到最上面一小行。现在默认高度约 400px，一屏看完。

---

## 支持页面

面板分两种模式，路由由 `source/adapters/registry.js` 决定（41 条规则 / 270 个 host 片段）。

### 素材面板（商品详情页）

| 平台 | 详情页 URL |
| --- | --- |
| 淘宝 / 天猫 | `item.taobao.com/item.htm?id=…`、`detail.tmall.com/item.htm?id=…`、天猫超市 / 天猫国际 / 大药房 / 飞猪 |
| 京东 | `item.jd.com/<数字ID>.html`、`item.jd.hk`、`i-item`、`ic-item`、`npcitem.jd.hk`、大药房 `item.yiyaojd.com`、京东健康 `item.jkcsjd.com` / `item.jingdonghealth.cn` |
| 1688 | `detail.1688.com/offer/<数字ID>.html`、`m.1688.com/offer/…` |
| 抖音 | `haohuo.jinritemai.com/…/detail?id=…` —— **网页端无数据，见下方说明** |
| 拼多多 | `mobile.yangkeduo.com/goods.html?goods_id=…`、`pifa.pinduoduo.com/goods/<ID>` |
| 小红书 | `www.xiaohongshu.com/goods-detail/<ID>` |
| 跨境 | Temu / eBay / Shopee / Lazada / Ozon / 速卖通 / 阿里巴巴国际站 / TikTok Shop |
| 其他 | 纺织宝 / 3e3e / 微商赢 / 慧聪 / 79 个杂项 host 的通用兜底 |

评价、买家秀、店铺档案依赖登录态与平台接口。

### 数据页面板（商家后台 / 列表页）

抖店、拼多多商家、生意参谋、电商罗盘、千牛、京麦、1688 工作台、万相台、千川、百应、灰豚、
小红书商家后台（ark/pgy/ad）等 **21 条规则**。这些页面没有商品素材可抓，面板改成：

- 扫描当前页所有表格 → 单表复制（TSV）/ 单表导出 CSV / 全部合并导出
- 后台多是异步渲染，表格出现后自动补扫
- 任意页面加 `?sp_data=1` 也能强制开出来

**素材页不是详情页时自动降级成数据页**——淘宝搜索页、京东列表页不会挂一个空面板，
而是变成「抓这一页的商品表格」。

---

## 抖音为什么做不了

抖音跟其他平台不一样，**不是接口没调通，是平台不向网页开放商品数据**。2026-12 实测：

| 尝试 | 结果 |
| --- | --- |
| `haohuo.jinritemai.com/views/product/item2?id=…` | 「页面已下线，当前版本过低」 |
| `haohuo.jinritemai.com/ecommerce/trade/detail/index.html?id=…` | 「请使用抖音APP扫码」+「检测到当前环境存在安全风险」 |
| 同上，换成 iPhone Safari 的 UA | 一样是扫码页 |
| `POST haohuo…/aweme/v2/shop/promotion/pack/h5/` | HTTP 200 但**空响应**（被 `__ac_intercepted_fetch` 风控接管，要 `bdms` 算 a_bogus） |
| `POST ecom.ecombdapi.com/aweme/v2/shop/promotion/pack/detail/` | `14001006 参数不合法` |
| `buyin.jinritemai.com/dashboard/…`（精选联盟后台） | 302 到抖音电商官网，**账号无达人权限** |

抖音商品详情只在 APP 内展示，网页端对所有人都是扫码引导页。唯一有数据的入口是
精选联盟后台（店透视的抖音模块就是打那里），需要达人账号。

所以插件在抖音页面上**不挂面板**，只在左下角给一条说明，避免出现一个全是「—」的空面板
让人以为插件坏了。

---

## 一条硬规则：插件绝不滚动、绝不点击页面

这是踩过坑之后定下的。早期为了让懒加载的图出来，适配器里有「滚到页面底部再滚回来」的代码，
用户看到的现象是**页面自己一直往下滑**，滚到底还会撞上推荐位的「售罄」商品——像插件卡了。

现在所有 `window.scrollTo` 已从 `jd.js` / `taobao.js` / `intl.js` 里删干净，一条不留。
`scrollIntoView` 只在面板自己的弹窗里用（大图预览、表格定位），不碰宿主页面。

拿不到的数据靠这两条补，而不是靠动页面：

| 平台 | 详情图来源 |
| --- | --- |
| 淘宝/天猫 | mtop 的 descV8 接口（`startDescFetch`），不依赖滚动 |
| 京东 | `api.m.jd.com/description/channel`（需 h5st 签名，实测 19 张，比滚屏逼出来的 17 张还全） |
| 1688 | `context.result...detailUrl` 远程抓 HTML |
| 拼多多 | `/proxy/api/reviews/...`（评价）、DOM（详情图） |
| Temu | `window.rawData.store` 优先，DOM 兜底 |

用户自己滚动页面时，DOM 里的懒加载属性（`data-lazyload-org-src` 等）会自然出现，
面板重采时就能读到——**用户滚可以，插件滚不行**。

---

## 京东签名踩过的一个坑（值得记）

删掉滚屏后，京东详情图从 17 张直接掉到 0——因为它的详情图只在接口里，DOM 靠懒加载。

接口要 `h5st` 签名，只能借页面的 `window.PSign` 算。桥写好了、手动测也能出签名，但走桥永远 `no-h5st`。查了半天发现是**传参多包了一层**：

```js
// 错：桥收到的是 { payload: { payload: sign } }，取 o.body 永远是空
callPage('jdSign', { payload }, 30000);

// 对：callPage 的第二个参数会原样成为桥的 m.payload
callPage('jdSign', payload, 30000);
```

桥内部拿到 `o.body` 是空 → SHA256 空串 → PSign 返回原参数而不是 h5st → 签名必失败。

顺带还修了两处时序问题：
- `waitPSign` 从 8s 放宽（京东风控 SDK 异步加载，面板挂载时常常还没就绪）
- 桥里签名失败不再一次就认输，改成重试 6 次（每次 2.5s 超时）

修完：京东详情图 **19 张**，比原来滚屏逼出来的 17 张还多，而且页面一动不动。

---

## 数据来源

| 数据 | 来源 |
| --- | --- |
| 标题 / 店铺 / 规格 / 发货地 | 页面 DOM 与内嵌 JSON，多选择器兜底 |
| 价格 / 已售 / SKU 数 | 页面 `priceVO` 等内嵌数据 |
| 收藏人数 / 好评率 / 店铺评分 | `mtop.taobao.detail.getdetail`、页面 `rateVO` / `storeCardVO` |
| 完整评价 | 淘宝 `mtop.taobao.rate.detaillist.get`、京东 `club.jd.com`、1688 `mtop…queryItemRatedListV2`、拼多多 `GET /proxy/api/reviews/{id}/list` |
| 评价类型 | 接口 `rateType`；缺失时按评价文本兜底判定（拼多多接口不返回星级，统一标为「未标注」） |

口径说明：`付款人数`在淘宝/天猫等同「已售」；`月收货人数`属服务端 30 天聚合数据，取不到时显示 `—`。

---

## 架构

```
manifest.json            MV3 声明（权限、content_scripts 注入的 js/css 清单）
popup.html / popup.js    工具栏弹窗：当前页状态 + 精简入口（不含业务逻辑）

script/
  content_scripts.js     引导器：查注册表 → 判定 detail/data 模式 → 挂对应面板
  service_worker.js      后台：跨域抓取（FetchRequest）、批量下载、存储

source/adapters/         —— 一个平台一个文件，统一实现 extract() 返回同一份结构
  registry.js            平台注册表（41 条规则，由 dts-reverse/tools/gen-registry.js 生成）
  _generic.js            通用采集器（选择器配置 + 页面内嵌数据 + 图床归一化）
  taobao.js  jd.js  ali1688.js  pdd.js  xhs.js  douyin.js
  intl.js                跨境与其他 13 个平台的配置表（Temu 有专属分组逻辑）

source/page/             —— 注入到页面主世界的桥（content script 读不到的变量从这儿拿）
  mtop.js                淘宝/1688：借 window.lib.mtop 代发，页面自带签名
  jd.js                  京东：借 window.PSign 算 h5st + getJsToken 取设备指纹
  probe.js               通用：按路径读 window 上的任意全局（拼多多 rawData、Temu rawData 等）

source/core/             —— 无 UI 的纯逻辑
  util.js                选择器取值、主世界桥调用、后台调用、图片 URL 归一化
  rate.js                评价采集：四个平台分支（jd / taobao / ali1688 / pdd）
  downloader.js          下载、打包、文件名规则
  zip.js                 ZIP 打包（STORE 模式，自实现，不引 JSZip）
  store.js               面板状态与设置（localStorage）

source/ui/               —— 注入到页面的 UI（都是原生 DOM，无框架）
  panel.js               素材面板 #dts_item（信息 / 工具箱 / 图片分组 / 下载）
  datapanel.js           数据页面板（抓当前页表格导 CSV）
  modal.js               下载任务弹窗
  preview.js             大图预览
  buyershow.js           买家秀下载设置
  analysis.js            评价分析（面板内的简版）
  shopcard.js            店铺档案
  shoprank.js            店铺榜单

page/                    —— 独立扩展页（iframe 里的全屏工作台）
  rates.html/js          评价工作台：四标签页（下载 / 分析 / SKU / 词频）
  rates.css              基础样式
  rates-polish.css       覆盖层（优先级更高，改样式先看这个）
  wordcloud.js           Canvas 词云

source/tokens.css        设计令牌（颜色、圆角、按钮高度、缓动），改主题只改这里
source/style.css         面板与弹窗的基础样式
source/style-buyershow.css  买家秀 / 评价分析弹窗的样式
```

设计取舍：

- 不引入前端框架，面板与工作台均为原生 DOM，安装包保持在 1 MB 量级
- 不依赖 JSZip，ZIP 打包由 `source/core/zip.js` 实现（STORE 模式）
- 媒体下载统一经 background 抓取，绕开 CORS 与图片防盗链
- 评论视频在商品页内播放：CDN 校验 referer，扩展页直连会卡在 `readyState=0`
- **平台路由全部来自注册表**，不再手写 host 正则；加平台 = 改配置表，不动路由代码
- **接口只做增量**：`extract()` 永远先返回 DOM，接口结果回来后再触发面板刷新，
  所以网络慢或签名失败都不会让面板卡住（京东/拼多多都是这个模式）

---

## 已知限制

- 京东新版详情图由 `api.m.jd.com` 带签名异步加载，前端抓不到
- 淘宝/天猫类目只拿到类目 ID，中文名需要离线类目表
- `月收货人数` 需要服务端聚合，页面未暴露
- 抖店、拼多多的适配为通用实现，选择器可能随站点改版失效
- 部分接口需要登录态，未登录时字段显示 `—`

---

## v1.19.0：按店透视 43 个模块重做覆盖 —— 注册表 + 双面板

上一版是「5 个平台 + 一个素材面板」。这一版把店透视逆向出来的 43 个模块全部纳入路由，
并按「有没有素材可抓」分成两种面板。

### 1. 平台注册表（`source/adapters/registry.js`）

路由不再是 `content_scripts.js` 里手写的几个正则，而是一张**由逆向产物生成的表**：

```
dts-reverse/tools/gen-registry.js
  读 worker.json 的 43 个模块 host 规则
  → 归一化成 41 条注册项 / 270 条 host 规则
  → 输出 source/adapters/registry.js
```

每条注册项 = `{ name, mode, adapter, hosts[] }`，匹配方式和店透视一致：**URL 子串命中**。
顺序有意义——detail 类排在 data 类前面，先命中先用。

为什么用子串而不是 hostname：店透视很多规则带路径（`//sycm.taobao.com/portal`、
`//www.douyin.com/goods/`），只比 hostname 会漏。

### 2. 两种面板

| 模式 | 用在 | 面板做什么 |
| --- | --- | --- |
| `detail` | 20 条商品详情规则 | 素材面板：主图 / 主图视频 / SKU 图 / 详情图 + 商品信息 + 评价分析 |
| `data` | 21 条商家后台规则 | **数据页面板**：扫描当前页所有 `<table>`，单表复制 / 单表导出 CSV / 全部合并导出 |
| `off` | 抖音视频页、已下线的 amazon / tk_affiliate | 不注入 |

数据页面板是为商家后台单独做的（`source/ui/datapanel.js`）：

- 识别 `<table>` 与 `[role=table]`，自动处理 `colspan` 补齐、去空行、去重复表
- 复制成 TSV（直接粘进 Excel）/ 导出 CSV（带 BOM，中文不乱码）
- 后台页面多为异步渲染，所以挂了个 MutationObserver，表格出现后自动补扫
- 任意页面加 `?sp_data=1` 也能强制开出来

**detail 页不是详情页时自动降级成数据页**——比如淘宝搜索页、京东列表页，
原本会挂一个空面板，现在直接变成「抓这一页的商品表格」，反而更有用。

### 3. 京东接口化（`source/page/jd.js`）

逆向 `jd_detail` 时发现它的 h5st 签名是**页面内借京东自己的 `PSign` 算的**，不是走服务端：

```js
window.PSign.sign({appid, functionId, body, t}).then(r => r.h5st)
```

所以我们加了一个主世界桥 `source/page/jd.js`，和淘宝那个 mtop 桥同一套 postMessage 协议：

```
content script --postMessage(jdSign)--> 主世界 window.PSign.sign()
content script <--postMessage(h5st)-----
```

拿到 h5st 后，请求走 background 的 `FetchRequest`（带 referer + cookie，绕 CORS）。
用到的接口：

| 接口 | 拿什么 |
| --- | --- |
| `api.m.jd.com/description/channel` | 详情图（不用再点「商品详情」tab） |
| `api.m.jd.com/ware/image/getPlayUrl` | 主图视频 |
| `api.m.jd.com/ware/comment/getCommentList` | 评价（比 `club.jd.com` 更全） |

接口失败一律静默退回 DOM，所以「接口没通」不会导致面板空白，只是回到老行为。

### 4. 拼多多接口化（`source/adapters/pdd.js`）

| 站点 | 接口 |
| --- | --- |
| `pifa.pinduoduo.com` | `POST /pifa/goods/queryGoodsDetail`、`/pifa/goods/queryGoodsPropertyInfo`（只有 2 个） |
| `mobile.yangkeduo.com` | `GET /proxy/api/api/caterham/query/goods_detail_with_tags` |

返回结构没有公开文档，所以用「深搜图床 + 深搜字段名」的方式取：把所有 `pddpic/yangkeduo`
图床地址捞出来，再按 `gallery` / `topGallery` 分组切主图与详情图。取不到就退回原来的选择器。

### 5. 拼多多评价（`source/core/rate.js` → `fetchPddRates`）

商品详情接口已经加密化了（混淆路径 + 加密 body，要 `anti_content`），但**评价接口没有**，
可以直接打：

```
GET https://mobile.yangkeduo.com/proxy/api/reviews/{goodsId}/list?page=N
```

真机摸出来的约束（都写进代码注释了）：

| 约束 | 说明 |
| --- | --- |
| 分页参数只在 query | body 里传 `page` / `pageSize` 一律无效，只有 `?page=N` 生效 |
| 每页固定 10 条 | `pageSize` 改不动，50 条要翻 5 个底层页再拼 |
| 50 页封顶 | 第 50 页还有数据，第 51 页返回空 → 单商品最多 500 条 |
| 不需要 anti-content | 与商品详情接口不同，带 cookie 直接 GET 即可 |
| 是全量评价 | 400 条连翻无重复，含大量「默认好评」短评 |
| **不给星级** | `stars` 恒为 0，所以评价类型只能是「未标注」，好评率算不出来 |

因为不给星级，评价分析页里好/中/差三个卡片会显示 `—` 而不是 `0%`——
显示 0% 会让人误读成「全是差评」。

**批发站（`pifa.pinduoduo.com`）怎么取评价**：它自己的 `/pifa/goods/queryGoodsReviewList`
和商品详情接口一样要 `anti_content`，一律回 `40001`。但 pifa 与 H5 站共用同一套 `goodsId`，
所以统一打 H5 的评价接口——content script 直连跨域会被拦成 `403`，
改走 background（`<all_urls>` 权限，不受 CORS 限制），带 cookie 请求即得 200。

### 6. Temu 的真机适配（`source/adapters/intl.js` → `temuGroupInto`）

Temu 是跨境里第一个真机跑通的（2026-12，过了人机验证后实测）。它的坑很典型：

| 坑 | 表现 | 解法 |
| --- | --- | --- |
| class 全是哈希 | `_18lG-4NT` / `_22_BWn2A`，语义选择器全失效 | 不认 class，改用属性 + 结构 |
| 图片真懒加载 | 不滚动就 `naturalWidth=1`、`top=0`，主图和详情图分不出 | **不滚动页面**，只用当前 DOM 状态分组；用户滚过的部分位置生效，没滚过的按 DOM 顺序切 |
| 真实地址在 `data-src` | `src` 是 base64 占位 gif | 读 `data-src`，图床 `img.kwcdn.com` / `commimg.kwcdn.com` |
| 广告图混入 | `/upload_aimg/rec/`、`/upload_commimg/frontpage/` 不是商品图 | 只留 `/product/fancy/` 路径 |
| 字段也是哈希 | 「已售 367件」「107条评价」抓不到 | 正文正则兜底，取不到就留 `—`，不编假值 |
| **中英文混排** | 同一 URL 有时中文有时英文（`lang="en"`），只写中文正则会让字段全变 `—` | 每个字段都备中英两套正则：`已售/Sold`、`条评价/reviews`、`品牌/Brand` |

分组规则：`top < 900` 算主图、其余算详情图；位置判断失效时退回按 DOM 顺序切一刀
（Temu 的 DOM 顺序是主图在前、详情图在后）。

**这里踩过一个坑**：最初为了让懒加载的图全部出来，采集时会「滚到页面底部再滚回来」。
结果用户看到的是页面自己一直往下滑，还撞上推荐位的「售罄」商品。现在**绝对不滚用户的页面**——
代价是没滚到过的详情图不会渲染，所以详情图数量取决于用户自己滚到了哪里。

实测结果：标题 / 店铺（巧姨）/ 已售（367件）/ 9~10 张主图 / 10~22 张详情图，缩略图正常显示。
`SKU图` 为 0 是正常的——这个商品的型号是纯文字（M/L/10件），没有图。

---

### 7. 店透视的 Temu 模块到底怎么做的（对照结果）

翻了它的 `temu_detail` 模块，核心就一句：

```js
getRawData() { return window.rawData?.store || {}; }
const e = t.goods || {};
const n = (e.gallery || e.bannerList || []).map(...)   // 主图
```

**它读的是 `window.rawData.store`**，不是 DOM 选择器。这个思路对，我们照做了
（`temuRawGoods()` 走 probe 桥取主世界数据，rawData 优先、DOM 兜底）。

但照抄它的 DOM 部分没有意义，两个原因：

1. **它的选择器已经失效**。它写的是 `#leftContent img` / `#rightContent img`，
   我在这台机器的 Temu 商品页上实测：`#leftContent` 和 `#rightContent` 都是 **0 个元素**。
   Temu 改版了，它自己也跑不通。
2. **rawData 是 mobx 状态容器，初始是空的**。实测 `galleryStore` 只有
   `{translationImageMap:{}, isTranslate:false}`、`reviewStore.renderReviewInfo` 也是 `{}`。
   数据要等页面自己加载才填进去，所以它只能当「优先源」，拿不到还得靠 DOM。

结论：店透视在 Temu 上并不比我们强多少——它有 rawData 兜底，我们也有；
它的 DOM 选择器失效了，我们的位置/顺序分组反而还能用。

---

### 8. 跨境与其他 12 个平台（`source/adapters/intl.js`）
逆向确认这些模块的自有数据接口是 **0**，全靠 DOM，所以用一张配置表生成适配器：

Temu / eBay / Shopee / Lazada / Ozon / 速卖通 / 阿里巴巴国际站 / TikTok Shop /
纺织宝 / 3e3e / 微商赢 / 慧聪 / 其他杂项兜底。

每个平台只写「标题 / 店铺 / 价格 / 主图 / SKU 图 / 详情图 选择器 + 图床正则 + ID 提取」，
13 个平台一共一个文件。小红书单独一个（`xhs.js`），因为它把数据塞在 `__INITIAL_STATE__` 里。

### 6. 覆盖总表

| 类别 | 数量 | 说明 |
| --- | --- | --- |
| 素材面板平台 | 12 | 淘宝/天猫、京东（含大药房/京东健康/国际站）、1688、抖音、拼多多、小红书、Temu、eBay、Shopee、Lazada、速卖通、Ozon |
| 数据页面板 | 21 条规则 | 抖店、拼多多商家、生意参谋、电商罗盘、千牛、京麦、1688工作台、万相台、千川、百应、灰豚… |
| 不注入 | 3 | 抖音视频页、`amazon_detail`、`tk_affiliate`（后两个在店透视现网也已下线） |

### 7. 验证（真机）

用独立的 Chrome profile（`F:\program\webcut\.chrome-profile`，端口 9446）登录后实测：

| 平台 | 结果 |
| --- | --- |
| 淘宝/天猫 `1068511548637` | ✅ 主图 1 / SKU 图 8 / **详情图 23**（mtop 接口）/ SKU 数 64 / 评价 100+ / 收藏 456 |
| 京东 `100254674410` | ✅ 主图 6 / 视频 1 / SKU 6 / 详情 17，标题、店铺、已售 1万+、销售额约 348 万全部正确 |
| 拼多多批发 `gid=142350855` | ✅ 主图 8 / SKU 图 10 / 详情 9 / 店铺「腾鑫劳保用品经营部」/ 已售 83.3万+ |
| 拼多多 H5 `goods_id=142350855` | ✅ 标题、**详情图 10**、SKU 数 20（内嵌数据）；主图只能拿到 2 张 |
| 抖音 haohuo | ❌ 实测不可用：网页端强制扫码跳 APP（详见「抖音为什么做不了」） |

真机联调暴露并修掉的三个问题：

1. **`makeAdapter` 没有暴露 `idFromUrl`** —— pdd 适配器调用它直接抛 `TypeError`，
   面板永远停在「正在解析当前页面…」。已在 `_generic.js` 补上。
2. **拼多多批发站选择器全错** —— 主图的 class 挂在 `<img>` 自己身上（`img.goods-img`，
   不是 `[class*="goods-img"] img`）；详情图在 `.detailContent` 的 `img.goodsIntroImg`；
   店铺名在 `a.goods-link`；销量文案「已售83.3万+件」要剥前后缀。
3. **拼多多 H5 的 class 全是哈希值**（`txzZKbJX` 这种），DOM 选择器根本不可用。

### 8. 拼多多两条路的实测结论

- **批发站（pifa）**：接口 `POST /pifa/goods/queryGoodsDetail` 返回 `{"error_code":40001}`，
  需要 `anti_content` 风控参数，页面也没有暴露生成器 → **只能走 DOM**（现在 DOM 已经够用）。
- **H5 站**：店透视那个 `caterham/query/goods_detail_with_tags` 接口**已经失效**（返回 `{}`）。
  现网改成混淆路径 + 加密 body（`/proxy/api/rghnw/qdqf/brgw`，body 是 `{"d":"eJNmRId4…"}`），
  复刻代价太大。改走**页面内嵌数据** `window.rawData.store.initDataObj`：
  `goods.detailGallery` 给 10 张详情图、`goods.skus` 给规格数、`goods.goodsName` 给标题。
  主图 SSR 只给 1 张，其余在加密接口里，所以 H5 的主图只能拿到 2 张。

### 9. 新增：通用页面数据桥 `source/page/probe.js`

很多平台把数据挂在 `window` 全局上，隔离世界的 content script 看不到。加了一个按路径取值的桥：

```
content script --{type:'probe', path:'rawData.store.initDataObj'}--> 主世界
                <--{ok, data}------------------------------------------
```

坑：不能直接 `JSON.stringify`——拼多多的 mobx store 里有「长得像 Date 但不是 Date」的对象，
stringify 内部调它的 `toJSON` → `toISOString` 会抛错。所以桥里先手工深拷贝成纯数据
（只留 string/number/boolean/数组/纯对象，Date 转字符串，函数和 DOM 丢掉），再序列化。

这个桥是通用的：以后接小红书 `__INITIAL_STATE__`、或任何平台的内嵌数据都直接用它。

### 10. 京东接口化的真实收益（需要更正上一版的说法）

签名确实通了：`window.PSign` 存在，桥返回真实 `h5st`，`description/channel` **HTTP 200**，
响应 `content` 里有 7 个 `imgzone` 图床地址。

**但这个商品的 DOM 本身就有 17 张详情图，接口只给 7 张。** 合并逻辑是取多的，所以保留 DOM 的 17 张
——接口在这类商品上没有带来提升。它只在「详情区不渲染、必须点 tab 才出图」的商品上才有价值。
上一版说的「京东接口化收益最大」是过度乐观，这里更正。

---

## v1.18.0：平台覆盖修复 + 快捷访问重做

### 1. 「只有淘宝能用」的真正原因：打包漏了一个文件

`source/adapters/_generic.js` 是京东 / 1688 / 抖音 / 拼多多四个适配器的共同基座，四个文件都是

```js
import { makeAdapter } from './_generic.js';
```

而 1.15~1.17 的安装包里**没有这个文件**（打包时被当成 `_` 开头的私有文件过滤掉了）。于是：

```
进京东商品页 → 动态 import('source/adapters/jd.js')
             → jd.js 再 import './_generic.js' → 404
             → boot() 抛异常 → 被 catch 吞掉，只 console.warn
             → 用户看到的就是「面板没出来」，也就是「只有淘宝能用」
```

淘宝能活下来，只是因为它没走 `_generic`（taobao.js 自带一套解析）。

修法：把 `_generic.js` 补回包内，并**把静默失败改成看得见的提示**——适配器加载失败或面板挂载失败时，页面左下角弹一条可点掉的深色提示，写明是哪个平台、失败在哪一步，不再只往 console 里丢一行。

> 打包校验（可复现）：
> ```bash
> node -e "…遍历所有 js，检查每个相对 import 目标是否存在…"   # 修复前 4 处 MISSING，修复后 0
> ```
> 另外用 DOM 桩在 Node 里逐个 `import()` 五个适配器并调用 `extract()`，五个都能正常返回对象。

### 2. 路由判定放宽（能挂的页面更多，不该挂的仍不挂）

| 平台 | 之前漏掉 / 误判 | 现在 |
| --- | --- | --- |
| 淘宝 | 只认 `detail.tmall` 开头 + `item.taobao` | 补 `item.m.` / `h5.m.` / `world.` / `chaoshi.detail` / `detail.m.tmall` |
| 京东 | 不认 `item.jd.hk` | 认 `item.jd.com`、`item.jd.hk`、`item.m.jd.*` |
| 1688 | — | 补 `detail.m.1688.com` |
| 抖音 | `www.douyin.com/video/…` 也会注入（页面上没有商品数据，面板是空的） | 只认 `haohuo.` 与 `/goods/`、`/product/`、`/shop/`、`?goods_id=`；抖店后台（`fxg` / `buyin`）不注入 |
| 拼多多 | `yangkeduo.com` 规则没锚定 | 锚定为 `(^|\.)yangkeduo\.com$`，并补 `pifa` 批发详情 |

详情页判定改成每个平台一个独立函数（`DETAIL[hit.key]()`），用 21 条真实 URL 跑过用例：
淘宝/天猫/天猫超市/天猫国际、京东/京东国际、1688 PC+移动、抖音精选+商城详情、拼多多 H5+批发 判定为「可采集」；
淘宝首页/搜索页、京东首页、抖音视频页、抖店后台、拼多多商家后台、生意参谋、灰豚 判定为「不注入」，全部符合预期。

### 3. 快捷访问：抖店的链接根本指错了地方

点 popup 里的「抖店」原来打开的是 `https://fxg.jinritemai.com`。实测这个根域返回的是**抖店官网（商家入驻介绍页）**——

```
<title>抖店官网 - 抖音小店，抖音电商官方商家入驻平台登录入口</title>
静态资源: .../ecom/fe-merchant-settle-pc/...   ← 入驻落地页那套
```

真正的商家工作台是 `https://fxg.jinritemai.com/ffa/mshop/homepage/index`（React 应用壳 + argus CSP）。这就是「点了没效果」的直接原因。

现在入口分成两组，URL 全部改成**真正的工作台路由**，不再是官网首页：

| 组 | 入口 |
| --- | --- |
| 买家端（进商品页即可采集） | 淘宝、天猫、京东、1688、抖音、拼多多 |
| 商家端（仅跳转，不采集） | 抖店 `/ffa/mshop/homepage/index`、拼多多商家 `/home/`、生意参谋 `/portal/home.htm`、电商罗盘 `/shop`、千牛 `/home.htm`、京麦 `shop.jd.com`、1688 工作台 `work.1688.com`、拼多多推广 `yingxiao.pinduoduo.com`、灰豚数据 |

商家端卡片文字刻意做成灰色，组标题挂「仅跳转」标签，避免和可采集入口混淆。

### 4. popup 顶部直接回答「什么情况下能用」

新增一块**支持矩阵**，把每个平台可用的详情页 URL 形态直接列出来，并写明：

- 需要已登录、且打开的是商品详情页；列表页 / 搜索页 / 首页不会注入
- 商家后台只做跳转不采集

当前页状态也不再是简单的「支持 / 不支持」两种，而是四种：

| 状态 | 文案 |
| --- | --- |
| 绿 | 已识别 京东 商品详情页，右侧面板已就绪 |
| 黄 | 已识别 京东 商品详情页，面板正在加载；若一直没出现，刷新一次页面 |
| 黄 | 当前在 京东 站内，但不是商品详情页 —— 打开具体商品后才会出现面板 |
| 灰 | 商家后台页面：插件不做采集（这里没有商品详情素材），上方入口仅用于跳转 |

状态优先通过 `chrome.tabs.sendMessage({action:'DTS_PING'})` 问页面里的 content script（能区分「是详情页」和「面板真的挂上了」），拿不到回包再退回按 hostname 判断。`DTS_PING` 的返回里因此新增了 `label` / `mounted` / `detail` 三个字段。

### 5. 对齐店透视的模块路由表（本地逆向产物 `dts-reverse`）

`dts-reverse/remote/worker_*_sanity.json` 是店透视下发的模块路由表，一共 **44 个模块**，每个模块用 `host[]` 子串匹配决定在哪些页面注入。对照之后能看清两件事：

**（一）店透视「能用」的范围比我们大得多，但它做的是数据，我们做的是素材**

| 店透视模块 | 覆盖页面 | 我们 |
| --- | --- | --- |
| `tb_detail` | 淘宝/天猫/天猫国际/大药房/飞猪详情，**外加 `s.taobao.com/search` 搜索页** | 详情页 ✅，搜索页 ❌（列表页没有单个商品的素材） |
| `tb_shop` / `tb_trade` / `tb_sycm` / `tb_alimama` / `tb_liveplatform` | 店铺页、卖家中心、千牛、生意参谋、万相台、直播大屏 | ❌ 全部依赖服务端指数还原，本版不做 |
| `jd_detail` | `item.jd.com`、`item.jd.hk`、`i-item`、`ic-item`、`npcitem`、**`item.yiyaojd.com`（大药房）、`item.jkcsjd.com`、`item.jingdonghealth.cn`**、`search.jd.com` | 详情页 ✅（**这次补上了大药房 / 京东健康 / i-item 三个域**），搜索页 ❌ |
| `ali_detail` | `detail.1688.com/offer/` + 1688 搜索页 / 订单页 | 详情页 ✅ |
| `pdd_mobile` / `pdd_pfdetail` | `mobile.pinduoduo.com`、`mobile.yangkeduo.com`、`pifa.pinduoduo.com` | ✅ 完全一致 |
| `pdd_sycm` / `pdd_yingxiao` | 拼多多商家后台、推广后台 | ❌ 商家端不采集 |
| `douyin_detail` / `dy_web` / `dy_trade` / `dy_compass` / `dy_ocean` / `dy_strategy` | 精选商品、抖音网页版/直播、抖店后台、罗盘、千川、策略 | 只做 `haohuo` + `douyin.com/goods` ✅；后台一律 ❌ |
| `xhs_platform` / `amazon_*` / `shopee_*` / `lazada_*` / `ebay_*` / `temu_*` / `ozon_*` / `tiktok_*` / `smt_detail` / `alibaba_detail` | 小红书、亚马逊、Shopee、Lazada、eBay、Temu、Ozon、TikTok、速卖通、国际站 | ❌ 暂不支持 |

**（二）商家后台（抖店 / 拼多多商家 / 生意参谋 / 罗盘）店透视是能用的**——它靠服务端指数还原和接口聚合。
我们的插件全部在页面内解析，那些页面没有商品素材可抓，所以只能做跳转。这一点在 popup 里写明了，不让用户误以为是 bug。

顺带确认了一件事：`pdd_mobile` 的 host 就是 `mobile.pinduoduo.com` + `mobile.yangkeduo.com`，和我们原来的判断一致，说明拼多多那条路是对的——之前它不工作纯粹是因为缺 `_generic.js`。

### 6. 本次的验证边界（别当成已经全平台真机跑过）

| 项 | 结论 |
| --- | --- |
| 5 个适配器能否加载并执行 `extract()` | ✅ Node + DOM 桩实测通过 |
| 21 条 URL 的路由 / 详情页判定 | ✅ 跑真实代码通过（现有 27 条用例，含京东大药房 / 京东健康 / i-item） |
| popup 布局与状态分支 | ✅ 无头 Chrome 截图核对 |
| 淘宝/天猫 真机采集 | ✅ 1.14~1.17 期间已实测（未改动） |
| 京东 真机采集 | ⚠️ 历史实测过，本次仅恢复其依赖；本机复测被登录墙拦住（`<title>京东-欢迎登录</title>`） |
| 1688 / 抖音 / 拼多多 真机采集 | ⚠️ 未验证：本机访问详情页均落到登录页。选择器是通用实现，站点改版可能失效——真机上如果某类图抓不到，优先看选择器 |

---

## 开发

```bash
node tools/gen-icon-prism.js            # 生成图标
node tools/load-ext.js "<扩展目录>" 9222  # CDP 重载扩展
node tools/serve.js                     # 本地联调页 http://localhost:8899/fixture.html
node tools/_test-topwords.js            # 词频算法单测
```

---

## 许可

[MIT](./LICENSE)
