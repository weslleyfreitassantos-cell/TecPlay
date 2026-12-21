const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../public/js/18-orientacao-midia.js'),'utf8');
const api = vm.runInNewContext(source.slice(0,source.indexOf("localizedText(")) +
  ';({mediaDimensions,mediaAspectRatio,clearMediaOrientation,playlistZoneOrientation,mediaOrientationWarning})');
const frame = orientation => ({config:{orientation,zones:[{id:'main',width:100,height:100},{id:'side',width:25,height:100}]}});
const warning = (width,height,orientation,extra={}) => api.mediaOrientationWarning({
  width,height,type:'IMAGE',name:'campanha.png',frame:frame(orientation),zoneId:'main',...extra
});
test('proporções conhecidas e proporções reduzidas',()=>{
  for(const [w,h,expected] of [[1920,1080,'16:9'],[1080,1920,'9:16'],[800,600,'4:3'],[500,500,'1:1'],[1200,800,'3:2']])
    assert.equal(api.mediaAspectRatio(w,h),expected);
});
test('dimensões ausentes ou inválidas não produzem proporção ou aviso',()=>{
  for(const value of [undefined,null,0,-1,NaN,Infinity,'','abc',true]) {
    assert.equal(api.mediaAspectRatio(value,100),'');
    assert.equal(warning(100,value,'portrait'),false);
  }
});
test('avisa em ambas as orientações incompatíveis e aceita compatíveis',()=>{
  assert.equal(warning(1920,1080,'portrait'),true);
  assert.equal(warning(1080,1920,'landscape'),true);
  assert.equal(warning(1920,1080,'landscape'),false);
  assert.equal(warning(1080,1920,'portrait'),false);
});
test('quadrados, mídia ambígua, logos e arquivos não visuais não avisam',()=>{
  assert.equal(warning(500,500,'portrait'),false);
  assert.equal(warning(110,100,'portrait'),false);
  assert.equal(warning(1920,1080,'portrait',{name:'logo.png'}),false);
  assert.equal(warning(1920,1080,'portrait',{type:'AUDIO'}),false);
});
test('considera geometria da zona e omite geometria desconhecida',()=>{
  assert.equal(api.playlistZoneOrientation(frame('landscape'),'side'),'portrait');
  assert.equal(warning(1920,1080,'landscape',{zoneId:'side'}),true);
  assert.equal(warning(1920,1080,'landscape',{frame:null}),false);
  assert.equal(warning(1920,1080,'landscape',{zoneId:'missing'}),false);
  assert.equal(warning(1920,1080,'landscape',{frame:{config:{zones:[{id:'main',width:100,height:100}]}}}),false);
});
test('mudança da orientação após abrir recalcula o aviso',()=>{
  const resource=frame('portrait');
  const input={width:1920,height:1080,type:'VIDEO',name:'video.mp4',frame:resource,zoneId:'main'};
  assert.equal(api.mediaOrientationWarning(input),true);
  resource.config.orientation='landscape';
  assert.equal(api.mediaOrientationWarning(input),false);
});
