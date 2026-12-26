/**
 * core/fieldspec.js —— 多目标平台独立类目树 + Top-3 候选召回 + 类目级 FieldSpec 逐格校验
 *
 * 架构原则（源商品是事实，目标平台各自定契约）：
 *   1. 来源商品的标题/属性/来源类目只作为语义输入，绝不跨平台复制 catId；
 *   2. 每个目标平台（淘宝/天猫、拼多多、抖店、1688、通用/跨境）维护各自独立的类目树，
 *      分别用来源语义独立召回 Top-3 候选叶子类目（高置信唯一命中自动锁定，否则提示确认）；
 *   3. 按「目标平台 × 目标叶子类目」加载该平台自己的 FieldSpec（列结构、必填项、合法枚举），
 *      对来源事实逐格映射校验，区分「已验证 / 标题推断 / 缺失」，缺什么报什么，不硬塞无关字段。
 */

/* ==========================================================================
   1. 各目标平台独立类目树（互不串台，按各自平台真实层级与叫法组织）
   ========================================================================== */
const DOMAIN_KEYWORDS = {
  apparel_outerwear: {
    boost: ['短外套', '毛呢外套', '毛呢大衣', '呢子大衣', '双面呢', '羽绒服', '白鸭绒', '鹅绒服', '棉服', '棉衣', '风衣', '西装', '西服', '夹克', '棒球服', '皮衣', '皮草', '斗篷', '披肩外套', '面包服', '小香风外套', '冲锋衣', '大衣', '外套'],
    base: ['女装', '上衣', '秋冬', '保暖', '毛领', '羊毛外套', '马甲', '马夹']
  },
  apparel_knit: {
    boost: ['针织衫', '针织开衫', '毛衣', '毛衣开衫', '羊绒衫', '羊毛衫', '开衫', '针织打底'],
    base: ['针织', '毛线', '打底衫', '女装', '套头', '修身']
  },
  apparel_dress: {
    boost: ['连衣裙', '半身裙', '百褶裙', '伞裙', '长裙', '短裙', '礼服裙', '旗袍', '吊带裙', 'A字裙', '汉服'],
    base: ['裙装', '裙子', '女装', '气质']
  },
  apparel_top: {
    boost: ['T恤', 't恤', '衬衫', '衬衣', '卫衣', '连帽衫', '雪纺衫', '蕾丝衫', 'POLO衫', 'polo衫', '打底衫', '背心', '吊带', '短袖'],
    base: ['上衣', '女装', '男装', '内搭']
  },
  apparel_bottom: {
    boost: ['牛仔裤', '休闲裤', '阔腿裤', '西装裤', '运动裤', '工装裤', '直筒裤', '打底裤', '鲨鱼裤', '短裤', '长裤', '九分裤'],
    base: ['裤子', '裤装', '下装', '高腰']
  },
  men_apparel: {
    boost: ['男装', '男士外套', '男裤', '男士衬衫', '男夹克', '男卫衣', '男羽绒服', '男士T恤', '男西装'],
    base: ['男款', '男士', '男生', '爸爸装']
  },
  underwear: {
    boost: ['睡衣', '家居服', '睡裙', '睡袍', '浴袍', '文胸', '内衣', '隐形内衣', '胸贴', '乳贴', '内裤', '保暖内衣', '德绒', '丝袜', '连裤袜', '光腿神器', '袜子', '打底袜', '船袜', '塑身衣'],
    base: ['贴身', '无痕', '防走光', '蕾丝', '免脱']
  },
  footwear_bags: {
    boost: ['女鞋', '男鞋', '运动鞋', '跑步鞋', '板鞋', '小白鞋', '老爹鞋', '德训鞋', '马丁靴', '雪地靴', '短靴', '长靴', '单鞋', '乐福鞋', '高跟鞋', '凉鞋', '拖鞋', '帆布鞋', '单肩包', '斜挎包', '手提包', '双肩包', '托特包', '旅行箱', '钱包'],
    base: ['靴子', '鞋靴', '箱包', '女包', '男包']
  },
  accessories: {
    boost: ['围巾', '围脖', '丝巾', '披肩', '帽子', '渔夫帽', '棒球帽', '贝雷帽', '手套', '皮带', '腰带', '项链', '耳环', '耳饰', '手链', '戒指', '胸针', '发夹', '墨镜', '眼镜'],
    base: ['配饰', '饰品', '首饰', '发饰']
  },
  beauty: {
    boost: ['面霜', '乳液', '精华', '爽肤水', '化妆水', '面膜', '洁面', '洗面奶', '防晒', '眼霜', '卸妆', '口红', '唇釉', '粉底液', '气垫', '眼影', '腮红', '散粉', '眉笔', '睫毛膏', '香水', '护手霜', '身体乳'],
    base: ['护肤', '彩妆', '美妆', '保湿', '控油', '美容']
  },
  electronics: {
    boost: ['手机壳', '保护套', '钢化膜', '贴膜', '数据线', '充电线', '充电器', '快充头', '充电宝', '移动电源', '蓝牙耳机', '无线耳机', '耳机', '机械键盘', '键盘', '键帽', '鼠标', '显示器', '手机支架', '固态硬盘', '内存条', 'U盘'],
    base: ['iPhone', 'iphone', '华为', '小米', '数码', '外设', 'Type-C', '蓝牙']
  },
  household_paper: {
    boost: ['厨房用纸', '厨房纸', '吸油纸', '抽纸', '面巾纸', '卷纸', '卫生纸', '湿巾', '湿厕纸', '洗脸巾', '绵柔巾', '洗衣液', '洗衣凝珠', '卫生巾', '洗发水', '沐浴露', '牙膏', '香薰'],
    base: ['纸巾', '家用', '清洁', '洗护', '加厚', '原生木浆']
  },
  home_kitchen: {
    boost: ['四件套', '床单', '被套', '被子', '枕头', '床垫', '保温杯', '水杯', '炒锅', '不粘锅', '饭盒', '保鲜盒', '收纳箱', '收纳盒', '衣架', '台灯', '抱枕', '地毯', '窗帘'],
    base: ['床上用品', '家纺', '厨具', '家居', '收纳']
  },
  food: {
    boost: ['坚果', '零食', '饼干', '牛肉干', '猪肉脯', '巧克力', '糖果', '糕点', '面包', '咖啡', '茶叶', '麦片', '方便面', '螺蛳粉', '调味料', '蜂蜜', '果干'],
    base: ['食品', '特产', '代餐', '礼盒', '即食', '冲饮']
  },
  pet: {
    boost: ['猫粮', '狗粮', '猫砂', '猫条', '猫罐头', '狗零食', '猫抓板', '猫窝', '狗窝', '牵引绳', '宠物饮水机'],
    base: ['宠物', '猫咪', '狗狗', '幼猫', '成猫']
  },
  kids: {
    boost: ['童装', '婴儿装', '连体衣', '爬服', '童鞋', '儿童外套', '儿童卫衣', '纸尿裤', '拉拉裤', '奶瓶', '婴儿推车', '积木', '益智玩具'],
    base: ['儿童', '宝宝', '男童', '女童', '亲子', '母婴']
  }
};

function node(id, path, leaf, domain, extraBoost = []) {
  const dk = DOMAIN_KEYWORDS[domain] || { boost: [], base: [] };
  return {
    id,
    path,
    leaf,
    domain,
    boostKeywords: [...extraBoost, ...dk.boost],
    keywords: dk.base
  };
}

export const PLATFORM_CATEGORY_TREES = {
  taobao: [
    node('tb_16_outer', '女装/女士精品 > 短外套/毛呢/羽绒服', '短外套/毛呢/羽绒服', 'apparel_outerwear', ['短外套', '毛呢外套', '羽绒服', '斗篷', '风衣', '皮草']),
    node('tb_16_knit', '女装/女士精品 > 针织衫/毛衣', '针织衫/毛衣', 'apparel_knit'),
    node('tb_16_dress', '女装/女士精品 > 连衣裙/半身裙', '连衣裙/半身裙', 'apparel_dress'),
    node('tb_16_top', '女装/女士精品 > T恤/衬衫/卫衣', 'T恤/衬衫/卫衣', 'apparel_top'),
    node('tb_16_bottom', '女装/女士精品 > 牛仔裤/休闲裤', '牛仔裤/休闲裤', 'apparel_bottom'),
    node('tb_30_men', '男装 > 夹克/卫衣/衬衫/男裤', '男装', 'men_apparel'),
    node('tb_1625_inner', '女士内衣/男士内衣/家居服 > 睡衣/文胸/丝袜', '内衣/家居服/袜品', 'underwear'),
    node('tb_shoe_bag', '女鞋/箱包皮具 > 鞋靴/包袋', '鞋靴/箱包', 'footwear_bags'),
    node('tb_acc', '服饰配件/饰品 > 围巾/帽子/首饰', '服饰配件/饰品', 'accessories'),
    node('tb_beauty', '美容护肤/彩妆 > 护肤/彩妆', '美妆护肤', 'beauty'),
    node('tb_3c', '3C数码配件/电脑外设 > 配件/键鼠', '3C数码配件', 'electronics'),
    node('tb_paper', '洗护清洁剂/卫生巾/纸 > 纸品/家清', '纸品/家清', 'household_paper'),
    node('tb_home', '居家日用/床上用品 > 厨具/收纳/家纺', '居家/家纺', 'home_kitchen'),
    node('tb_food', '零食/坚果/特产 > 休闲食品', '食品零食', 'food'),
    node('tb_pet', '宠物/宠物食品及用品 > 宠粮/用品', '宠物用品', 'pet'),
    node('tb_kids', '童装/母婴玩具 > 童装/母婴', '童装/母婴', 'kids'),
    node('tb_general', '其他类目 > 通用商品', '通用商品', 'general')
  ],
  pdd: [
    node('pdd_outer', '服饰箱包 > 女装 > 外套/大衣/羽绒服', '女装外套', 'apparel_outerwear', ['短外套', '毛呢外套', '羽绒服', '斗篷', '风衣', '皮草']),
    node('pdd_knit', '服饰箱包 > 女装 > 针织衫/毛衣', '针织衫/毛衣', 'apparel_knit'),
    node('pdd_dress', '服饰箱包 > 女装 > 连衣裙/半身裙', '女装裙装', 'apparel_dress'),
    node('pdd_top', '服饰箱包 > 女装 > T恤/衬衫/卫衣', '女装上装', 'apparel_top'),
    node('pdd_bottom', '服饰箱包 > 女装 > 女裤', '女裤', 'apparel_bottom'),
    node('pdd_men', '服饰箱包 > 男装 > 男士服饰', '男装', 'men_apparel'),
    node('pdd_inner', '服饰箱包 > 内衣裤袜 > 睡衣/文胸/袜品', '内衣/家居服', 'underwear'),
    node('pdd_shoe_bag', '鞋包 > 女鞋/箱包', '鞋包', 'footwear_bags'),
    node('pdd_acc', '服饰箱包 > 服饰配件 > 围巾/帽子/饰品', '配饰/饰品', 'accessories'),
    node('pdd_beauty', '美妆个护 > 护肤/彩妆', '美妆个护', 'beauty'),
    node('pdd_3c', '手机数码/电脑办公 > 配件/外设', '数码配件', 'electronics'),
    node('pdd_paper', '家清纸品 > 抽纸/厨房纸/洗护', '家清纸品', 'household_paper'),
    node('pdd_home', '居家百货/家纺 > 厨具/床品/收纳', '居家百货', 'home_kitchen'),
    node('pdd_food', '食品饮料 > 休闲零食/冲饮', '休闲零食', 'food'),
    node('pdd_pet', '宠物生活 > 猫狗主粮/用品', '宠物用品', 'pet'),
    node('pdd_kids', '母婴童装 > 童装/母婴用品', '母婴童装', 'kids'),
    node('pdd_general', '百货 > 通用商品', '通用商品', 'general')
  ],
  douyin: [
    node('dy_outer', '服饰内衣 > 女装 > 短外套/毛呢/羽绒服', '女装外套', 'apparel_outerwear', ['短外套', '毛呢大衣', '羽绒服', '斗篷', '风衣', '皮草']),
    node('dy_knit', '服饰内衣 > 女装 > 针织衫/毛衣', '针织衫/毛衣', 'apparel_knit'),
    node('dy_dress', '服饰内衣 > 女装 > 连衣裙/半身裙', '女装裙装', 'apparel_dress'),
    node('dy_top', '服饰内衣 > 女装 > T恤/衬衫/卫衣', '女装上装', 'apparel_top'),
    node('dy_bottom', '服饰内衣 > 女装 > 裤子', '女裤', 'apparel_bottom'),
    node('dy_men', '服饰内衣 > 男装 > 男士服饰', '男装', 'men_apparel'),
    node('dy_inner', '服饰内衣 > 内衣家居服 > 睡衣/文胸/丝袜', '内衣家居服', 'underwear'),
    node('dy_shoe_bag', '鞋靴箱包 > 女鞋/箱包', '鞋靴箱包', 'footwear_bags'),
    node('dy_acc', '服饰内衣 > 服饰配件 > 围巾/帽子/饰品', '服饰配件', 'accessories'),
    node('dy_beauty', '美妆 > 护肤/彩妆', '美妆', 'beauty'),
    node('dy_3c', '3C数码 > 手机配件/电脑外设', '3C数码配件', 'electronics'),
    node('dy_paper', '个人护理/家清 > 纸品/湿巾/清洁', '家清纸品', 'household_paper'),
    node('dy_home', '家居生活 > 厨具/床上用品/收纳', '家居生活', 'home_kitchen'),
    node('dy_food', '食品饮料 > 休闲零食', '食品饮料', 'food'),
    node('dy_pet', '宠物用品 > 猫狗食品/用品', '宠物用品', 'pet'),
    node('dy_kids', '亲子生活 > 童装/母婴', '亲子童装', 'kids'),
    node('dy_general', '其他类目 > 通用商品', '通用商品', 'general')
  ],
  ali1688: [
    node('ali_outer', '女装 > 外套/毛呢/羽绒服', '女装外套', 'apparel_outerwear'),
    node('ali_knit', '女装 > 毛衣/针织衫', '毛衣/针织衫', 'apparel_knit'),
    node('ali_dress', '女装 > 连衣裙/半身裙', '连衣裙/半身裙', 'apparel_dress'),
    node('ali_top', '女装 > T恤/衬衫/卫衣', '女装上衣', 'apparel_top'),
    node('ali_bottom', '女装 > 女裤', '女裤', 'apparel_bottom'),
    node('ali_men', '男装 > 男士服装', '男装', 'men_apparel'),
    node('ali_inner', '内衣 > 家居服/文胸/袜品', '内衣家居服', 'underwear'),
    node('ali_shoe_bag', '鞋靴箱包 > 鞋靴/箱包', '鞋靴箱包', 'footwear_bags'),
    node('ali_acc', '服饰配件 > 围巾/帽子/饰品', '服饰配件', 'accessories'),
    node('ali_beauty', '美妆日化 > 护肤/彩妆', '美妆日化', 'beauty'),
    node('ali_3c', '数码电脑 > 手机配件/电脑外设', '数码配件', 'electronics'),
    node('ali_paper', '日用百货 > 纸品/家清洗护', '纸品家清', 'household_paper'),
    node('ali_home', '家纺家饰/日用百货 > 床品/厨具/收纳', '家纺日用', 'home_kitchen'),
    node('ali_food', '食品酒水 > 休闲食品', '休闲食品', 'food'),
    node('ali_pet', '宠物园艺 > 宠物用品', '宠物用品', 'pet'),
    node('ali_kids', '母婴童装 > 童装/母婴', '母婴童装', 'kids'),
    node('ali_general', '通用批发 > 其他商品', '通用商品', 'general')
  ],
  crossborder: [
    node('cb_outer', 'Apparel > Women > Coats & Jackets', 'Coats & Jackets', 'apparel_outerwear'),
    node('cb_knit', 'Apparel > Women > Sweaters & Cardigans', 'Sweaters & Cardigans', 'apparel_knit'),
    node('cb_dress', 'Apparel > Women > Dresses & Skirts', 'Dresses & Skirts', 'apparel_dress'),
    node('cb_top', 'Apparel > Women > Tops & Shirts', 'Tops & Shirts', 'apparel_top'),
    node('cb_bottom', 'Apparel > Women > Pants & Jeans', 'Pants & Jeans', 'apparel_bottom'),
    node('cb_men', 'Apparel > Men > Clothing', 'Men Clothing', 'men_apparel'),
    node('cb_inner', 'Apparel > Intimates & Sleepwear', 'Intimates & Sleepwear', 'underwear'),
    node('cb_shoe_bag', 'Footwear & Bags > Shoes & Bags', 'Shoes & Bags', 'footwear_bags'),
    node('cb_acc', 'Accessories > Scarves, Hats & Jewelry', 'Accessories', 'accessories'),
    node('cb_beauty', 'Beauty & Personal Care > Skincare & Makeup', 'Beauty & Care', 'beauty'),
    node('cb_3c', 'Consumer Electronics > Accessories & Peripherals', 'Electronics Accessories', 'electronics'),
    node('cb_paper', 'Home & Household > Paper & Cleaning', 'Household & Paper', 'household_paper'),
    node('cb_home', 'Home & Kitchen > Bedding & Kitchenware', 'Home & Kitchen', 'home_kitchen'),
    node('cb_food', 'Grocery & Gourmet > Snacks & Beverages', 'Food & Snacks', 'food'),
    node('cb_pet', 'Pet Supplies > Food & Care', 'Pet Supplies', 'pet'),
    node('cb_kids', 'Kids & Baby > Clothing & Gear', 'Kids & Baby', 'kids'),
    node('cb_general', 'General > Standard Product', 'Standard Product', 'general')
  ]
};

/**
 * 独立召回某目标平台下的 Top-3 候选叶子类目（仅依赖商品语义：标题 + 来源类目语义 + 来源属性）
 */
export function recallTargetCategories(draft, targetKey, max = 3) {
  const tree = PLATFORM_CATEGORY_TREES[targetKey] || PLATFORM_CATEGORY_TREES.taobao;
  const titleText = String((draft && draft.title) || '');
  const srcCatText = String((draft && draft.category) || '');
  const attrText = (Array.isArray(draft && draft.attributes) ? draft.attributes : [])
    .map((a) => `${a.key || ''}:${a.value || ''}`).join(' ');
  const fullText = `${titleText} ${srcCatText} ${attrText}`;

  const scored = tree.map((item) => {
    let score = 0;
    const hits = [];
    for (const kw of item.boostKeywords || []) {
      if (!kw) continue;
      if (titleText.includes(kw)) { score += 5; hits.push(kw); }
      else if (srcCatText.includes(kw)) { score += 3.5; hits.push(kw); }
      else if (attrText.includes(kw)) { score += 2.5; hits.push(kw); }
    }
    for (const kw of item.keywords || []) {
      if (!kw) continue;
      if (fullText.includes(kw)) { score += 1.5; hits.push(kw); }
    }
    /* 男装反向降权：标题明确含「女装/女秋冬/气质女」时，避免误召回男装 */
    if (item.domain === 'men_apparel' && /女装|气质女|女秋冬|女春|女夏|女款/.test(titleText) && !/男款|男士|男女同款/.test(titleText)) {
      score = Math.max(0, score - 6);
    }
    return {
      ...item,
      score,
      hits: Array.from(new Set(hits)).slice(0, 4)
    };
  });

  scored.sort((a, b) => b.score - a.score);
  const nonZero = scored.filter((s) => s.score > 0);
  const fallbackGeneral = scored.find((s) => s.domain === 'general') || scored[0];

  const top = nonZero.length ? nonZero.slice(0, max) : [fallbackGeneral];
  if (top.length < max && !top.some((x) => x.domain === 'general') && fallbackGeneral) {
    top.push(fallbackGeneral);
  }

  const first = top[0];
  const second = top[1];
  const locked = Boolean(first && first.score >= 5 && (!second || first.score - second.score >= 3));

  return {
    targetKey,
    candidates: top.slice(0, max),
    recommendedId: first ? first.id : '',
    locked
  };
}

export function findTargetLeaf(targetKey, leafId) {
  const tree = PLATFORM_CATEGORY_TREES[targetKey] || PLATFORM_CATEGORY_TREES.taobao;
  return tree.find((x) => x.id === leafId) || tree[tree.length - 1];
}

/* ==========================================================================
   2. 按「目标平台 × 类目域」定义独立 FieldSpec（字段、必填、枚举、来源映射）
   ========================================================================== */
const SEASON_ENUM = ['春季', '夏季', '秋季', '冬季', '春秋', '秋冬', '四季通用'];
const THICKNESS_ENUM = ['超薄', '薄款', '常规', '加厚', '加绒加厚'];
const SAFETY_ENUM = ['A类', 'B类', 'C类'];
const STYLE_ENUM = ['通勤', '韩系', '法式', '复古', '休闲', '百搭', '甜美', '原创设计', '商务'];
const LENGTH_ENUM = ['短款', '常规款', '中长款', '长款'];
const SLEEVE_ENUM = ['无袖', '短袖', '五分袖', '七分袖', '长袖', '蝙蝠袖'];

function extractRegex(text, list) {
  for (const [val, re] of list) {
    if (re.test(text)) return val;
  }
  return '';
}

const EXTRACTORS = {
  material: (text) => {
    const m = text.match(/(?:100%|\d+%)?\s*(?:纯棉|全棉|棉麻|桑蚕丝|真丝|羊毛混纺|双面羊毛|羊绒|羊毛|狐狸毛|水貂|白鸭绒|鹅绒|德绒|莫代尔|冰丝|天丝|亚麻|针织|毛呢|牛仔|涤纶|聚酯纤维|氨纶|尼龙|锦纶|蕾丝|雪纺|真皮|头层牛皮|PU皮|原生木浆|硅胶|不锈钢|铝合金|ABS)/i);
    return m ? m[0].trim() : '';
  },
  season: (text) => extractRegex(text, [
    ['秋冬', /秋冬/], ['春秋', /春秋/], ['冬季', /冬季|冬款|冬装|保暖|羽绒|加绒/],
    ['夏季', /夏季|夏款|夏装|短袖|防晒/], ['春季', /春季|春款|春装/], ['秋季', /秋季|秋款|秋装/], ['四季通用', /四季/]
  ]),
  thickness: (text) => extractRegex(text, [
    ['加绒加厚', /加绒加厚|德绒加厚/], ['加厚', /加厚|厚款/], ['超薄', /超薄/], ['薄款', /薄款|轻薄/], ['常规', /常规厚|适中/]
  ]),
  style: (text) => extractRegex(text, [
    ['韩系', /韩系|韩版/], ['法式', /法式/], ['复古', /复古|赫本/], ['原创设计', /原创|设计感/],
    ['甜美', /甜美|温柔|少女/], ['通勤', /通勤|气质|高级感|职场/], ['休闲', /休闲|宽松/], ['百搭', /百搭/]
  ]),
  garmentLen: (text) => extractRegex(text, [
    ['中长款', /中长款/], ['短款', /短款|短外套/], ['长款', /长款|长裙|过膝/], ['常规款', /常规款/]
  ]),
  sleeve: (text) => extractRegex(text, [
    ['蝙蝠袖', /蝙蝠袖/], ['长袖', /长袖/], ['短袖', /短袖/], ['七分袖', /七分袖/], ['五分袖', /五分袖/], ['无袖', /无袖|吊带|背心/]
  ]),
  safety: (text) => extractRegex(text, [
    ['A类', /A类|婴幼儿标准/i], ['B类', /B类|18401.*B/i], ['C类', /C类|18401.*C/i]
  ]),
  netContent: (text) => {
    const m = text.match(/\d+(?:\.\d+)?\s*(?:ml|mL|g|kg|G|KG|克|千克|毫升|升|片|抽|卷|包|盒|袋|支|瓶)/);
    return m ? m[0] : '';
  },
  model: (text) => {
    const m = text.match(/(?:iPhone\s*\d+(?:\s*Pro(?:\s*Max)?)?|华为\s*Mate\s*\d+|小米\s*\d+|Type-C|USB-C)/i);
    return m ? m[0] : '';
  }
};

function domainFieldsFor(targetKey, domain) {
  const isApparel = ['apparel_outerwear', 'apparel_knit', 'apparel_dress', 'apparel_top', 'apparel_bottom', 'men_apparel', 'kids'].includes(domain);
  const isInner = domain === 'underwear';

  /* 1. 淘宝 / 天猫 */
  if (targetKey === 'taobao') {
    if (isApparel || isInner) {
      return [
        { key: 'brand', label: '品牌', required: false, type: 'text', sourceKeys: ['品牌'] },
        { key: 'itemNo', label: '货号', required: false, type: 'text', sourceKeys: ['货号', '款号'] },
        { key: 'material', label: '材质成分', required: true, type: 'text', sourceKeys: ['材质成分', '面料材质', '主面料成分', '面料', '材质'], extractor: 'material' },
        { key: 'season', label: '适用季节', required: true, type: 'enum', options: SEASON_ENUM, sourceKeys: ['适用季节', '年份季节', '上市年份季节', '季节'], extractor: 'season' },
        { key: 'thickness', label: '厚薄', required: false, type: 'enum', options: THICKNESS_ENUM, sourceKeys: ['厚薄'], extractor: 'thickness' },
        ...(domain === 'apparel_outerwear' || domain === 'apparel_knit'
          ? [{ key: 'garmentLen', label: '衣长', required: false, type: 'enum', options: LENGTH_ENUM, sourceKeys: ['衣长'], extractor: 'garmentLen' }]
          : []),
        { key: 'deliverFrom', label: '发货地', required: false, type: 'text', sourceKeys: ['发货地'] }
      ];
    }
    if (domain === 'beauty') {
      return [
        { key: 'brand', label: '品牌', required: true, type: 'text', sourceKeys: ['品牌'] },
        { key: 'netContent', label: '净含量/规格', required: true, type: 'text', sourceKeys: ['净含量', '化妆品净含量', '规格'], extractor: 'netContent' },
        { key: 'recordNo', label: '化妆品备案号', required: true, type: 'text', sourceKeys: ['批准文号', '备案编号', '化妆品备案编号/注册证号'] },
        { key: 'shelfLife', label: '保质期', required: false, type: 'text', sourceKeys: ['保质期'] }
      ];
    }
    if (domain === 'electronics') {
      return [
        { key: 'brand', label: '品牌', required: false, type: 'text', sourceKeys: ['品牌'] },
        { key: 'model', label: '适用机型/型号', required: true, type: 'text', sourceKeys: ['适用手机机型', '型号', '适用型号'], extractor: 'model' },
        { key: 'material', label: '材质', required: false, type: 'text', sourceKeys: ['材质', '质地'], extractor: 'material' }
      ];
    }
    if (domain === 'household_paper') {
      return [
        { key: 'brand', label: '品牌', required: false, type: 'text', sourceKeys: ['品牌'] },
        { key: 'material', label: '主要原料', required: true, type: 'text', sourceKeys: ['原料成分', '材质', '主要原料'], extractor: 'material' },
        { key: 'netContent', label: '规格/抽数', required: true, type: 'text', sourceKeys: ['规格', '抽数', '片数', '包装规格'], extractor: 'netContent' }
      ];
    }
    if (domain === 'food' || domain === 'pet') {
      return [
        { key: 'brand', label: '品牌', required: false, type: 'text', sourceKeys: ['品牌'] },
        { key: 'netContent', label: '净含量', required: true, type: 'text', sourceKeys: ['净含量', '重量', '规格'], extractor: 'netContent' },
        { key: 'shelfLife', label: '保质期', required: true, type: 'text', sourceKeys: ['保质期'] },
        { key: 'origin', label: '产地', required: false, type: 'text', sourceKeys: ['产地', '省份', '发货地'] }
      ];
    }
    return [
      { key: 'brand', label: '品牌', required: false, type: 'text', sourceKeys: ['品牌'] },
      { key: 'material', label: '材质', required: false, type: 'text', sourceKeys: ['材质', '面料'], extractor: 'material' },
      { key: 'deliverFrom', label: '发货地', required: false, type: 'text', sourceKeys: ['发货地'] }
    ];
  }

  /* 2. 拼多多 */
  if (targetKey === 'pdd') {
    if (isApparel || isInner) {
      return [
        { key: 'material', label: '面料/材质', required: true, type: 'text', sourceKeys: ['面料/材质', '材质成分', '面料材质', '面料', '材质'], extractor: 'material' },
        { key: 'style', label: '风格', required: true, type: 'enum', options: STYLE_ENUM, sourceKeys: ['风格', '服装风格'], extractor: 'style' },
        { key: 'season', label: '适用季节', required: true, type: 'enum', options: SEASON_ENUM, sourceKeys: ['适用季节', '上市时节', '季节'], extractor: 'season' },
        { key: 'sleeve', label: '袖长', required: false, type: 'enum', options: SLEEVE_ENUM, sourceKeys: ['袖长'], extractor: 'sleeve' },
        { key: 'shipPromise', label: '发货承诺', required: true, type: 'enum', options: ['24小时内发货', '48小时内发货', '预售'], sourceKeys: ['发货时效', '发货承诺'] }
      ];
    }
    if (domain === 'household_paper') {
      return [
        { key: 'material', label: '主要原料', required: true, type: 'text', sourceKeys: ['原料成分', '材质', '主要原料'], extractor: 'material' },
        { key: 'netContent', label: '规格/数量', required: true, type: 'text', sourceKeys: ['规格', '抽数', '数量'], extractor: 'netContent' },
        { key: 'shipPromise', label: '发货承诺', required: true, type: 'enum', options: ['24小时内发货', '48小时内发货', '预售'], sourceKeys: ['发货承诺'] }
      ];
    }
    if (domain === 'electronics') {
      return [
        { key: 'model', label: '适用型号', required: true, type: 'text', sourceKeys: ['适用机型', '适用型号', '型号'], extractor: 'model' },
        { key: 'material', label: '材质', required: false, type: 'text', sourceKeys: ['材质', '质地'], extractor: 'material' },
        { key: 'shipPromise', label: '发货承诺', required: true, type: 'enum', options: ['24小时内发货', '48小时内发货', '预售'], sourceKeys: ['发货承诺'] }
      ];
    }
    return [
      { key: 'brand', label: '品牌', required: false, type: 'text', sourceKeys: ['品牌'] },
      { key: 'material', label: '材质/规格', required: false, type: 'text', sourceKeys: ['材质', '规格'], extractor: 'material' },
      { key: 'shipPromise', label: '发货承诺', required: true, type: 'enum', options: ['24小时内发货', '48小时内发货', '预售'], sourceKeys: ['发货承诺'] }
    ];
  }

  /* 3. 抖店 */
  if (targetKey === 'douyin') {
    if (isApparel || isInner) {
      return [
        { key: 'brand', label: '品牌', required: true, type: 'text', sourceKeys: ['品牌'], hint: '无品牌请填「无品牌」' },
        { key: 'material', label: '面料材质', required: true, type: 'text', sourceKeys: ['面料材质', '材质成分', '面料', '材质'], extractor: 'material' },
        { key: 'safety', label: '安全等级', required: true, type: 'enum', options: SAFETY_ENUM, sourceKeys: ['安全等级', '安全类别', '执行标准'], extractor: 'safety' },
        { key: 'thickness', label: '厚薄', required: false, type: 'enum', options: THICKNESS_ENUM, sourceKeys: ['厚薄'], extractor: 'thickness' },
        { key: 'itemNo', label: '货号', required: false, type: 'text', sourceKeys: ['货号', '款号'] }
      ];
    }
    if (domain === 'beauty') {
      return [
        { key: 'brand', label: '品牌', required: true, type: 'text', sourceKeys: ['品牌'] },
        { key: 'recordNo', label: '备案编号', required: true, type: 'text', sourceKeys: ['备案编号', '批准文号'] },
        { key: 'netContent', label: '净含量', required: true, type: 'text', sourceKeys: ['净含量', '规格'], extractor: 'netContent' }
      ];
    }
    if (domain === 'food' || domain === 'pet') {
      return [
        { key: 'brand', label: '品牌', required: true, type: 'text', sourceKeys: ['品牌'] },
        { key: 'netContent', label: '净含量', required: true, type: 'text', sourceKeys: ['净含量', '规格'], extractor: 'netContent' },
        { key: 'shelfLife', label: '保质期', required: true, type: 'text', sourceKeys: ['保质期'] }
      ];
    }
    return [
      { key: 'brand', label: '品牌', required: true, type: 'text', sourceKeys: ['品牌'], hint: '无品牌请填「无品牌」' },
      { key: 'material', label: '材质', required: false, type: 'text', sourceKeys: ['材质', '面料'], extractor: 'material' },
      { key: 'itemNo', label: '货号/型号', required: false, type: 'text', sourceKeys: ['货号', '型号'] }
    ];
  }

  /* 4. 1688 */
  if (targetKey === 'ali1688') {
    return [
      { key: 'itemNo', label: '货号', required: true, type: 'text', sourceKeys: ['货号', '款号', '商品编号'] },
      { key: 'material', label: '主面料/材质', required: true, type: 'text', sourceKeys: ['主面料成分', '材质成分', '面料', '材质'], extractor: 'material' },
      { key: 'moq', label: '起批量', required: true, type: 'enum', options: ['1件起批', '2件起批', '3件起批', '10件起批'], sourceKeys: ['起批量', '最小起订量'] },
      { key: 'dropship', label: '一件代发', required: false, type: 'enum', options: ['支持一件代发', '仅批发'], sourceKeys: ['一件代发'] },
      { key: 'deliverFrom', label: '发货地', required: false, type: 'text', sourceKeys: ['发货地'] }
    ];
  }

  /* 5. 通用 / 跨境 */
  return [
    { key: 'brand', label: 'Brand', required: false, type: 'text', sourceKeys: ['品牌', 'Brand'] },
    { key: 'material', label: 'Material', required: true, type: 'text', sourceKeys: ['材质', '面料', '材质成分', 'Material'], extractor: 'material' },
    { key: 'itemNo', label: 'SKU / Model No.', required: false, type: 'text', sourceKeys: ['货号', '型号', 'Model'] },
    { key: 'origin', label: 'Origin', required: false, type: 'text', sourceKeys: ['产地', '发货地', 'Origin'] }
  ];
}

/**
 * 获取「目标平台 × 叶子类目」的独立 FieldSpec 规范
 */
export function getTargetFieldSpec(targetKey, leafId) {
  const leaf = findTargetLeaf(targetKey, leafId);
  const fields = domainFieldsFor(targetKey, leaf.domain);
  return {
    specId: `${targetKey}:${leaf.id}`,
    targetKey,
    leaf,
    fields
  };
}

/**
 * 将来源事实（draft）+ 人工补录（fieldOverrides）逐格映射到目标平台 FieldSpec 并校验
 */
export function mapFactsToFieldSpec(draft, fieldSpec, fieldOverrides = {}) {
  const attrMap = new Map();
  (Array.isArray(draft && draft.attributes) ? draft.attributes : []).forEach((a) => {
    if (a && a.key && a.value) attrMap.set(String(a.key).trim(), { value: String(a.value).trim(), source: a.source || '来源采集' });
  });
  if (draft && draft.brand && !attrMap.has('品牌')) attrMap.set('品牌', { value: draft.brand, source: '核心字段' });
  if (draft && draft.itemNo && !attrMap.has('货号')) attrMap.set('货号', { value: draft.itemNo, source: '核心字段' });
  if (draft && draft.deliverFrom && !attrMap.has('发货地')) attrMap.set('发货地', { value: draft.deliverFrom, source: '核心字段' });

  const searchText = [
    String((draft && draft.title) || ''),
    ...Array.from(attrMap.entries()).map(([k, v]) => `${k}:${v.value}`)
  ].join(' ');

  return fieldSpec.fields.map((f) => {
    /* 1. 人工在当前平台弹窗里确认/补录的值优先级最高 → verified */
    const manual = fieldOverrides && fieldOverrides[f.key] != null ? String(fieldOverrides[f.key]).trim() : '';
    if (manual) {
      const enumValid = !f.options || f.options.includes(manual);
      return {
        ...f,
        value: manual,
        status: enumValid ? 'verified' : 'inferred',
        source: '人工确认',
        note: enumValid ? '' : `非标准枚举（可选：${f.options.join('/')}）`
      };
    }

    /* 2. 来源商品真实属性精确映射 */
    for (const sk of f.sourceKeys || []) {
      const hit = attrMap.get(sk);
      if (hit && hit.value) {
        if (f.options) {
          const exact = f.options.find((opt) => hit.value === opt || hit.value.includes(opt));
          if (exact) {
            return { ...f, value: exact, status: 'verified', source: `来源属性(${sk})`, note: '' };
          }
          return {
            ...f,
            value: hit.value,
            status: 'inferred',
            source: `来源属性(${sk})`,
            note: `需按目标平台枚举确认（${f.options.slice(0, 4).join('/')}）`
          };
        }
        return { ...f, value: hit.value, status: 'verified', source: `来源属性(${sk})`, note: '' };
      }
    }

    /* 3. 确定性正则提取自标题（标记为 inferred，不冒充已验证事实） */
    if (f.extractor && EXTRACTORS[f.extractor]) {
      const extracted = EXTRACTORS[f.extractor](searchText);
      if (extracted) {
        return {
          ...f,
          value: extracted,
          status: 'inferred',
          source: '标题提取(待确认)',
          note: '从标题提取，建议上架前确认'
        };
      }
    }

    /* 4. 缺失：绝不编造 */
    return {
      ...f,
      value: '',
      status: 'missing',
      source: '缺失',
      note: f.hint || (f.options ? `可选：${f.options.slice(0, 4).join('/')}` : '待补充')
    };
  });
}
