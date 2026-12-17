import {test} from 'node:test';
import assert from 'node:assert/strict';
import {suggestInvoice} from './factura-lector.mjs';
const cups='ES0123456789012345AB';
test('imports labelled supply fields, normalizing spaces and decimal points',()=>{
 assert.deepEqual(suggestInvoice(`Datos del suministro\nCUPS: ES 0123 4567 8901 2345 AB\nDirección del suministro: Calle Ejemplo 15\n12001 Castellón\nTitular: Empresa de Prueba SL NIF: B12345678\nPotencias contratadas\nP1: 4.6 kW\nP2: 3,45 kW`),{cups,direccion_instalacion:'Calle Ejemplo 15, 12001 Castellón',titular_suministro:'Empresa de Prueba SL',potencia_contratada:'P1: 4,6 kW · P2: 3,45 kW'});
});
test('reads all six contracted power periods on separate lines without taking consumption',()=>{
 const periods=Array.from({length:6},(_,i)=>`P${i+1}: ${21+i},5 kW`);
 assert.deepEqual(suggestInvoice(['Potencia contratada',...periods,'Energía consumida','P1: 100 kWh'].join('\n')),{potencia_contratada:periods.join(' · ')});
 assert.deepEqual(suggestInvoice(['Potencia contratada: '+periods[0],...periods.slice(1)].join('\n')),{potencia_contratada:periods.join(' · ')});
});

test('does not substitute client, billing address, bank numbers, usage, or billed units',()=>{
 assert.deepEqual(suggestInvoice(`Cliente: Cliente de Ejemplo\nDirección de facturación: Calle de Otro 23\nIBAN: ${cups}\nEnergía: 3,4 kWh\nPotencia facturada: 3 kW`),{});
});
test('drops ambiguous matches and accepts the optional final suffix',()=>{
 assert.deepEqual(suggestInvoice(`Titular: Persona A\nTitular: Persona B\nTitular: Persona A\nCUPS: ${cups}1F\nPotencia contratada: 3 kW o 4 kW`),{cups:`${cups}1F`});
});
test('leaves missing or unrecognized values blank instead of guessing',()=>{
 assert.deepEqual(suggestInvoice(`CUPS: ${cups}BOGUS\nTitular:\nNIF: B34567890\nDirección del suministro:\nCUPS: NO DISPONIBLE\nPotencia contratada: 20 kWh`),{});
});

test('reads adjacent label and value in a two-column layout',()=>{
 assert.deepEqual(suggestInvoice(`Direccion suministro   Calle de Prueba 12, 12002 Castellón\nPotencia contratada     4,6 kW`),{direccion_instalacion:'Calle de Prueba 12, 12002 Castellón',potencia_contratada:'4,6 kW'});
});


test('preserves portal and floor between the street and a postal locality',()=>{
 const address='Calle Ejemplo 15, Portal 2, piso 3, 12001 Castellón';
 for(const separator of [' ', '\n'])assert.deepEqual(suggestInvoice(`Dirección del suministro:${separator}Calle Ejemplo 15\nPortal 2, piso 3\n12001 Castellón\nDirección de facturación: Otra calle 5`),{direccion_instalacion:address});
 assert.deepEqual(suggestInvoice('Dirección del suministro: Calle Ejemplo 15\nDatos de pago\n12001 Castellón'),{direccion_instalacion:'Calle Ejemplo 15'});
});
