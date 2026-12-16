import json, re, unicodedata, urllib.request, io
from datetime import datetime, time, timezone
from zoneinfo import ZoneInfo
from urllib.parse import urlsplit, parse_qs
from email.utils import parsedate_to_datetime
from defusedxml import ElementTree

FEED='https://www.boe.es/rss/canal_leg.php?l=l&c=115'
MADRID=ZoneInfo('Europe/Madrid')
MAX_BYTES=512_000
RULES=(
 ('Autoconsumo','Acceso a red para recarga y autoconsumo',r'\b(?:infraestructuras? de recarga).*\bautoconsumo\b'),
 ('Autoconsumo','Autoconsumo y almacenamiento distribuido',r'\bautoconsumo.*\balmacenamiento distribuido\b'),
 ('Autoconsumo','Autoconsumo eléctrico',r'\bautoconsumo\b'),
 ('Autoconsumo','Energía fotovoltaica',r'\bfotovoltaic[oa]s?\b'),
 ('Normativa','Instalaciones de baja tensión',r'\b(?:baja tension|rebt)\b'),
 ('Normativa','Plataforma de certificados de ahorro energético',r'\bplataforma electronica.*\bcertificados? de ahorro energetico\b'),
 ('Normativa','Certificados de ahorro energético',r'\bcertificados? de ahorro energetico\b'),
 ('Normativa','Conexión y seguridad en la red eléctrica',r'\b(?:redes de transporte y distribucion de energia electrica|acceso y conexion)\b'),
 ('Normativa','Infraestructuras de recarga',r'\binfraestructuras? de recarga\b'),
 ('Sector','Bombas de calor y ahorro energético',r'\bbomba de calor\b'),
 ('Sector','Comunidades energéticas',r'\b(?:comunidades de energias renovables|comunidades ciudadanas de energia)\b'),
 ('Sector','Planificación de la red eléctrica',r'\bplanificacion de la red de transporte de energia electrica\b'),
 ('Sector','Catálogo de medidas de eficiencia energética',r'\bcatalogo de medidas estandarizadas de eficiencia energetica\b'),
)

def get_feed():
    with urllib.request.urlopen(FEED,timeout=12) as r:
        if r.geturl()!=FEED:
            raise ValueError('Unexpected redirect')
        return r.read(MAX_BYTES+1)

def parse(data):
    if len(data)>MAX_BYTES: raise ValueError('Unexpected feed size')
    root=ElementTree.fromstring(data,forbid_dtd=True)
    channel=root.find('channel')
    if root.tag!='rss' or channel is None or not channel.findtext('title'):
        raise ValueError('Unexpected feed shape')
    items={}
    nodes=channel.findall('item')
    # This is a rolling two-month feed. An empty channel is abnormal; never erase the last good edition.
    if not nodes: raise ValueError('Empty rolling feed')
    for node in nodes:
        title=node.findtext('title')
        url=node.findtext('link')
        date=node.findtext('pubDate')
        if not title or not url or not date: raise ValueError('Unexpected entry shape')
        u=urlsplit(url)
        if u.scheme!='https' or u.netloc!='www.boe.es': raise ValueError('Unexpected source URL')
        id=(parse_qs(u.query).get('id') or [''])[0]
        if not id: raise ValueError('Missing BOE identifier')
        pdate=parsedate_to_datetime(date)
        if pdate.tzinfo is None: raise ValueError('Missing datetime offset')
        day=pdate.astimezone(MADRID).date().isoformat()
        plain=''.join(c for c in unicodedata.normalize('NFD',title.lower()) if not unicodedata.combining(c))
        match=next(((key,topic) for key,topic,rule in RULES if re.search(rule,plain)),None)
        if not match or not re.fullmatch(r'BOE-[AB]-\d{4}-\d+',id) or u.path!='/diario_boe/txt.php': continue
        items[id]={'id':id,'title':title,'url':url,'date':day,'rssPubDate':date,'category':match[0],'topic':match[1]}
    return sorted(items.values(),key=lambda a:(a['date'],a['id']),reverse=True),len(nodes)

def refresh(old,clock,fetch=get_feed):
    now=clock.astimezone(timezone.utc).isoformat()
    try:
        items,count=parse(fetch())
    except (OSError,ValueError,SyntaxError) as e:
        return {**old,'lastAttemptAt':now,'outcome':'failure','diagnostic':type(e).__name__}
    fresh={item['id']:item for item in items}
    saved={item['id']:item for item in old.get('items',[])}
    new=len(fresh.keys()-set(old.get('seen',[])))
    merged=sorted((saved|fresh).values(),key=lambda a:(a['date'],a['id']),reverse=True)[:30]
    return {'lastAttemptAt':now,'lastSuccessAt':now,'outcome':'new' if new else 'same','newCount':new,'feedCount':count,'items':merged,'seen':sorted(set(old.get('seen',[]))|fresh.keys())}


def from_published(url):
    from urllib.error import HTTPError
    from time import time
    request=urllib.request.Request(url+'?check='+str(int(time())),headers={'Cache-Control':'no-cache'})
    try:
        with urllib.request.urlopen(request,timeout=15) as reply:
            if reply.geturl()!=request.full_url: raise ValueError('Unexpected edition redirect')
            prior=json.loads(reply.read(MAX_BYTES+1))
    except HTTPError as e:
        if e.code==404: return {}
        raise
    if prior.get('schema')!=1 or not prior.get('lastSuccessAt') or not isinstance(prior.get('items'),list) or not isinstance(prior.get('seen'),list):
        raise ValueError('Invalid previous edition; not replacing published snapshot')
    return prior


def checked_since(prior, clock, local_time):
    if prior.get('outcome') not in ('new', 'same'):
        return False
    try:
        stamp = datetime.fromisoformat(prior.get('lastSuccessAt', ''))
    except (TypeError, ValueError):
        return False
    if stamp.tzinfo is None:
        return False
    local_day = clock.astimezone(MADRID).date()
    start = datetime.combine(local_day, local_time, MADRID)
    return start <= stamp <= clock


def write_edition(path,prior):
    import os,tempfile
    data=refresh(prior,datetime.now(timezone.utc))
    if not data.get('lastSuccessAt'):
        raise RuntimeError('Cannot publish until at least one BOE pull succeeds')
    data['schema']=1
    data.pop('diagnostic',None)
    with tempfile.NamedTemporaryFile(mode='w',encoding='utf-8',dir=path.parent,delete=False) as out:
        json.dump(data,out,ensure_ascii=False,separators=(',',':'))
    os.replace(out.name,path)
    print(f"BOE: {data['outcome']}; {len(data['items'])} artículos; última revisión correcta: {data['lastSuccessAt']}")


def tests():
    from datetime import timedelta
    from xml.sax.saxutils import escape
    def fixture(title):
        return (f'''<?xml version="1.0" encoding="ISO-8859-1"?>
<rss version="2.0"><channel><title>BOE de prueba</title>
<item><title>{escape(title)}</title><link>https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-101</link>
<pubDate>Sat, 12 Dec 2026 00:00:00 +0100</pubDate></item></channel></rss>''').encode('latin-1')
    def timeout(): raise TimeoutError('test only')
    now=datetime.now(timezone.utc)
    get=lambda:fixture('Almacenamiento distribuido y autoconsumo eléctrico')
    original=refresh({},now,get)
    assert original['outcome']=='new' and original['items'][0]['date']=='2026-12-12'
    assert original['items'][0]['category']=='Autoconsumo' and 'eléctrico' in original['items'][0]['title']
    same=refresh(original,now+timedelta(days=1),get)
    assert same['outcome']=='same' and same['items']==original['items'] and same['lastSuccessAt']!=original['lastSuccessAt']
    for fetch in (timeout,lambda:b'garbage',lambda:b'<rss><channel><title>Empty</title></channel></rss>',lambda:b'<!DOCTYPE rss><rss/>'):
        failed=refresh(same,now+timedelta(days=2),fetch)
        assert failed['outcome']=='failure' and failed['items']==same['items'] and failed['lastSuccessAt']==same['lastSuccessAt']
    assert not refresh({},now,timeout).get('lastSuccessAt')
    assert refresh(failed,now+timedelta(days=3),get)['outcome']=='same'
    assert refresh(original,now,lambda:fixture('Gas natural'))['items']==original['items']
    cutoff = time(8, 17)
    for now_string, early, on_time in (
        ('2026-12-16T07:43:00+00:00', '2026-12-16T07:16:59+00:00', '2026-12-16T07:17:00+00:00'),
        ('2026-07-16T07:43:00+00:00', '2026-07-16T06:16:59+00:00', '2026-07-16T06:17:00+00:00'),
    ):
        clock = datetime.fromisoformat(now_string)
        assert checked_since({'outcome':'same','lastSuccessAt':on_time}, clock, cutoff)
        assert checked_since({'outcome':'new','lastSuccessAt':on_time}, clock, cutoff)
        for stamp in (early, '2026-07-15T06:17:00+00:00', '2027-01-01T08:17:00+00:00', 'broken', '2026-12-16T08:20:00'):
            assert not checked_since({'outcome':'same','lastSuccessAt':stamp}, clock, cutoff)
        assert not checked_since({'outcome':'failure','lastSuccessAt':on_time}, clock, cutoff)
        assert not checked_since({}, clock, cutoff)
    print('BOE refresh checks passed')


if __name__=='__main__':
    import argparse
    from pathlib import Path
    parser=argparse.ArgumentParser()
    parser.add_argument('--test',action='store_true')
    parser.add_argument('--output',type=Path)
    parser.add_argument('--previous')
    parser.add_argument('--skip-if-checked-since', type=time.fromisoformat)
    args=parser.parse_args()
    if args.test: tests()
    else:
        if not args.output: parser.error('Provide --output')
        prior=from_published(args.previous) if args.previous else {}
        if args.skip_if_checked_since and checked_since(prior, datetime.now(timezone.utc), args.skip_if_checked_since):
            print('BOE: ya hay una revisión correcta publicada desde la hora prevista; sin segunda publicación')
        else:
            write_edition(args.output,prior)
