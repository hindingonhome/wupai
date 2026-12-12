// All lengths and centre coordinates use millimetres in the part's Z-up frame.
export const partTypes = {
  box: ['长方体', {length:40, width:30, height:20}],
  cylinder: ['圆柱体', {diameter:30, height:40}],
  tube: ['管', {diameter:32, bore:22, height:40}],
  cone: ['锥体', {diameter:36, topDiameter:0, height:40}],
  pyramid: ['角锥', {length:40, width:32, height:38}],
  prism: ['棱柱', {diameter:36, height:32, sides:6}],
  sphere: ['球体', {diameter:36}],
  torus: ['圆环', {diameter:40, section:8}],
  roundedBox: ['圆角立方体', {length:36, width:36, height:36, radius:5}],
  shearedBox: ['剪切立方体', {length:32, width:32, height:32, offsetX:12, offsetY:0}],
  insert: ['嵌入体', {diameter:24, bore:12, head:32, height:26, lip:5}],
  slider: ['滑块', {length:48, width:32, topWidth:22, height:16}],
  ejectorPin: ['顶出销', {diameter:8, head:16, height:62, lip:5}],
  stretchRod: ['拉伸杆', {diameter:10, head:16, height:70, grip:12}]
};

export const fieldLabels = {
  length:'长度', width:'宽度', height:'高度', diameter:'直径', bore:'内径', topDiameter:'顶面直径',
  sides:'边数', section:'截面直径', radius:'圆角半径', offsetX:'顶部 X 偏移', offsetY:'顶部 Y 偏移',
  head:'端部直径', lip:'端部厚度', topWidth:'顶部宽度', grip:'夹持段长度'
};
export const coordinateLimit = 100000;
export function fieldBounds(key) {
  if (key==='sides') return [3,64];
  if (['x','y','z','offsetX','offsetY'].includes(key)) return [-coordinateLimit,coordinateLimit];
  return [key==='topDiameter'?0:0.01,coordinateLimit];
}
export function defaultPart(kind='box') {
  return {version:1, kind, dimensions:{...partTypes[kind][1]}, center:{x:0,y:0,z:0}};
}
export function validatePart(input) {
  if (input?.version!==1 || typeof input.kind!=='string' || !Object.prototype.hasOwnProperty.call(partTypes,input.kind)) throw Error('基础件类型无效。');
  const {kind}=input;
  const recipe=defaultPart(kind);
  for (const group of ['dimensions','center']) {
    for (const key of Object.keys(recipe[group])) {
      const value=input[group]?.[key], [min,max]=fieldBounds(key);
      if (!Number.isFinite(value) || value<min || value>max || (key==='sides'&&!Number.isInteger(value))) throw Error('请检查尺寸和中心坐标。');
      recipe[group][key]=value;
    }
  }
  const p=recipe.dimensions;
  if (p.bore>=p.diameter) throw Error('内径须小于直径。');
  if (p.head<=p.diameter) throw Error('端部直径须大于杆身直径。');
  if (p.lip>=p.height || 2*p.grip>=p.height) throw Error('端部或夹持段超过总高度。');
  if (2*p.section>=p.diameter) throw Error('截面直径须小于圆环外径的一半。');
  if (2*p.radius>Math.min(p.length,p.width,p.height)) throw Error('圆角半径超过最短边的一半。');
  return recipe;
}
