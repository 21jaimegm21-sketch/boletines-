import {suggestInvoice} from './factura-lector.mjs';

export const campos = {
  titular: ['Titular', 'private.titular'],
  identificador: ['DNI/NIE/NIF del titular', 'private.identificador'],
  direccion: ['Domicilio del titular', 'private.direccion'],
  cp_titular: ['CP del titular', 'private.cp_titular'],
  municipio_titular: ['Municipio del titular', 'private.municipio_titular'],
  provincia_titular: ['Provincia del titular', 'private.provincia_titular'],
  emplazamiento: ['Dirección de suministro / instalación', 'private.emplazamiento'],
  cp: ['CP de la instalación', 'private.cp'],
  municipio: ['Municipio de la instalación', 'private.municipio'],
  provincia: ['Provincia de la instalación', 'private.provincia'],
  cups: ['CUPS', 'private.cups'],
  referencia_catastral: ['Referencia catastral', 'private.referencia_catastral'],
  uso: ['Uso previsto', 'b.uso'],
  superficie: ['Superficie (m²)', 'b.superficie'],
  potencia: ['Potencia prevista (kW)', 'b.potencia'],
  diSeccion: ['Sección DI (mm²)', 'c.c4.values.secciones'],
  diLongitud: ['Longitud DI (m)', null],
  iga: ['IGA', 'c.c6.values.iga'],
  diferencial: ['Diferencial', 'c.c6.values.dif'],
  circuitos: ['Circuitos y protecciones', 'c.c6.values.circuitos'],
  tierra: ['Resistencia de tierra (Ω)', 'c.c5.values.resistencia'],
  aislamiento: ['Medida de aislamiento', null]
};

const fold = s => s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ');
const fmt = s => s.replace('.', ',');
const rules = [
  ['titular', /^(?:nombre (?:y apellidos )?(?:del )?)?titular(?: del suministro| del contrato| de la instalacion)?$/],
  ['identificador', /^(?:dni|nie|nif|cif|dni\/nif|dni\/nie\/nif) (?:del )?titular$/],
  ['direccion', /^(?:domicilio|direccion)(?: social| fiscal)? (?:del )?titular$/],
  ['cp_titular', /^(?:cp|codigo postal) (?:del )?titular$/],
  ['municipio_titular', /^(?:municipio|localidad) (?:del )?titular$/],
  ['provincia_titular', /^provincia (?:del )?titular$/],
  ['emplazamiento', /^(?:emplazamiento|direccion (?:de (?:la )?instalacion|(?:del? )?(?:punto de )?suministro))$/],
  ['cp', /^(?:cp|codigo postal) (?:de (?:la )?instalacion|de suministro)$/],
  ['municipio', /^(?:municipio|localidad) (?:de (?:la )?instalacion|de suministro)$/],
  ['provincia', /^provincia (?:de (?:la )?instalacion|de suministro)$/],
  ['cups', /^c\.?u\.?p\.?s\.?$/],
  ['referencia_catastral', /^(?:referencia|ref\.?) catastral$/],
  ['uso', /^(?:uso(?: previsto| de la instalacion)?|destino de la instalacion)$/],
  ['superficie', /^superficie(?: util| de la instalacion| de la vivienda)?(?: \(m2\))?$/],
  ['potencia', /^potencia (?:electrica )?(?:prevista|a certificar|de diseno)(?: \(kw\))?$/],
  ['diSeccion', /^(?:seccion (?:de (?:la )?)?(?:di|derivacion individual)|(?:di|derivacion individual)[ -]+seccion)(?: \(mm2\))?$/],
  ['diLongitud', /^(?:longitud (?:de (?:la )?)?(?:di|derivacion individual)|(?:di|derivacion individual)[ -]+longitud)(?: \(m\))?$/],
  ['iga', /^(?:iga|interruptor general automatico)(?: \(a\))?$/],
  ['diferencial', /^(?:diferencial|interruptor diferencial)(?: \d{1,2})?$/],
  ['circuitos', /^(?:circuitos y protecciones|protecciones de los circuitos)$/],
  ['tierra', /^(?:(?:resistencia|medida) (?:de (?:puesta a )?)?tierra|puesta a tierra medida)(?: \(.*\))?$/],
  ['aislamiento', /^(?:(?:resistencia|medida) de )?aislamiento(?: medido)?(?: \(.*\))?$/]
];

function clean(key, value, label='') {
  const v=value.normalize('NFKC').trim().replace(/\s+/g,' ');
  if (!v || v.length>250 || /^(?:pendiente|sin datos|no aplica|n\/a|--+)$/iu.test(v)) return '';
  const token=v.toUpperCase().replace(/[\s-]/g,'');
  if(key==='cups') return /^ES\d{16}[A-Z]{2}(?:\d[A-Z])?$/.test(token)?token:'';
  if(key==='referencia_catastral')return /^[A-Z0-9]{20}$/.test(token)?token:'';
  if(key==='identificador')return /^(?:\d{8}[A-Z]|[XYZ]\d{7}[A-Z]|[A-Z]\d{7}[0-9A-Z])$/.test(token)?token:'';
  if(key==='cp'||key==='cp_titular')return /^\d{5}$/.test(v)?v:'';
  if(key==='potencia'){
    const m=v.match(/^(\d{1,6}(?:[.,]\d{1,3})?)\s*(kW|W)?$/i);
    if(!m||(!m[2]&&!/\(kw\)$/.test(label)))return '';
    const n=Number(m[1].replace(',','.'))/(m[2]?.toLowerCase()==='w'?1000:1);
    return n>0?fmt(String(n)):'';
  }
  const units={superficie:['m2',/\(m2\)$/],diSeccion:['mm2',/\(mm2\)$/],diLongitud:['m',/\(m\)$/],tierra:['Ω',/\((?:ω|ohmios?)\)$/]};
  if(Object.hasOwn(units,key)){
    const [unit,marker]=units[key];
    const m=v.match(/^(\d{1,7}(?:[.,]\d{1,3})?)\s*(m2|mm2|m|Ω|ohmios?)?$/iu);
    if(!m||!(m[2]?m[2].toLowerCase()===unit.toLowerCase()||key==='tierra'&&/^ohmios?$/i.test(m[2]):marker.test(label)))return '';
    return fmt(String(Number(m[1].replace(',','.'))));
  }
  if(key==='aislamiento')return /^\d+(?:[.,]\d+)?\s*(?:[kMG]?\s*Ω|(?:mega|kilo)?ohmios?)$/iu.test(v)?v:'';
  if(key==='iga'||key==='diferencial')return /\d\s*(?:[km]?A\b)/i.test(v)?v:key==='iga'&&/^\d+$/.test(v)&&/\(a\)$/.test(label)?v+' A':'';
  return /\p{L}/u.test(v)?v:'';
}

export function valorActual(pack,key) {
  return campos[key][1]?.split('.').reduce((value,k)=>value?.[k],pack) || '';
}

export function preparar(paginas) {
  const groups = new Map(), avisos = new Set();
  for (const {texto,archivo,pagina} of paginas) {
    const fuente=archivo+(pagina?' · pág. '+pagina:'');
    const offer=(key,value,label)=>{
      const v=clean(key,value,label);
      if(!v){avisos.add(fuente+' · Comprueba '+campos[key][0]);return;}
      if(!groups.has(key))groups.set(key,new Map());
      const g=groups.get(key), id=fold(v);
      if(!g.has(id))g.set(id,{valor:v,fuentes:[]});
      if(!g.get(id).fuentes.includes(fuente))g.get(id).fuentes.push(fuente);
    };
    for(const line of texto.split(/\r?\n/)){
      const m=line.match(/^\s*([^:=]{1,90}?)\s*[:=]\s*(.+)$/);
      if(!m)continue;
      const label=fold(m[1]);
      const rule=rules.find(([,pattern])=>pattern.test(label));
      if(rule)offer(rule[0],m[2],label);
    }
    const bill=suggestInvoice(texto);
    if(bill.cups&&!groups.get('cups')?.get(fold(bill.cups))?.fuentes.includes(fuente))offer('cups',bill.cups);
    for(const [key,value] of [['titular',bill.titular_suministro],['emplazamiento',bill.direccion_instalacion]]){
      if(value&&![...(groups.get(key)?.values()||[])].some(item=>item.fuentes.includes(fuente)))offer(key,value);
    }
    if(bill.potencia_contratada)avisos.add(fuente+' · Potencia contratada no utilizada como potencia prevista.');
  }
  const datos=Object.fromEntries([...groups].map(([key,v])=>[key,[...v.values()]]));
  return {datos,avisos:[...avisos].slice(0,40)};
}

export function aplicar(pack, elegidos) {
  for(const [key,value] of Object.entries(elegidos)){
    if(!Object.hasOwn(campos,key)||!campos[key][1]||!value)continue;
    const path=campos[key][1].split('.');
    let o=pack;
    for(const p of path.slice(0,-1))o=o[p]??={};
    o[path.at(-1)]=value;
    if(path[0]==='c')pack.c[path[1]].applies='yes';
  }
}

function leerDocumento(file,timeout=180000) {
  return new Promise((resolve,reject)=>{
    const frame=document.createElement('iframe'), channel=new MessageChannel();
    frame.hidden=true;frame.title='Lector local de documentos';
    frame.src=new URL('./factura-motor.html?v=5',import.meta.url);
    const done=(fn,value)=>{clearTimeout(timer);channel.port1.close();frame.remove();fn(value);};
    const timer=setTimeout(()=>done(reject,Error('Se ha agotado el tiempo de lectura. Prueba con un documento más corto.')),timeout);
    channel.port1.onmessage=({data})=>data?.ok&&Array.isArray(data.paginas)
      ? done(resolve,data.paginas):done(reject,Error(data?.message||'No se pudo leer el documento.'));
    frame.addEventListener('load',()=>{
      try{frame.contentWindow.postMessage({type:'bp-lectura-expediente',file},location.origin,[channel.port2]);}
      catch{done(reject,Error('No se pudo iniciar el lector de documentos.'));}
    },{once:true});
    document.body.append(frame);
  });
}

export function propuestaDeCircuitos(paginas) {
  const tablas=[];
  for(const p of paginas){
    if(!Array.isArray(p.circuitos)||!p.circuitos.length)continue;
    const fuente=p.archivo+(p.pagina?' · pág. '+p.pagina:'');
    const tabla=p.circuitos.map((c,i)=>{
      const nombre=String(c.nombre??'').trim();
      const etiqueta=nombre.match(/^C[0-9]{1,2}\b/i)?.[0].toUpperCase()||'Fila '+(i+1);
      const potencia=String(c.potencia??'').trim();
      return {circuito:etiqueta,descripcion:nombre,potencia,
        longitud:String(c.longitud??''),seccion:String(c.seccion??''),proteccion:String(c.proteccion??''),fuente};
    });
    if(tabla.some(c=>!c.descripcion)||new Set(tabla.map(c=>c.circuito)).size!==tabla.length)continue;
    tablas.push(tabla);
  }
  if(!tablas.length)return {filas:[],difiere:false};
  const key=x=>JSON.stringify(x.map(({fuente,...row})=>row));
  if(tablas.some(tabla=>key(tabla)!==key(tablas[0])))return {filas:[],difiere:true};
  return {filas:tablas[0],difiere:false};
}

export async function leerExpediente(files, progress, lector=leerDocumento) {
  if(!files.length||files.length>10||files.reduce((sum,f)=>sum+f.size,0)>40*1024*1024)
    throw Error('Selecciona de 1 a 10 documentos (hasta 40 MB en total).');
  const paginas=[], incidencias=[];
  for(const [index,file] of files.entries()){
    progress('Leyendo documento '+(index+1)+' de '+files.length+'…');
    try{
      const pages=await lector(file);
      for(const {texto,pagina,aviso,circuitos} of pages){
        if(texto?.trim())paginas.push({texto,archivo:file.name,pagina,circuitos});
        if(aviso)incidencias.push(file.name+(pagina?' · pág. '+pagina:'')+' · '+aviso);
      }
    }catch(error){incidencias.push(file.name+' · '+error.message);}
  }
  const base=preparar(paginas);
  return {...base,incidencias,mezcla:(base.datos.cups?.length||0)>1,receptores:propuestaDeCircuitos(paginas)};
}
