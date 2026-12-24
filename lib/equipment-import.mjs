//김성범_20261224 : 장비 엑셀을 브라우저에서 읽고 원본 호기 정보를 공통 형식으로 변환
const decoder = new TextDecoder();

async function unzipEntries(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22, min = Math.max(0, bytes.length - 65557); i >= min; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw Error('엑셀 파일의 ZIP 구조를 확인하지 못했습니다.');
  const count = view.getUint16(end + 10, true), directory = view.getUint32(end + 16, true);
  const entries = new Map();
  let cursor = directory;
  for (let i = 0; i < count; i++) {
    if (view.getUint32(cursor, true) !== 0x02014b50) throw Error('엑셀 파일의 항목을 읽지 못했습니다.');
    const method = view.getUint16(cursor + 10, true), compressedSize = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true), extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true), localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    const localNameLength = view.getUint16(localOffset + 26, true), localExtraLength = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = bytes.slice(start, start + compressedSize);
    if (name.endsWith('.xml') || name.endsWith('.rels')) {
      let contents;
      if (method === 0) contents = compressed;
      else if (method === 8) {
        const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        contents = new Uint8Array(await new Response(stream).arrayBuffer());
      } else throw Error('지원하지 않는 엑셀 압축 방식입니다.');
      entries.set(name, decoder.decode(contents));
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

const unescapeXml = (value) => value.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const xmlAttribute = (attrs, name) => unescapeXml(attrs.match(new RegExp(`(?:^|\\s)(?:[\\w.-]+:)?${name}="([^"]*)"`))?.[1] || '');
const xmlElements = (raw, name) => {
  const result = [], pattern = new RegExp(`<(?:(?:[\\w.-]+):)?${name}\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${name}\\s*>)`, 'g');
  for (const match of raw.matchAll(pattern)) result.push({ attrs: match[1], body: match[2] || '' });
  return result;
};
const xmlText = (raw) => unescapeXml(raw.replace(/<[^>]*>/g, ''));
const columnIndex = (ref) => {
  const letters = ref.match(/^[A-Z]+/i)?.[0]?.toUpperCase() || '';
  return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
};
const cellValue = (type, body, strings) => {
  const raw = xmlElements(body, type === 'inlineStr' ? 'is' : 'v')[0]?.body || '';
  const text = xmlText(raw);
  return type === 's' ? (strings[Number(text)] || '') : text;
};
const excelDate = (value) => {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const serial = Number(value);
  if (!Number.isFinite(serial) || serial < 1 || serial > 100000) return '';
  return new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000).toISOString().slice(0, 10);
};
const clean = (value) => String(value || '').trim();

function serialFor(row, headers, values) {
  const indexes = [...headers].filter(([, label]) => /시리얼\s*번호/i.test(label)).map(([index]) => index);
  const candidates = indexes.map((index) => ({ index, value: clean(values.get(index)) })).filter((item) => item.value);
  const complete = candidates.find((item) => item.value.includes('-'));
  if (complete) return { serial: complete.value, sourceSerial: complete.value };
  for (const { index, value } of candidates) {
    const pieces = [value];
    for (let next = index + 1; next <= index + 6 && !headers.get(next); next++) {
      const part = clean(values.get(next));
      if (part && part !== '-') pieces.push(part);
    }
    if (pieces.length > 1) return { serial: pieces.join('-'), sourceSerial: pieces.join('-') };
    return { serial: '', sourceSerial: value };
  }
  return { serial: '', sourceSerial: '' };
}

//김성범_20261224 : 시트별 머리글 차이를 유지하면서 고객사와 제조·출하 정보를 추출
export async function parseEquipmentWorkbook(file) {
  if (!file?.name?.toLowerCase().endsWith('.xlsx')) throw Error('.xlsx 파일을 선택해 주세요.');
  if (file.size > 10000000) throw Error('10MB 이하의 엑셀 파일을 선택해 주세요.');
  const entries = await unzipEntries(file);
  const workbook = entries.get('xl/workbook.xml') || '';
  const relationships = entries.get('xl/_rels/workbook.xml.rels') || '';
  const relMap = new Map(xmlElements(relationships, 'Relationship').map((r) => [xmlAttribute(r.attrs, 'Id'), xmlAttribute(r.attrs, 'Target')]));
  const stringsXml = entries.get('xl/sharedStrings.xml');
  const strings = stringsXml ? xmlElements(stringsXml, 'si').map((item) => xmlElements(item.body, 't').map((t) => xmlText(t.body)).join('')) : [];
  const output = [];
  for (const sheet of xmlElements(workbook, 'sheet')) {
    const target = relMap.get(xmlAttribute(sheet.attrs, 'id'));
    if (!target) continue;
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
    const sheetXml = entries.get(path);
    if (!sheetXml) continue;
    const rows = xmlElements(sheetXml, 'row');
    let headers = null;
    for (const row of rows) {
      const values = new Map(xmlElements(row.body, 'c').map((cell) => [columnIndex(xmlAttribute(cell.attrs, 'r')), cellValue(xmlAttribute(cell.attrs, 't'), cell.body, strings)]));
      const cells = [...values.entries()];
      if (cells.some(([, value]) => /제품명/.test(value))) { headers = new Map(cells.map(([index, value]) => [index, clean(value)])); continue; }
      if (!headers) continue;
      const find = (pattern) => [...headers].find(([, label]) => pattern.test(label))?.[0];
      const get = (pattern) => clean(values.get(find(pattern)));
      const model = get(/제품명/);
      if (!model) continue;
      const unitColumn = find(/호기명|호기\s*번호/);
      const unitNo = clean(values.get(unitColumn)) || String(xmlAttribute(row.attrs, 'r'));
      const serial = serialFor(row, headers, values);
      const manufactureColumn = find(/제작시점|제조일/);
      const shippedColumn = find(/출하일/);
      const notes = [...headers].filter(([, label]) => /비고|특이사항|호기 정보/.test(label)).map(([index]) => clean(values.get(index))).filter(Boolean);
      const sheetName = xmlAttribute(sheet.attrs, 'name');
      output.push({
        importKey: `cmz-equipment:${sheetName}:${unitNo}`,
        sourceSheet: sheetName,
        unitNo,
        model,
        serial: serial.serial,
        sourceSerial: serial.sourceSerial,
        customer: get(/고객사/),
        city: get(/현재 위치/),
        material: get(/재질/),
        customerEquipmentNo: get(/고객사.*장비.*번호|고객사 장비번호/),
        laserSensor: get(/Laser\s*Sensor/),
        lightController: get(/조명 컨트롤러/),
        manufacturedAt: manufactureColumn ? excelDate(values.get(manufactureColumn)) : '',
        shippedAt: shippedColumn ? excelDate(values.get(shippedColumn)) : '',
        note: notes.join(' · '),
      });
    }
  }
  if (!output.length) throw Error('제품명과 호기 정보가 있는 행을 찾지 못했습니다.');
  return output;
}
