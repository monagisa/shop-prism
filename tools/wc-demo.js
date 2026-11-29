import { renderWordCloud } from '../page/wordcloud.js';

const base = [
  ['好评', 72], ['非常好', 69], ['商品非常', 67], ['质量好', 54], ['包装严实', 47],
  ['物流快', 45], ['厚度', 38], ['异味', 13], ['便宜', 31], ['粘性好', 28],
  ['防水', 26], ['保暖', 24], ['颜色正', 22], ['尺寸标准', 19], ['值得回购', 17],
  ['客服态度好', 15], ['发货快', 14], ['没有破损', 12], ['性价比高', 11], ['柔软', 9],
  ['擦得干净', 8], ['吸水', 7], ['不掉毛', 6], ['无荧光', 5]
].map(([w, n]) => ({ w, n }));

window.__wc = renderWordCloud(document.getElementById('cloud'), base, {
  height: 360,
  onPick: (b) => console.log('pick', b.word)
});
console.log('boxes', window.__wc && window.__wc.boxes.length);
