import test from 'node:test';
import assert from 'node:assert/strict';
import {preparar, aplicar, leerExpediente, valorActual} from './mtd-expediente.mjs';
const doc=(texto,archivo='ficticio.pdf',pagina=1)=>({texto,archivo,pagina});

test('separa el domicilio del suministro y atribuye los datos a su página',()=>{
  const {datos}=preparar([doc('Titular: Persona de Prueba\nDomicilio del titular: Calle Ficticia 4\nDirección de suministro: Plaza de Ensayo 10\nCUPS: ES0000000000000000AA\nReferencia catastral: 0000000XX0000X0000XX')]);
  assert.equal(datos.direccion[0].valor,'Calle Ficticia 4');
  assert.equal(datos.emplazamiento[0].valor,'Plaza de Ensayo 10');
  assert.equal(datos.cups[0].valor,'ES0000000000000000AA');
  assert.deepEqual(datos.referencia_catastral[0].fuentes,['ficticio.pdf · pág. 1']);
});
test('no confunde valores contratados, datos no identificados ni unidades ambiguas',()=>{
  const {datos,avisos}=preparar([doc('DNI: 00000000T\nDomicilio fiscal: Calle Ejemplo 8\nPotencia contratada: 4,6 kW\nPotencia prevista: 9.200\nMedida de aislamiento: pendiente')]);
  assert.deepEqual(datos,{});
  assert.ok(avisos.some(x=>x.includes('no utilizada')));
});
test('muestra versiones distintas, agrupa equivalencias y conserva procedencia',()=>{
  const {datos}=preparar([doc('Sección DI: 10 mm²\nPotencia prevista: 9200 W'),doc('Sección DI: 16 mm²\nPotencia prevista (kW): 9,20','foto.png'),doc('Sección DI (mm²): 10','otra.pdf',3)]);
  assert.deepEqual(datos.diSeccion,[{valor:'10',fuentes:['ficticio.pdf · pág. 1','otra.pdf · pág. 3']},{valor:'16',fuentes:['foto.png · pág. 1']}]);
  assert.deepEqual(datos.potencia,[{valor:'9,2',fuentes:['ficticio.pdf · pág. 1','foto.png · pág. 1']}]);
});
test('copia solo la selección y no inventa campos de memoria',()=>{
  const draft={private:{cups:'original'},c:{},extras:{firma:'sin cambiar'}};
  aplicar(draft,{titular:'Persona de Prueba',diSeccion:'16',aislamiento:'0,6 MΩ'});
  assert.equal(valorActual(draft,'diSeccion'),'16');
  assert.deepEqual(draft,{private:{cups:'original',titular:'Persona de Prueba'},c:{c4:{applies:'yes',values:{secciones:'16'}}},extras:{firma:'sin cambiar'}});
});
test('registra errores parciales sin perder el dato de otro documento',async()=>{
  const files=[{name:'malo.txt',size:10},{name:'bueno.png',size:100}];
  const result=await leerExpediente(files,()=>{},async file=>{
    if(file.name==='malo.txt')throw Error('Formato no admitido.');
    return [{texto:'Medida de aislamiento: 0,6 MΩ',pagina:1}];
  });
  assert.equal(result.datos.aislamiento[0].valor,'0,6 MΩ');
  assert.deepEqual(result.incidencias,['malo.txt · Formato no admitido.']);
  await assert.rejects(leerExpediente(Array(11).fill(files[0]),()=>{},()=>{}),/1 a 10/);
});

test('lee una ficha rellenable reconocida y no convierte POT CONT en potencia prevista',async()=>{
  const {fichaRellena}=await import('./factura-motor.mjs');
  const widget=(fieldName,fieldValue,fieldType='Tx')=>({subtype:'Widget',fieldName,fieldValue,fieldType});
  const fields={
    'COMBRE CLIENTE':'Persona de Prueba','NIF CLIENTE':'00000000T',
    'DIRECCION CLIENTE':'Calle Domicilio 4','DIRECCION SUMINSITRO':'Calle Instalación 9',
    'LOCALIDAD CLIENTE':'Localidad del titular','LOCALIDAD':'Localidad de suministro',
    'CPww':'12000','PROVINCIAff':'Castellón','REF CATASTRAL':'0000000XX0000X',
    'CUPS':'ES0000000000000000AA','USO':'Vivienda',
    'POT':'5750','TIERRA':'','AISLAMIENTO':'','SUP':'',
    'CIRCUITO1':'Alumbrado','potencia p2':'0,3','LONGITUD mRow1_2':'14','SECCION C1':'1,5'
  };
  const page=fichaRellena(Object.entries(fields).map(([k,v])=>widget(k,v)));
  const {datos,avisos}=preparar([doc(page.texto)]);
  assert.equal(datos.direccion[0].valor,'Calle Domicilio 4');
  assert.equal(datos.emplazamiento[0].valor,'Calle Instalación 9');
  assert.equal(datos.municipio[0].valor,'Localidad de suministro');
  assert.equal(datos.circuitos[0].valor,'Alumbrado, 0,3 kW, 14 m, 1,5 mm2');
  assert.equal(datos.referencia_catastral,undefined);
  assert.equal(datos.potencia,undefined);
  assert.equal(datos.aislamiento,undefined);
  assert.equal(datos.diSeccion,undefined);
  assert.equal(datos.iga,undefined);
  assert.ok(page.aviso.includes('POT CONT'));
  assert.ok(avisos.some(x=>x.includes('Referencia catastral')));
  assert.equal(fichaRellena([widget('NIF','12345678Z'),widget('CUPS','ES0000000000000000AA')]),null);
});

import {ordenCiebt} from './mtd-pack.mjs';

const caso=()=>({recordId:'piloto-5c',revision:1,pack:{
  dataConfirmed:true,private:{titular:'PRUEBA CIEBT AIECS',emplazamiento:'Calle Ficticia 10',cups:'ES0000000000000000AA',internal:'no exportar'},b:{uso:'vivienda',potencia:'9,2'},
  d:{applies:'yes',rows:['Alumbrado','Tomas','Cocina','Lavadora','Baño'].map((descripcion,i)=>({circuito:'C'+(i+1),descripcion}))}
}});
test('exporta solo la versión guardada y los datos permitidos',()=>{
  const result=ordenCiebt(caso());
  assert.equal(result.tipo,'boletines-pro.ciebt-piloto');
  assert.equal(result.datos.internal,undefined);
  assert.equal(result.circuitos.length,5);
  assert.equal(result.potenciaPrevistaKw,'9,2');
  assert.equal(result.destino,'borrador');
});
test('no copia una orden con cambios sin guardar, campos vacíos críticos o varios CUPS',()=>{
  const t=caso();assert.throws(()=>ordenCiebt({...t,dirty:true}),/guarda/);
  assert.throws(()=>ordenCiebt({...t,revision:null}),/guarda/);
  t.pack.private.cups='ES0000000000000000AA ES0000000000000000BB';assert.throws(()=>ordenCiebt(t),/CUPS/);
  t.pack.private.cups='';assert.throws(()=>ordenCiebt(t),/CUPS/);
});
test('no transforma una plantilla de otra topología',()=>{
  const t=caso(); t.pack.d.rows.pop();
  assert.throws(()=>ordenCiebt(t),/cinco circuitos/);
});
test('separa la orden de adaptación de la orden anterior y preserva los dos domicilios',()=>{
  const t=caso();t.pack.d.rows.pop();
  Object.assign(t.pack.private,{cp_titular:'12001',municipio_titular:'Castelló',provincia_titular:'Castellón',cp:'12200',municipio:'Onda',provincia:'Castellón',telefono:'no copiar',email:'no copiar'});
  assert.throws(()=>ordenCiebt({...t,adaptar:true}),/todos los circuitos/);
  const a=ordenCiebt({...t,adaptar:true,listaCompleta:true});
  assert.equal(a.version,2);assert.equal(a.circuitos.length,4);
  assert.deepEqual(a.adaptacion,{modo:'retirar-una-rama',listaCompleta:true,circuitosPlantilla:5});
  assert.equal(a.datos.cp,'12200');assert.equal(a.datos.cp_titular,'12001');
  assert.equal(a.datos.telefono,undefined);assert.equal(a.datos.email,undefined);
  assert.throws(()=>ordenCiebt({...t,adaptar:true,listaCompleta:true,dirty:true}),/guarda/);
  t.pack.d.rows[0].descripcion='COCÍNA';
  assert.throws(()=>ordenCiebt({...t,adaptar:true,listaCompleta:true}),/duplicados/);
});
test('frena exportación con suministros mezclados o datos del domicilio de la instalación incompletos',()=>{
  const t=caso();t.pack.d.rows.pop();
  assert.throws(()=>ordenCiebt({...t,adaptar:true,listaCompleta:true,mezcla:true}),/distintos suministros/);
  assert.throws(()=>ordenCiebt({...t,adaptar:true,listaCompleta:true}),/CP, municipio y provincia/);
  assert.equal(ordenCiebt(caso()).version,1); 
});
