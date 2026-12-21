
function createEditableTemplateStarter(spec) {
  const lines = spec.fields.map(field => [translateText(field.label), spec.defaults?.[field.key]])
    .filter(([,value]) => value != null && String(value).trim());
  const rows = Math.min(lines.length, 12);
  const columns = rows > 5 ? 2 : 1;
  const layers = [
    {type:'rectangle', x:0, y:0, w:100, h:20, color:'#164b96'},
    {type:'text', x:5, y:5, w:70, h:14, size:4.8, text:translateText(spec.name), color:'#ffffff'},
    {type:'logo', x:79, y:3, w:16, h:13}
  ];
  for (const [index, [label, value]] of lines.slice(0,rows).entries()) {
    const x = 5 + (index % columns) * 47;
    const y = 24 + Math.floor(index / columns) * 11;
    const w = columns === 2 ? 43 : 90;
    layers.push({type:'text', x, y, w, h:4, size:1.8, text:label, color:'#a9caff'});
    layers.push({type:'text', x, y:y+4, w, h:7, size:2.3, text:String(value), color:'#ffffff'});
  }
  if (spec.supportsImage && rows < 6) {
    layers.push({type:'image', x:55, y:27, w:40, h:55});
    for (const layer of layers.slice(3,-1)) layer.w = Math.min(layer.w, 46);
  }
  return {name:translateText(spec.name), sourceKey:spec.key, orientation:'16:9',
    duration_seconds:spec.defaultDuration, background_color:'#0b1324', layers};
}

function tplText(text) { return escapeHtml(translateText(text)); }

function renderTemplateCanvasControls(root, layers, selected, images, select, changed) {
  if (!root) return;
  const t = tplText;
  const types = [['text','Texto'],['rectangle','Retângulo'],['ellipse','Elipse'],['logo','Logo da empresa'],['image','Imagem']];
  const current = layers[selected];
  const opt = (v,label,chosen) => '<option value="'+escapeHtml(v)+'" '+(chosen?'selected':'')+'>'+t(label)+'</option>';
  const field = (label,key,value,type='number',extra='') => '<div class="field"><label>'+t(label)+'</label><input data-layer-field="'+key+'" type="'+type+'" value="'+escapeHtml(String(value ?? ''))+'" '+extra+'></div>';
  root.innerHTML = '<h4>'+t('Camadas')+'</h4><div class="tpl-editor-row"><select data-layer-add-type>'+types.map(([v,l])=>opt(v,l,false)).join('')+'</select><button type="button" class="btn btn-secondary" data-layer-add>'+t('Adicionar camada')+'</button></div>'+
    '<div class="field"><label>'+t('Camada selecionada')+'</label><select data-layer-select>'+layers.map((l,i)=>'<option value="'+i+'" '+(i===selected?'selected':'')+'>'+ (i+1)+'. '+t(types.find(v=>v[0]===l.type)?.[1] || 'Texto')+(l.type==='text' && l.text ? ' — '+escapeHtml(String(l.text).slice(0,22)) : '')+'</option>').join('')+'</select></div>'+
    (current ? '<div class="tpl-editor-row"><button type="button" class="btn btn-ghost" data-layer-up>'+t('Mover para cima')+'</button><button type="button" class="btn btn-ghost" data-layer-down>'+t('Mover para baixo')+'</button><button type="button" class="btn btn-danger" data-layer-delete>'+t('Excluir')+'</button></div>'+
    '<div class="field"><label>'+t('Tipo')+'</label><select data-layer-field="type">'+types.map(([v,l])=>opt(v,l,current.type===v)).join('')+'</select></div>'+
    (current.type==='text' ? '<div class="field"><label>'+t('Texto')+'</label><textarea data-layer-field="text" maxlength="500">'+escapeHtml(current.text || '')+'</textarea></div>'+
      field('Tamanho da fonte (%)','size',current.size || 5,'number','min="1" max="30" step="0.5"')+
      '<div class="field"><label>'+t('Tipografia')+'</label><select data-layer-field="font">'+[['sans','Moderna (Sans)'],['editorial','Editorial (Serif)'],['rounded','Arredondada'],['mono','Técnica (Mono)']].map(([v,l])=>opt(v,l,current.font===v)).join('')+'</select></div>'+
      '<div class="field"><label>'+t('Alinhamento')+'</label><select data-layer-field="align">'+[['left','Esquerda'],['center','Centralizado'],['right','Direita']].map(([v,l])=>opt(v,l,current.align===v)).join('')+'</select></div>' : '')+
    (['text','rectangle','ellipse'].includes(current.type) ? field('Cor da camada','color',current.color || '#ffffff','color') : '')+
    (['image','logo'].includes(current.type) ? '<div class="field"><label>'+t('Imagem da biblioteca (opcional)')+'</label><select data-layer-field="assetId">'+
      opt('', current.type === 'logo' ? 'Logo automático da empresa' : 'Sem imagem', !current.assetId && !current.sourceId)+
      (current.sourceId ? opt('@shared', 'Imagem compartilhada', !current.assetId) : '')+
      images.map(a=>'<option value="'+escapeHtml(a.id)+'" '+(current.assetId===a.id?'selected':'')+'>'+escapeHtml(a.original_filename)+'</option>').join('')+'</select></div>' : '')+
    '<div class="tpl-editor-row">'+field('Posição X (%)','x',current.x,'number','min="0" max="99" step="1"')+field('Posição Y (%)','y',current.y,'number','min="0" max="99" step="1"')+'</div>'+
    '<div class="tpl-editor-row">'+field('Largura (%)','w',current.w,'number','min="1" max="100"')+field('Altura (%)','h',current.h,'number','min="1" max="100"')+'</div>'+
    field('Opacidade (%)','opacity',current.opacity ?? 100,'number','min="0" max="100"') : '');
  root.querySelector('[data-layer-select]')?.addEventListener('change',e=>select(Number(e.target.value)));
  root.querySelector('[data-layer-add]')?.addEventListener('click',()=>{
    if(layers.length>=40) return;
    const type=root.querySelector('[data-layer-add-type]').value;
    layers.push({type,x:10,y:10,w:30,h:15,color:'#ffffff',text:'',size:5,font:'sans',opacity:100});
    select(layers.length-1); changed();
  });
  const move = d => { const n=selected+d; if(n<0 || n>=layers.length)return; [layers[selected],layers[n]]=[layers[n],layers[selected]]; select(n); changed(); };
  root.querySelector('[data-layer-up]')?.addEventListener('click',()=>move(1));
  root.querySelector('[data-layer-down]')?.addEventListener('click',()=>move(-1));
  root.querySelector('[data-layer-delete]')?.addEventListener('click',()=>{layers.splice(selected,1);select(Math.max(0,selected-1));changed();});
  root.querySelectorAll('[data-layer-field]').forEach(el=>el.addEventListener('input',()=>{
    const key=el.dataset.layerField;
    current[key]=['x','y','w','h','size','opacity'].includes(key) ? Number(el.value) : el.value;
    if(key==='assetId') {
      if (el.value === '@shared') current.assetId = '';
      else { current.sourceId = ''; select(selected); }
    }
    if(key==='type') { if(!['image','logo'].includes(el.value)){current.assetId='';current.sourceId='';} select(selected); }
  }));
}


async function openTemplatePublication(payload, id, existing, organizationId) {
  const data=await request('/api/admin/template-distribution');
  const t=tplText;
  openModal(translateText('Publicar na plataforma'),
    '<p>'+t('As imagens selecionadas serão compartilhadas com o público escolhido. O logo usa a identidade de cada empresa.')+'</p>'+
    '<div class="field"><label>'+t('Nome da peça')+'</label><input name="name" required maxlength="100" value="'+escapeHtml(payload.name)+'"></div>'+
    '<div class="field"><label>'+t('Distribuição de templates')+'</label><select name="audience"><option value="ALL" '+(existing?.audience!=='PLANS'?'selected':'')+'>'+t('Todas as empresas')+'</option><option value="PLANS" '+(existing?.audience==='PLANS'?'selected':'')+'>'+t('Planos selecionados')+'</option></select></div>'+
    '<div class="field"><label>'+t('Plano de distribuição')+'</label>'+data.plans.map(p=>'<label><input type="checkbox" name="planIds" value="'+escapeHtml(p.id)+'" '+((existing?.planIds || []).includes(p.id)?'checked':'')+'> '+escapeHtml(p.name)+'</label>').join('')+'</div>',
    translateText('Publicar na plataforma'),async form=>{
      await request('/api/admin/template-distribution/presets',{method:'POST',body:JSON.stringify({...payload,id,organizationId,
        name:form.get('name'),audience:form.get('audience'),planIds:form.getAll('planIds')})});
      toast(translateText('Publicado.'));
      document.querySelectorAll('[data-content-templates-view]').forEach(root=>void hydrateContentTemplatesView(root));
    });
}

async function openTemplateDistribution() {
  const data=await request('/api/admin/template-distribution');
  const t=tplText;
  const body='<div class="field"><label>'+t('Nome do plano')+'</label><input data-plan-name maxlength="80"><button type="button" class="btn btn-secondary" data-plan-create>'+t('Criar plano')+'</button></div>'+
    '<h4>'+t('Plano de distribuição')+'</h4>'+data.organizations.map(o=>'<div class="field"><label>'+escapeHtml(o.name)+'</label><select data-plan-org="'+escapeHtml(o.id)+'"><option value="">'+t('Sem plano')+'</option>'+data.plans.map(p=>'<option value="'+escapeHtml(p.id)+'" '+(o.plan_id===p.id?'selected':'')+'>'+escapeHtml(p.name)+'</option>').join('')+'</select></div>').join('')+
    '<h4>'+t('Modelos da plataforma')+'</h4>'+data.presets.map(p=>'<div class="tpl-editor-row"><span>'+escapeHtml(p.name)+'</span><button type="button" class="btn btn-ghost" data-platform-edit="'+escapeHtml(p.id)+'">'+t('Editar template')+'</button><button type="button" class="btn btn-danger" data-platform-delete="'+escapeHtml(p.id)+'">'+t('Excluir')+'</button></div>').join('');
  openModal(translateText('Distribuição de templates'),body,'Fechar',()=>{});
  const modal=document.getElementById('activeModal');
  modal.querySelector('[data-plan-create]').onclick=async()=>{
    try { await request('/api/admin/template-distribution/plans',{method:'POST',body:JSON.stringify({name:modal.querySelector('[data-plan-name]').value})}); await openTemplateDistribution(); }
    catch(e){toast(e.message,true);}
  };
  modal.querySelectorAll('[data-plan-org]').forEach(el=>el.onchange=async()=>{
    try { await request('/api/admin/template-distribution/organizations/'+encodeURIComponent(el.dataset.planOrg),{method:'PUT',body:JSON.stringify({planId:el.value})}); }
    catch(e){toast(e.message,true);await openTemplateDistribution();}
    finally { document.querySelectorAll('[data-content-templates-view]').forEach(root=>void hydrateContentTemplatesView(root)); }
  });
  modal.querySelectorAll('[data-platform-edit]').forEach(el=>el.onclick=()=>{
    const p=data.presets.find(v=>v.id===el.dataset.platformEdit);
    if(p) void openContentTemplateEditorModal('editable-canvas',{...p,id:null,platformId:p.id,template_key:p.templateKey,accent_color:p.accentColor,background_color:p.backgroundColor,duration_seconds:p.durationSeconds});
  });
  modal.querySelectorAll('[data-platform-delete]').forEach(el=>el.onclick=async()=>{
    if(!confirm(translateText('Excluir modelo da plataforma?')))return;
    try {await request('/api/admin/template-distribution/presets/'+encodeURIComponent(el.dataset.platformDelete),{method:'DELETE'});await openTemplateDistribution();
      document.querySelectorAll('[data-content-templates-view]').forEach(root=>void hydrateContentTemplatesView(root));}
    catch(e){toast(e.message,true);}
  });
}

