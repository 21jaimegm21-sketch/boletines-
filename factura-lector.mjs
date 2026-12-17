// Only propose values near specific electricity supply labels. Nothing is persisted here.
const clean = s => s.normalize('NFKC').replace(/\u00a0/g,' ').replace(/[\t ]+/g,' ').trim();
const cut = s => clean(s.split(/\s+(?:NIF|DNI|CIF|NIE|CUPS|Tarifa(?: de acceso)?|N[uú]mero de contrato|Potencia contratada|Datos de pago|IBAN)(?:\b|\s*:)/iu)[0]);
export function suggestInvoice(raw) {
  const lines = raw.split(/\r?\n/).map(clean).filter(Boolean), values = {};
  const readLocal = (idx,rest) => clean(rest) || lines[idx+1] || '';
  function propose(key,value){
    if (!values[key]) values[key] = value;
    else if (values[key] !== value) values[key] = false;
  }
  // A contradictory field stays blank even if the first variant repeats later.
  function offer(key,value){if(values[key]!==false)propose(key,value);}
  for(let i=0;i<lines.length;i++){
    const line=lines[i]; let m;
    if((m=line.match(/^(?:c[oó]digo(?: universal)?(?: del? punto de suministro)?\s*\(?(?:CUPS)\)?|C\.?U\.?P\.?S\.?|c[oó]digo universal del punto de suministro)\s*[:.\-]?\s*(.*)$/iu))){
      const str=readLocal(i,m[1]).toUpperCase();
      const cups=str.match(/^ES(?:[ -]*\d){16}(?:[ -]*[A-Z]){2}(?:[ -]*\d[ -]*[A-Z])?(?![A-Z0-9])/u)?.[0].replace(/[ -]/g,'');
      if(cups)offer('cups',cups);
    }
    if((m=line.match(/^direcci[oó]n\s+(?:(?:(?:de|del)\s+)?(?:punto de\s+)?suministro|de la instalaci[oó]n)\s*[:.\-]?\s*(.*)$/iu))){
      let v=cut(readLocal(i,m[1]));
      const next=i+(clean(m[1])?1:2);
      const locality=line=>/^\d{5}\s+\p{L}/u.test(line||'');
      // Only bridge an address-component line to a following postal locality.
      // Do not absorb unrelated labels or use the billing address.
      const component=cut(lines[next]||'');
      if(v&&!/\b\d{5}\b/u.test(v)){
        if(locality(lines[next]))v+=`, ${component}`;
        else if(/^(?:(?:portal|escalera|bloque|planta|piso|puerta|bajo|entresuelo|ático)\b|\d{1,2}(?:[.ºª]|[ºª]\b))/iu.test(component)&&locality(lines[next+1]))v+=`, ${component}, ${cut(lines[next+1])}`;
      }
      if(v.length<=250&&/\p{L}/u.test(v)&&/\d|\b(?:s\/n|sin n[uú]mero)\b/iu.test(v))offer('direccion_instalacion',v);
    }
    if((m=line.match(/^(?:nombre(?: y apellidos)? del titular(?: (?:del contrato|del suministro))?|titular(?: (?:del contrato|del suministro|de la luz))?)\s*[:.\-]?\s*(.*)$/iu))){
      const v=cut(readLocal(i,m[1]));
      if(v.length<=180&&/\p{L}{2}/u.test(v)&&!/^\s*(?:NIF|CIF|DNI|NIE|Direcci[oó]n|Cliente|CUPS|Contrato|Potencia|Datos)\b/iu.test(v))offer('titular_suministro',v);
    }
    if((m=line.match(/^potencia(?:s)?(?: el[eé]ctrica)? contratada(?:s)?\s*[:.\-]?\s*(.*)$/iu))){
      const rows=m[1]?[m[1]]:[];
      for(const next of lines.slice(i+1,i+7)){
        if(/^(?:P[1-6]\b|(?:punta|llano|valle)\b|\d+[.,]?\d*\s*kW\b)/iu.test(next))rows.push(next);else break;
      }
      const periods=[],single=[];
      for(const row of rows){
        const marked=[...row.matchAll(/\b(P[1-6]|punta|llano|valle)\s*[:=\-]?\s*(\d{1,4}(?:[.,]\d{1,3})?)\s*kW\b/giu)];
        if(marked.length){for(const [,period,value] of marked)periods.push(`${/^p\d$/i.test(period)?period.toUpperCase():period.toLowerCase()}: ${value.replace('.',',')} kW`);}
        else for(const [,value] of row.matchAll(/\b(\d{1,4}(?:[.,]\d{1,3})?)\s*kW\b/giu))single.push(`${value.replace('.',',')} kW`);
      }
      if(periods.length&&single.length===0)offer('potencia_contratada',periods.join(' · '));
      else if(!periods.length&&single.length===1)offer('potencia_contratada',single[0]);
    }
  }
  return Object.fromEntries(Object.entries(values).filter(([,v])=>typeof v==='string'));
}
