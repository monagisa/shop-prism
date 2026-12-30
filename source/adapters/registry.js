/**
 * registry.js —— 平台注册表（由 dts-reverse/tools/gen-registry.js 生成，不要手改）
 *
 * 来源：43 个模块的 host 规则表。
 * mode: detail = 素材面板 / data = 数据页面板 / off = 不注入
 *
 * 匹配方式：把 hosts 里的字符串当作「URL 子串」逐个 includes。
 * 顺序有意义：先匹配到的生效，所以 detail 类排在 data 类前面。
 */

export const MODULES = [
  /* ------------------------------------------------------------------
   * 订单页商品卡片——手加
   *
   * 淘宝订单页的商品卡片含 ID/名称/价格/图片/时间，支持时间筛选。
   * 我们的数据面板只扫 <table>，订单列表是 div 卡片 → 永远 0 张表。
   * 这里改用 list 模式复用「链接反推卡片」扫描器。
   *
   * 必须排在最前：ali_detail 的 hosts 里含 order.1688.com，
   * tb_trade 的 hosts 里含 trade.taobao.com，排在后面会被它们抢走。
   * ------------------------------------------------------------------ */
  {
    name: "order_taobao",
    mode: "list",
    adapter: "list",
    hosts: ["//trade.taobao.com/trade/itemlist", "//buyertrade.taobao.com/trade/itemlist"]
  },
  {
    name: "order_1688",
    mode: "list",
    adapter: "list",
    hosts: ["//order.1688.com/order/", "//trade.1688.com/order/"]
  },

  /* ------------------------------------------------------------------
   * 国内批发 / 垂类电商——手加，不来自 worker.json
   *
   * 这批站点（新款网/聚衣网/找家纺/
   * 苏宁/当当/童商网/59货源/唯品会…），国内做「找货、铺货」的人在用，
   * 我们之前一个都没有，这些站点会掉进 intl 兜底或干脆不注入。
   *
   * 统一走 adapters/domestic.js（一张配置表，按 host 选）。
   * 必须排在 intl 兜底之前。
   * ------------------------------------------------------------------ */
  {
    name: "dom_17zwd",
    mode: "detail",
    adapter: "domestic",
    hosts: ["17zwd.com", "xingfujie.cn", "juyi5.cn", "zhaojiafang.com"]
  },
  {
    name: "dom_suning",
    mode: "detail",
    adapter: "domestic",
    hosts: ["suning.com"]
  },
  {
    name: "dom_dangdang",
    mode: "detail",
    adapter: "domestic",
    hosts: ["dangdang.com"]
  },
  {
    name: "dom_59ds",
    mode: "detail",
    adapter: "domestic",
    hosts: ["59ds.com"]
  },
  {
    name: "dom_5ts",
    mode: "detail",
    adapter: "domestic",
    hosts: ["5ts.com"]
  },
  {
    name: "dom_vip",
    mode: "detail",
    adapter: "domestic",
    hosts: ["vip.com"]
  },
  {
    name: "list_yiwugo",
    mode: "list",
    adapter: "list",
    hosts: ["//www.yiwugo.com/search", "//yiwugo.com/search"]
  },
  {
    name: "dom_yiwugo",
    mode: "detail",
    adapter: "domestic",
    hosts: ["yiwugo.com"]
  },
  {
    name: "dom_chinagoods",
    mode: "detail",
    adapter: "domestic",
    hosts: ["chinagoods.com"]
  },

  /* ------------------------------------------------------------------
   * 列表页（搜索页 / 店铺页 / 类目页）——手加，不来自 worker.json
   *
   * 这类页面（淘宝店铺页 / 京东店铺页 / 1688 首页）
   * 抓的是商品卡片（主图/价格/销量/商品ID）。我们统一走 list 模式，
   * 由一个通用适配器（adapters/list.js）按「链接反推卡片」处理。
   *
   * 必须排在最前面：下面 ali_detail / jd_detail / tb_detail 的 hosts
   * 里也包含这些搜索页，先命中先用，排后面就会被详情页适配器吃掉。
   * ------------------------------------------------------------------ */
  {
    name: "list_1688",
    mode: "list",
    adapter: "list",
    hosts: ["//s.1688.com/", "//search.1688.com/", "1688.com/page/offerlist", "1688.com/page/index"]
  },
  {
    name: "jd_cps_detail",
    mode: "detail",
    adapter: "jd",
    hosts: ["//re.m.jd.com/cps/item/", "//re.jd.com/cps/item/"]
  },
  {
    name: "list_jd",
    mode: "list",
    adapter: "list",
    hosts: [
      "//www.jd.com/", "//m.jd.com/", "//search.jd.com/", "//search.jd.hk/", "//so.m.jd.com/",
      "//list.jd.com/", "//mall.jd.com/", "//shop.jd.com/",
      "//pro.jd.com/", "//prodev.jd.com/", "//miaosha.jd.com/",
      "//re.jd.com/", "//re.m.jd.com/", "//wqs.jd.com/", "//wq.jd.com/",
      "//channel.jd.com/", "//chaoshi.jd.com/", "//global.jd.com/"
    ]
  },
  {
    name: "list_taobao",
    mode: "list",
    adapter: "list",
    hosts: [
      "//s.taobao.com/", "//new-s.taobao.com/", "//endes.taobao.com/", "//ai.taobao.com/",
      "//list.tmall.com/", "//list.tmall.hk/",
      "https://www.taobao.com/",
      "tmall.com/search.htm", "taobao.com/search.htm",
      "jiyoujia.com/search.htm", "tmall.hk/search.htm", "liangxinyao.com/search.htm",
      "tmall.com/category.htm", "taobao.com/category.htm",
      "jiyoujia.com/category.htm", "tmall.hk/category.htm", "liangxinyao.com/category.htm",
      "tmall.com/category-", "taobao.com/category-",
      "jiyoujia.com/category-", "tmall.hk/category-", "liangxinyao.com/category-",
      ".tmall.com/shop/view_shop.htm?", ".taobao.com/shop/view_shop.htm?", ".jiyoujia.com/shop/view_shop.htm?"
    ]
  },
  {
    name: "list_1688_home",
    mode: "list",
    adapter: "list",
    hosts: ["https://www.1688.com/", "https://www.1688.com?"]
  },
  {
    name: "douyin_detail",
    mode: "detail",
    adapter: "douyin",
    hosts: ["//haohuo.jinritemai.com","//www.douyin.com/goods/"]
  },
  {
    name: "xhs_detail",
    mode: "detail",
    adapter: "xhs",
    hosts: ["//www.xiaohongshu.com/goods","//www.xiaohongshu.com/goods-detail"]
  },
  {
    name: "xhs_platform",
    mode: "data",
    adapter: null,
    hosts: ["ark.xiaohongshu.com","pgy.xiaohongshu.com","ad.xiaohongshu.com"]
  },
  {
    name: "tb_liveplatform",
    mode: "data",
    adapter: null,
    hosts: ["//live.taobao.com/","//liveplatform.taobao.com/","//duomeiti.taobao.com/live/","//darenmcn.taobao.com","//market.m.taobao.com/app/mtb/live-data-screen/","//market.m.taobao.com/app/mtb/live-professional-screen/"]
  },
  {
    name: "pdd_yingxiao",
    mode: "data",
    adapter: null,
    hosts: ["yingxiao.pinduoduo.com"]
  },
  {
    name: "list_pdd_pifa",
    mode: "list",
    adapter: "list",
    hosts: ["//pifa.pinduoduo.com/search", "//pifa.pinduoduo.com/category", "//pifa.pinduoduo.com/shop"]
  },
  {
    name: "pdd_pfdetail",
    mode: "detail",
    adapter: "pdd",
    hosts: ["//pifa.pinduoduo.com/"]
  },
  {
    name: "pdd_mobile",
    mode: "detail",
    adapter: "pdd",
    hosts: ["//mobile.pinduoduo.com/","//mobile.yangkeduo.com/"]
  },
  {
    name: "pdd_sycm",
    mode: "data",
    adapter: null,
    hosts: ["//mms.yangkeduo.com/","//mms.pinduoduo.com/","//live.pinduoduo.com/"]
  },
  {
    name: "jd_szpp",
    mode: "data",
    adapter: null,
    hosts: ["ppzh.jd.com","jdsz.jd.com"]
  },
  {
    name: "other_platform_detail",
    mode: "detail",
    adapter: "intl",
    hosts: ["mercadolibre.com","mercadolibre.com.mx","mercadolivre.com.br","mercadolivre.com.cl","mercadolibre.com.co","mercadolibre.com.ar","mercadolibre.cl","allegro.pl","youcloud.com","www.chanmama.com","cy.chanmama.com","www.kolkoc.com","ai.kolkoc.com","ai.chanmama.com","ad.chanmama.com","www.chanjing.cc","www.chanxuan.com","www.feigua.cn","dy.feigua.cn","pc.feigua.cn","zhixing.feigua.cn","yt.feigua.cn","zhitou.feigua.cn","ks.feigua.cn","bz.feigua.cn","www.qian-gua.com","www.kaogujia.com","ad.kaogujia.com","mock.ecbis.cn","www.nint.com","www.mktindex.com","www.huo1818.com","fastmoss.com","www.fastmoss.com","ninther.com","www.microdata-inc.com","dami.tikclubs.com","motemiaomiao.com","www.hellomadou.com","idea.xiaohongshu.com","chanmama.com/promotionRank","chuhaijiang.com","zhenghedata.com","chuhaijiang.com","echotik.live","kalodata.com","www.amdf.cn","86.daifa345.com","pipiads.com","tiktokshopglobalselling.com","ziniao.com","cc.oceanengine.com","yuntu.oceanengine.com","17zwd.com","vvic.com","vip.com","bao66.cn","52dsy.com","jp0663.com","shein.com","www.shein.com","us.shein.com","shein.com.hk","www.shein.com.hk","chinagoods.com","www.chinagoods.com","yiwugo.com","www.yiwugo.com","sjxz.cc","www.sjxz.cc","juyi5.cn","www.juyi5.cn","59ds.com","www.59ds.com","5ts.com","suning.com","dangdang.com","zhaojiafang.com","xingfujie.cn"]
  },
  {
    name: "dy_trade",
    mode: "data",
    adapter: null,
    hosts: ["//fxg.jinritemai.com","//puhuo.huitun.com","//puhuo-test.huitun.com","//172.31.96.158:5173","//172.31.96.178:5173","//172.31.97.74:5173","//172.31.97.7:5173","//172.31.96.204:5173","//172.31.97.52:5173","//localhost:5173","//tkpuhuo-test.huitun.com","//xterp.huitun.com","//fuwu.jinritemai.com/"]
  },
  {
    name: "dy_huitun",
    mode: "data",
    adapter: null,
    hosts: ["https://dy.huitun.com/"]
  },
  {
    name: "dy_ocean",
    mode: "data",
    adapter: null,
    hosts: ["qianchuan.jinritemai.com"]
  },
  {
    name: "dy_detail",
    mode: "data",
    adapter: null,
    hosts: ["//buyin.jinritemai.com/"]
  },
  {
    name: "dy_compass",
    mode: "data",
    adapter: null,
    hosts: ["//compass.jinritemai.com"]
  },
  {
    name: "dy_strategy",
    mode: "data",
    adapter: null,
    hosts: ["//compassbrand.jinritemai.com"]
  },
  {
    name: "ozon_detail",
    mode: "detail",
    adapter: "intl",
    hosts: ["//www.ozon.ru"]
  },
  {
    name: "shopee_detail",
    mode: "detail",
    adapter: "intl",
    hosts: ["//shopee.sg","//shopee.com.my","//shopee.com.tw","//shopee.co.id","//shopee.co.th","//shopee.ph","//shopee.vn","//shopee.com.br","//shopee.cl","//shopee.com.mx","//shopee.com.co","//shopee.com.la","//shopee.com.ar","//sg.xiapibuy.com","//my.xiapibuy.com","//th.xiapibuy.com","//id.xiapibuy.com","//vn.xiapibuy.com","//ph.xiapibuy.com","//xiapi.xiapibuy.com","//br.xiapibuy.com","//mx.xiapibuy.com","//shopeehk.com"]
  },
  {
    name: "ebay_detail",
    mode: "detail",
    adapter: "intl",
    hosts: ["//www.ebay.com/"]
  },
  {
    name: "lazada_detail",
    mode: "detail",
    adapter: "intl",
    hosts: ["//www.lazada.sg/"]
  },
  {
    name: "tb_alimama",
    mode: "data",
    adapter: null,
    hosts: ["//one.alimama.com/","//one.alimama.hk/",".taobao.com/home.htm/alltaopromotion",".taobao.com/home.htm/subway_new",".taobao.com/home.htm/display_new",".taobao.com/home.htm/adstrategy_content"]
  },
  {
    name: "tb_trade",
    mode: "data",
    adapter: null,
    hosts: ["//trade.taobao.com/trade/itemlist","//myseller.taobao.com","//myseller.tmall.com","//inventorymanage.tmall.com","//qn.taobao.com/home.htm","//qn.tmall.com/home.htm","//rate.taobao.com","//sale.tmall.com","//sale.taobao.com","//t-stage.tmall.com","//shell.mkt.taobao.com","//siteadmin.taobao.com","//item.upload.taobao.com/sell/ai/category.htm"]
  },
  {
    name: "tb_detail",
    mode: "detail",
    adapter: "taobao",
    hosts: ["//detail.tmall.com","//new-detail.tmall.com","//chaoshi.detail.tmall.com","//item.taobao.com","//new-item.taobao.com","//detail.tmall.hk","//detail.liangxinyao.com","//detail.yao.95095.com/","//traveldetail.fliggy.com","//traveldetail.fliggy.hk","//s.taobao.com/search","//new-s.taobao.com/","//tbzb.taobao.com/"]
  },
  {
    name: "tb_homepage",
    mode: "data",
    adapter: null,
    hosts: ["https://www.taobao.com/"]
  },
  {
    name: "tb_shop",
    mode: "list",
    adapter: "list",
    hosts: ["tmall.com/search.htm","taobao.com/search.htm","jiyoujia.com/search.htm","tmall.hk/search.htm","liangxinyao.com/search.htm","tmall.com/category.htm","taobao.com/category.htm","jiyoujia.com/category.htm","tmall.hk/category.htm","liangxinyao.com/category.htm","tmall.com/category-","taobao.com/category-","jiyoujia.com/category-","tmall.hk/category-","liangxinyao.com/category-",".tmall.com/shop/view_shop.htm?",".taobao.com/shop/view_shop.htm?",".jiyoujia.com/shop/view_shop.htm?",".tmall.com/?",".taobao.com/?","fliggy.com",".tmall.hk/"]
  },
  {
    name: "ali_detail",
    mode: "detail",
    adapter: "ali1688",
    hosts: ["//detail.1688.com/offer/","//s.1688.com/","/page/offerlist.htm","//search.1688.com/","//order.1688.com/order/","//trade.1688.com/order/","//pages-fast.1688.com/","//air.1688.com/","//global.1688.com/","1688.com/page/offerlist","1688.com/page/index"]
  },
  {
    name: "ali_homepage",
    mode: "data",
    adapter: null,
    hosts: ["https://www.1688.com/","https://www.1688.com"]
  },
  {
    name: "ali_homepage",
    mode: "data",
    adapter: null,
    hosts: ["https://www.1688.com/?","https://www.1688.com/#"]
  },
  {
    name: "tb_sycm",
    mode: "data",
    adapter: null,
    hosts: ["//sycm.taobao.com/portal","//sycm.taobao.com/mc","//sycm.taobao.com/cc","//sycm.taobao.com/flow","//sycm.taobao.com/ipoll","//sycm.taobao.com/xsite","//sycm.taobao.com/adm","//sycm.taobao.com/bda","//sycm.taobao.com/fa","//sycm.taobao.com/datawar","//sycm.taobao.com/qos","//sycm.taobao.com/csp","//sycm.taobao.com/cds","//sycm.taobao.com/s_live","//bi.taobao.com/token3rd/dashboard/view/pc.htm","//sycm.taobao.com/s_miniapp_data","//sycm.taobao.com/public","//sycm.taobao.com/finance","//sycm.taobao.com/lab","//sycm.taobao.com/custom","//sycm.taobao.com/college","//sycm.taobao.com/xinsight","//onebp.taobao.com/index-onebp-sycm"]
  },
  {
    name: "jd_detail",
    mode: "detail",
    adapter: "jd",
    hosts: ["//item.jd.com/","//item.m.jd.com/","//item.jd.hk/","//i-item.jd.com/","//npcitem.jd.com/","//npcitem.jd.hk/","//wqitem.jd.com/","//search.jd.com/","//list.jd.com/","//item.yiyaojd.com/","//item.jkcsjd.com/","//item.jingdonghealth.cn/","//ic-item.jd.com/"]
  },
  {
    name: "jd_shop",
    mode: "data",
    adapter: null,
    hosts: ["//mall.jd.com/","//mall.jd.com/view_search"]
  },
  {
    name: "fzb_detail",
    mode: "detail",
    adapter: "intl",
    hosts: ["//detail.fangzhibao.com/","//search.fangzhibao.com/","//www.fangzhibao.com"]
  },
  {
    name: "alibaba_detail",
    mode: "detail",
    adapter: "intl",
    hosts: ["alibaba.com"]
  },
  {
    name: "syw_detail",
    mode: "detail",
    adapter: "intl",
    hosts: ["//www.3e3e.cn/",".3e3e.cn/"]
  },
  {
    name: "wsy_detail",
    mode: "detail",
    adapter: "intl",
    hosts: [".wsy.com/"]
  },
  {
    name: "hbt_detail",
    mode: "detail",
    adapter: "intl",
    hosts: [".hznzcn.com/"]
  },
  {
    name: "smt_detail",
    mode: "detail",
    adapter: "intl",
    hosts: ["aliexpress.com","aliexpress.us","inbusiness.aliexpress.com"]
  },
  {
    name: "tiktok_detail",
    mode: "detail",
    adapter: "intl",
    hosts: ["www.tiktok.com/shop","www.tiktok.com/view/product/","shop.tiktok.com/view/product/","shop.tiktok.com/my","shop.tiktok.com/","shop-id.tokopedia.com/"]
  },
  {
    name: "ali_sycm",
    mode: "data",
    adapter: null,
    hosts: ["//sycm.1688.com/ms"]
  },
  {
    name: "tiktok_seller",
    mode: "data",
    adapter: null,
    hosts: ["seller.tiktokshopglobalselling.com"]
  },
  {
    name: "amazon_detail",
    mode: "detail",
    adapter: "amazon",
    hosts: [
      "amazon.com/dp/", "amazon.com/gp/product/", "amazon.co.uk/dp/", "amazon.de/dp/",
      "amazon.fr/dp/", "amazon.es/dp/", "amazon.it/dp/", "amazon.co.jp/dp/",
      "amazon.ca/dp/", "amazon.com.au/dp/", "amazon.com.mx/dp/", "amazon.sg/dp/", "amazon.in/dp/"
    ]
  },
  {
    name: "list_amazon",
    mode: "list",
    adapter: "list",
    hosts: [
      "amazon.com/s?", "amazon.co.uk/s?", "amazon.de/s?", "amazon.fr/s?",
      "amazon.es/s?", "amazon.it/s?", "amazon.co.jp/s?", "amazon.ca/s?",
      "amazon.com.au/s?", "amazon.com.mx/s?", "amazon.sg/s?", "amazon.in/s?"
    ]
  },
  {
    name: "temu_detail",
    mode: "detail",
    adapter: "intl",
    hosts: ["temu.com/"]
  },
];

const norm = (s) => String(s || "").trim();

/** 按 URL 匹配模块（子串匹配，先命中先用） */
export function resolveModule(url) {
  const u = norm(url);
  if (!u) return null;
  for (const m of MODULES) {
    for (const h of m.hosts) {
      if (h && u.includes(h)) return m;
    }
  }
  return null;
}

/** 调试用：列出某 URL 命中的模块名 */
export function explain(url) {
  const m = resolveModule(url);
  return m ? `${m.name} (${m.mode}${m.adapter ? "/" + m.adapter : ""})` : "未命中";
}
