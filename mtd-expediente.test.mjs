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
