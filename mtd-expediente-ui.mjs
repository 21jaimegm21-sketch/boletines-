import {aplicar, campos, leerExpediente, valorActual} from './mtd-expediente.mjs?v=3';

const node=(tag,text='')=>{
  const e=document.createElement(tag);e.textContent=text;return e;
};
const button=(text,action)=>{
  const e=node('button',text);e.className='ppt-mtd-btn primary';e.type='button';e.addEventListener('click',action);return e;
};

export function panelExpediente({pack,state,run,status,apply,redraw}) {
  const panel=node('section'); panel.className='ppt-mtd-card';
  const file=node('input'); file.type='file';file.multiple=true;
  file.accept='.pdf,.jpg,.jpeg,.png,.webp';
  const label=node('label','Documentos del asociado (PDF, JPG, PNG o WebP)');
  label.className='ppt-mtd-label';label.append(file);
  const read=button('Preparar expediente',()=>run(async()=>{
    state.result=null;
    try{
      state.result=await leerExpediente(Array.from(file.files),status);
      state.applied=false;state.receptoresCopiados=false;
      status('Lectura terminada. Revisa las propuestas antes de copiarlas al borrador.');
    }finally{redraw();}
  }));
  panel.append(node('h3','Preparar expediente'), node('p','Selecciona hasta 10 documentos (15 MB por archivo y 40 MB en total). La lectura se hace en este navegador: no se envían los archivos ni su texto a una IA.'), label, read);
  const result=state.result;
  if(!result)return panel;
  const found=node('section');
  found.append(node('h4','Datos encontrados'),node('p','Comprueba cada dato con su documento. Los cambios sobre un valor que ya existe y las discrepancias requieren elegir una opción.'));
  const selected=new Map();
  for(const [key,[title,path]] of Object.entries(campos)){
    const options=result.datos[key];
    if(!options?.length)continue;
    const field=node('div');field.className='ppt-mtd-field-review';
    const old=valorActual(pack,key);
    const differs=!!old&&options.some(item=>item.valor!==old);
    const ambiguous=options.length>1;
    field.append(node('strong',title));
    if(ambiguous)field.append(node('p','Hay valores distintos en los documentos.'));
    if(differs)field.append(node('p','Ya consta en la memoria: '+old));
    const list=node('ul');
    for(const option of options){
      const li=node('li',option.valor);
      const source=node('small',option.fuentes.join(' / '));
      li.append(node('br'),source);list.append(li);
    }
    field.append(list);
    if(!path){
      field.append(node('p','Solo para la revisión: este dato no tiene un campo propio en la memoria web.'));
    }else if(!state.applied){
      const select=node('select');
      select.className='ppt-mtd-field';
      select.setAttribute('aria-label','Copiar '+title);
      const prompt=node('label','Copiar '+title);prompt.className='ppt-mtd-label';
      for(const [index,text] of [['','No copiar'],...options.map((item,i)=>[String(i),item.valor])]){
        const choice=node('option',text);choice.value=index;select.append(choice);
      }
      if(!differs&&!ambiguous){select.value='0';selected.set(key,options[0].valor);}
      select.addEventListener('change',()=>{
        if(select.value==='')selected.delete(key);
        else selected.set(key,options[Number(select.value)].valor);
      });
      prompt.append(select);field.append(prompt);
    }
    found.append(field);
  }
  if(!Object.keys(result.datos).length)found.append(node('p','No se han reconocido campos claros. Revisa los originales o usa «Pegar datos».'));
  const missing=Object.entries(campos).filter(([key])=>!result.datos[key]&&!valorActual(pack,key));
  const pending=node('section');
  pending.append(node('h4','Datos no localizados'));
  if(missing.length){
    pending.append(node('p','No se han detectado en estos documentos ni constan en la memoria, si aplican. Comprueba los originales: una lectura incompleta no demuestra que falten.'));
    const list=node('ul');
    for(const [, [title]] of missing)list.append(node('li',title));
    pending.append(list);
  }else pending.append(node('p','Se han localizado todos los campos de este repaso. Aún debes confirmar la ficha.'));
  const issues=node('section');
  const all=[...result.incidencias,...result.avisos];
  if(all.length){
    const list=node('ul');for(const issue of all)list.append(node('li',issue));
    issues.append(node('h4','Avisos de lectura'),list);
  }
  panel.append(found,pending,issues);
  if(result.mezcla){
    const aviso=node('p','Se han detectado CUPS diferentes. No se puede copiar nada de este lote. Quita los documentos del otro suministro y vuelve a leerlo.');
    aviso.setAttribute('role','alert');panel.append(aviso);return panel;
  }
  if(result.receptores?.difiere)panel.append(node('p','Hay tablas de circuitos distintas. Revisa los originales; no se copiará ninguna.'));
  const filas=result.receptores?.filas||[];
  if(filas.length){
    const section=node('section');
    section.append(node('h4','Circuitos encontrados en la tabla del instalador'));
    const ul=node('ul');
    for(const f of filas)ul.append(node('li',[f.circuito,f.descripcion,f.potencia,f.longitud,f.seccion,f.proteccion,f.fuente].filter(Boolean).join(' · ')));
    section.append(ul);
    const copy=button('Copiar la tabla de circuitos al borrador',()=>{
      if(pack.d.rows.length&& !window.confirm('Ya hay una tabla de receptores en la memoria. ¿Sustituirla por la tabla del documento?'))return;
      pack.d.applies='yes';
      pack.d.rows=filas.map(({circuito,descripcion,potencia})=>({circuito,descripcion,potencia:potencia.replace(/\s*kW$/iu,'')}));
      state.receptoresCopiados=true;apply();
      status('Tabla copiada al borrador. Revisa los datos técnicos y guarda en la ficha.');
      redraw();
    });
    copy.disabled=!!state.receptoresCopiados;
    section.append(copy);
    panel.append(section);
  }
  if(!state.applied&&Object.keys(result.datos).some(key=>campos[key][1])){
    panel.append(button('Copiar selección al borrador',()=>{
      if(!selected.size){status('Selecciona al menos un dato para copiar.');return;}
      aplicar(pack,Object.fromEntries(selected));
      state.applied=true;
      apply();
      status('Datos copiados al borrador. Revisa los datos técnicos y guarda el borrador en esta ficha.');
      redraw();
    }));
  }
  return panel;
}
