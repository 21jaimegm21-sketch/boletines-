import {suggestInvoice} from './factura-lector.mjs';
const here = name => new URL(name, import.meta.url).href;
const pdfAssets = here('./factura-recursos/pdf/');
const ocrAssets = here('./factura-recursos/ocr/');
const errors={file:'Elige un PDF con texto o una foto en JPG, PNG o WebP.',size:'El archivo supera los 15 MB. Prueba con otro más pequeño.',pdf:'No se pudo leer este PDF. Comprueba que no tiene contraseña y que el texto se puede seleccionar.',scan:'No encontré texto seleccionable en el PDF. Prueba con una foto nítida de la factura impresa.',image:'No se pudo leer la foto. Prueba con otra en JPG, PNG o WebP.',pages:'El PDF tiene más de 12 páginas. Elige uno que solo contenga la factura.',engine:'No se pudo iniciar el lector. Puedes introducir los datos manualmente.'};
const fail = key => {throw new Error(errors[key]);};

// Read the values attached to the visible widgets, not the words behind them.
// This particular installer template has reused IDs and typos in field names.
// Require its identifying keys before making any positional/semantic assumptions.
export function fichaRellena(annotations) {
  const values = new Map(), duplicates = new Set();
  for(const entry of annotations) {
    if(entry.subtype!=='Widget' || entry.hidden || entry.noView ||
       !['Tx','Ch'].includes(entry.fieldType) || typeof entry.fieldName!=='string') continue;
    const k=entry.fieldName.trim().toUpperCase();
    let v=entry.fieldValue;
    if(Array.isArray(v))v=v.length===1?v[0]:'';
    if(typeof v!=='string')v='';
    v=v.replace(/[\r\n\t]+/g,' ').trim();
    if(v.length>250 || /^(?:[./-]+|off|sin datos|pendiente)$/i.test(v))v='';
    if(!values.has(k)||!values.get(k))values.set(k,v);
    else if(v&&v!==values.get(k))duplicates.add(k);
  }
  if(!['COMBRE CLIENTE','NIF CLIENTE','DIRECCION SUMINSITRO','CPWW','PROVINCIAFF','REF CATASTRAL','CUPS'].every(k=>values.has(k)))return null;
  const get=k=>duplicates.has(k)?'':(values.get(k)||'');
  const fields={
    'Titular':'COMBRE CLIENTE',
    'NIF del titular':'NIF CLIENTE',
    'Domicilio del titular':'DIRECCION CLIENTE',
    'Municipio del titular':'LOCALIDAD CLIENTE',
    'Dirección de suministro':'DIRECCION SUMINSITRO',
    'CP de la instalación':'CPWW',
    'Municipio de la instalación':'LOCALIDAD',
    'Provincia de la instalación':'PROVINCIAFF',
    'Referencia catastral':'REF CATASTRAL',
    'CUPS':'CUPS',
    'Uso':'USO'
  };
  const lines=Object.entries(fields).filter(([,k])=>get(k)).map(([label,k])=>label+': '+get(k));
  const num=(key,unit)=>/^\d+(?:[.,]\d+)?$/.test(get(key))?get(key)+' '+unit:'';
  const measure=(key,pattern)=>pattern.test(get(key))?get(key):'';
  const add=(label,value)=>{if(value)lines.push(label+': '+value);};
  add('Superficie',num('SUP','m²'));
  add('Sección DI',num('SECCION C2','mm²'));
  add('Longitud DI',num('LONGITUD MROW1_1','m'));
  add('IGA',num('INT MGNT','A')||measure('INT MGNT',/^\d+\s*A$/i));
  add('Resistencia de tierra',num('TIERRA','Ω')||measure('TIERRA',/^\d+(?:[.,]\d+)?\s*(?:Ω|ohmios?)$/iu));
  add('Medida de aislamiento',measure('AISLAMIENTO',/^\d+(?:[.,]\d+)?\s*(?:[kMG]?\s*Ω|(?:mega|kilo)?ohmios?)$/iu));
  const difs=[['INT DIF1','SENS1'],['INT DIF9','SENS9'],['INT DIF17','SENS17'],['INT DIF4','SENS DIF4']]
    .map(([i,s],idx)=>[num(i,'A'),num(s,'mA')].filter(Boolean).join(' / ') ? '#'+(idx+1)+' '+[num(i,'A'),num(s,'mA')].filter(Boolean).join(' / ') : '')
    .filter(Boolean);
  if(difs.length&&difs.some(v=>/\sA\b/i.test(v)))add('Diferencial',difs.join('; '));
  const circuits=[];
  for(const i of [2,1,...Array.from({length:21},(_,n)=>n+3)]){
    const name=get('CIRCUITO'+i);
    if(!/\p{L}{2}/u.test(name))continue;
    const sec=num('SECCION C'+(i===1?1:i+1),'mm²');
    const potencia=num('POTENCIA P'+(i+1),'kW');
    const longitud=num('LONGITUD MROW1_'+(i+1),'m');
    const proteccion=num('INT MGNT'+i,'A');
    const parts=[name,potencia,longitud,proteccion,sec].filter(Boolean);
    circuits.push({nombre:name,potencia,longitud,proteccion,seccion:sec,texto:parts.join(', ')});

  }
  const avisos=[];
  if(get('POT'))avisos.push('La casilla POT CONT es potencia contratada; no se ha copiado como potencia prevista.');
  if(get('AISLAMIENTO')&&!measure('AISLAMIENTO',/^\d+(?:[.,]\d+)?\s*(?:[kMG]?\s*Ω|(?:mega|kilo)?ohmios?)$/iu))
    avisos.push('La medida de aislamiento no indica una unidad clara.');
  if(circuits.length){
    const joined=circuits.map(x=>x.texto).join('; ');
    if(joined.length<=250)add('Circuitos y protecciones',joined);
    else avisos.push('La relación de circuitos es demasiado extensa para copiarla aquí. Revisa la tabla del PDF.');
  }
  if(duplicates.size)avisos.push('Hay casillas repetidas con valores distintos. Comprueba el original.');
  return {texto:lines.join('\n'),aviso:avisos.join(' '),circuitos:circuits};
}

async function pdfText(file, exped=false){
  let pdf;
  try{pdf=await import(`${pdfAssets}pdf.min.mjs`);}catch{fail('engine');}
  pdf.GlobalWorkerOptions.workerSrc=`${pdfAssets}pdf.worker.min.mjs`;
  const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useWasm:false,disableFontFace:true,cMapUrl:`${pdfAssets}cmaps/`,cMapPacked:true,standardFontDataUrl:`${pdfAssets}standard_fonts/`});
  try{
    let doc;try{doc=await task.promise;}catch{fail('pdf');}
    if(doc.numPages>(exped?20:12)){
      if(exped)throw new Error('El PDF tiene más de 20 páginas. Divídelo en archivos más cortos.');
      fail('pages');
    }
    let out='', paginas=[], scans=0;
    for(let i=1;i<=doc.numPages;i++){
      const page=await doc.getPage(i), txt=await page.getTextContent();
      let pageText='',line='',y;
      for(const item of txt.items){
        if(!('str' in item))continue;
        const pos=item.transform?.[5];
        if(line&&y!=null&&pos!=null&&Math.abs(pos-y)>3){pageText+=`${line.trim()}\n`;line='';}
        line+=`${item.str} `; y=pos;
        if(item.hasEOL){pageText+=`${line.trim()}\n`;line='';y=undefined;}
      }
      pageText+=`${line.trim()}\n`;
      if(exped){
        let aviso='';
        let rellena;
        try{rellena=fichaRellena(await page.getAnnotations({intent:'display'}));}catch{/* Fall back to PDF text. */}
        if(rellena?.texto){
          // A structured form is more reliable than the same labels rendered in a table.
          pageText=rellena.texto;
          aviso=rellena.aviso;
        }
        if(!/[\p{L}\p{N}]{2,}/u.test(pageText)){
          if(scans++>=8)aviso='Escaneo sin leer. Divide el PDF para revisar esta página.';
          else {
            const canvas=document.createElement('canvas');
            try{
              const original=page.getViewport({scale:1});
              const viewport=page.getViewport({scale:Math.min(3,2400/Math.max(original.width,original.height))});
              canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
              await page.render({canvas,viewport}).promise;
              pageText=await canvasText(canvas);
              if(!pageText.trim())aviso='No se ha encontrado texto legible.';
            }catch{aviso='No se ha podido leer el escaneo. Revisa esta página a mano.';}
            finally{canvas.width=canvas.height=0;}
          }
        }
        paginas.push({pagina:i,circuitos:rellena?.circuitos,texto:pageText.slice(0,20000),aviso:aviso||(pageText.length>20000?'Texto recortado; revisa esta página.':'')});
      }
      out+=pageText;
      page.cleanup();
      if(!exped&&out.length>180000)break;
    }
    if(exped)return paginas;
    if(!out.trim())fail('scan');
    return out;
  }finally{await task.destroy().catch(()=>{});}
}
function loadClassic(src){return new Promise((ok,no)=>{const script=document.createElement('script');script.src=src;script.onload=ok;script.onerror=no;document.head.append(script);});}
async function photoText(file){
  let image;try{image=await createImageBitmap(file,{imageOrientation:'from-image'});}catch{fail('image');}
  const canvas=document.createElement('canvas');
  const factor=Math.min(1,2600/Math.max(image.width,image.height));
  canvas.width=Math.max(1,Math.round(image.width*factor));canvas.height=Math.max(1,Math.round(image.height*factor));
  try{const ctx=canvas.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);}finally{image.close();}
  try{return await canvasText(canvas);}
  finally{canvas.width=canvas.height=0;}
}
async function canvasText(canvas){
  let worker;
  try{
    if(!window.Tesseract)await loadClassic(`${ocrAssets}tesseract.min.js`);
    // Blob wraps only the known same-site worker URL and inherits this page's CSP.
    worker=await window.Tesseract.createWorker('spa',1,{workerPath:`${ocrAssets}worker.min.js`,corePath:`${ocrAssets}tesseract-core-lstm.wasm.js`,langPath:ocrAssets,cacheMethod:'none',workerBlobURL:true});
    const {data}=await worker.recognize(canvas);return data.text;
  }catch{fail('engine');}finally{await worker?.terminate();}
}
async function read(file,exped){
  if(!(file instanceof File))fail('file');
  if(file.size>15*1024*1024)fail('size');
  const bytes=new Uint8Array(await file.slice(0,14).arrayBuffer());
  const pdf=bytes[0]===37&&bytes[1]===80&&bytes[2]===68&&bytes[3]===70&&bytes[4]===45;
  const img=(bytes[0]===255&&bytes[1]===216)||(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71)||
    (String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP');
  if(!pdf&&!img)fail('file');
  if(exped){
    if(pdf)return {paginas:await pdfText(file,true)};
    const texto=(await photoText(file)).slice(0,20000);
    return {paginas:[{texto,aviso:texto.trim()?'':'No se ha encontrado texto legible.'}]};
  }
  const raw=await (pdf?pdfText(file):photoText(file));
  return {format:pdf?'PDF':'Foto',fields:suggestInvoice(raw)};
}
let used=false;
if(typeof window!=='undefined')window.addEventListener('message',async e=>{
  if(used||e.origin!==location.origin||e.source!==parent||!['bp-lectura-factura','bp-lectura-expediente'].includes(e.data?.type)||!e.ports[0])return;
  used=true;
  const port=e.ports[0];
  try{port.postMessage({ok:true,...await read(e.data.file,e.data.type==='bp-lectura-expediente')});}
  catch(error){port.postMessage({ok:false,message:(Object.values(errors).includes(error?.message)||error?.message==='El PDF tiene más de 20 páginas. Divídelo en archivos más cortos.')?error.message:errors.engine});}
  finally{port.close();}
});
