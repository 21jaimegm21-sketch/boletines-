"""Build the pinned on-site invoice engines without running dependency scripts."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tarfile import open as taropen
from urllib.request import urlopen
import sys

PACKAGES = [
    ('pdfjs-dist/-/pdfjs-dist-5.4.624.tgz','5c387457cd03cc2e7b9c9b1ed642e8148d1ba44c3b8e5b5b771526feb24b61b9','pdf',
        {'legacy/build/pdf.min.mjs':'pdf.min.mjs','legacy/build/pdf.worker.min.mjs':'pdf.worker.min.mjs','LICENSE':'LICENSE'},('cmaps/','standard_fonts/')),
    ('tesseract.js/-/tesseract.js-7.0.0.tgz','9a93bf51c3387f945d10a24bf8b3a4bf2e45c7c7161b8242aafbaf9d3c4b606a','ocr',
        {'dist/tesseract.min.js':'tesseract.min.js','dist/worker.min.js':'worker.min.js','LICENSE.md':'LICENSE-tesseract.md','dist/tesseract.min.js.LICENSE.txt':'tesseract.min.js.LICENSE.txt','dist/worker.min.js.LICENSE.txt':'worker.min.js.LICENSE.txt'},()),
    ('tesseract.js-core/-/tesseract.js-core-7.0.0.tgz','ba584355515eaff877552022853c0e71f2cb70466e759d1d6940484929718ee0','ocr',
        {'tesseract-core-lstm.wasm.js':'tesseract-core-lstm.wasm.js','tesseract-core-lstm.wasm':'tesseract-core-lstm.wasm','LICENSE':'LICENSE-core'},()),
    ('@tesseract.js-data/spa/-/spa-1.0.0.tgz','b6814aa0f4f672c6772b9a5323b85c19887d030ffcf571e5c41a8b066fbb9d16','ocr',
        {'4.0.0_best_int/spa.traineddata.gz':'spa.traineddata.gz'},()),
]

base=Path(sys.argv[1])/'factura-recursos'
for route,digest,group,mapping,folders in PACKAGES:
    with urlopen('https://registry.npmjs.org/'+route, timeout=25) as response:
        data=response.read(75*1024*1024)
    if sha256(data).hexdigest()!=digest:
        raise ValueError('Checksum incorrecto: '+route)
    with taropen(fileobj=BytesIO(data),mode='r:gz') as archive:
        extracted=set()
        for member in archive:
            if not member.isfile() or not member.name.startswith('package/'):
                continue
            name=member.name[len('package/'):]
            if name not in mapping and not name.startswith(folders):
                continue
            target=Path(mapping.get(name,name))
            if target.is_absolute() or '..' in target.parts:
                raise ValueError('Path no permitida: '+name)
            destination=base/group/target
            destination.parent.mkdir(parents=True,exist_ok=True)
            destination.write_bytes(archive.extractfile(member).read())
            extracted.add(name)
        if not mapping.keys()<=extracted:
            raise ValueError('Faltan archivos: '+str(mapping.keys()-extracted))
