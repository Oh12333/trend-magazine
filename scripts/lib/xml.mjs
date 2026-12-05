/**
 * 아주 작은 XML 파서 (RSS 2.0 · Atom · RSS 1.0 정도만 다룹니다).
 *
 * 외부 패키지를 쓰지 않기 위해 직접 만들었고, 실제 피드에서 흔한
 * 실수(닫히지 않은 태그, 이스케이프 안 된 &, CDATA, DOCTYPE)를
 * 버리지 않고 관용적으로 읽습니다.
 */

export class XmlError extends Error {
  constructor(message) {
    super(message);
    this.name = 'XmlError';
  }
}

function localNameOf(name) {
  const i = name.indexOf(':');
  return (i >= 0 ? name.slice(i + 1) : name).toLowerCase();
}

const ATTR_PATTERN = /([\w:.\-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

function parseAttributes(text) {
  const attrs = {};
  ATTR_PATTERN.lastIndex = 0;
  let match;
  while ((match = ATTR_PATTERN.exec(text)) !== null) {
    const name = match[1];
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[name] = value;
    const local = localNameOf(name);
    if (!(local in attrs)) attrs[local] = value;
  }
  return attrs;
}

/**
 * 문서를 엘리먼트 트리로 읽습니다.
 * @returns {{type:'element', name:string, localName:string, attrs:object, children:Array}}
 */
export function parseXml(input) {
  const text = String(input ?? '').replace(/^\uFEFF/u, '');
  const root = { type: 'element', name: '#document', localName: '#document', attrs: {}, children: [] };
  const stack = [root];
  const length = text.length;
  let i = 0;

  const pushText = (value) => {
    if (!value) return;
    stack[stack.length - 1].children.push({ type: 'text', value });
  };

  while (i < length) {
    const lt = text.indexOf('<', i);
    if (lt < 0) {
      pushText(text.slice(i));
      break;
    }
    if (lt > i) pushText(text.slice(i, lt));

    if (text.startsWith('<!--', lt)) {
      const end = text.indexOf('-->', lt + 4);
      i = end < 0 ? length : end + 3;
      continue;
    }

    if (text.startsWith('<![CDATA[', lt)) {
      const end = text.indexOf(']]>', lt + 9);
      pushText(text.slice(lt + 9, end < 0 ? length : end));
      i = end < 0 ? length : end + 3;
      continue;
    }

    if (text.startsWith('<?', lt)) {
      const end = text.indexOf('?>', lt + 2);
      i = end < 0 ? length : end + 2;
      continue;
    }

    if (text.startsWith('<!', lt)) {
      // DOCTYPE (내부 서브셋 [ ... ] 포함)
      let depth = 0;
      let j = lt + 2;
      for (; j < length; j += 1) {
        const char = text[j];
        if (char === '[') depth += 1;
        else if (char === ']') depth -= 1;
        else if (char === '>' && depth <= 0) break;
      }
      i = j < length ? j + 1 : length;
      continue;
    }

    let j = lt + 1;
    let closing = false;
    if (text[j] === '/') {
      closing = true;
      j += 1;
    }
    let nameEnd = j;
    while (nameEnd < length && !/[\s/>]/.test(text[nameEnd])) nameEnd += 1;
    const rawName = text.slice(j, nameEnd);
    if (!rawName) {
      pushText('<');
      i = lt + 1;
      continue;
    }

    // 속성 구간: 따옴표 안의 '>' 는 태그 끝으로 보지 않습니다.
    let k = nameEnd;
    let quote = '';
    for (; k < length; k += 1) {
      const char = text[k];
      if (quote) {
        if (char === quote) quote = '';
        continue;
      }
      if (char === '"' || char === "'") {
        quote = char;
        continue;
      }
      if (char === '>') break;
    }
    const attrText = text.slice(nameEnd, k);
    const selfClosing = /\/\s*$/u.test(attrText);

    if (closing) {
      let matchIndex = -1;
      for (let s = stack.length - 1; s > 0; s -= 1) {
        if (stack[s].name === rawName) {
          matchIndex = s;
          break;
        }
      }
      if (matchIndex > 0) stack.length = matchIndex;
    } else {
      const node = {
        type: 'element',
        name: rawName,
        localName: localNameOf(rawName),
        attrs: parseAttributes(attrText),
        children: [],
      };
      stack[stack.length - 1].children.push(node);
      if (!selfClosing) stack.push(node);
    }

    i = k < length ? k + 1 : length;
  }

  return root;
}

/** 자식 엘리먼트 중 로컬 이름이 같은 것들 */
export function elementChildren(node, localName) {
  const target = localName.toLowerCase();
  return (node?.children || []).filter((child) => child.type === 'element' && child.localName === target);
}

/** 첫 번째 자식 엘리먼트 */
export function firstChild(node, localName) {
  const target = localName.toLowerCase();
  return (node?.children || []).find((child) => child.type === 'element' && child.localName === target) || null;
}

/** 엘리먼트 안의 모든 텍스트 (CDATA 포함, 태그 사이는 붙여서) */
export function nodeText(node) {
  if (!node) return '';
  if (node.type === 'text') return node.value;
  return (node.children || []).map((child) => nodeText(child)).join('');
}

/** 로컬 이름으로 자식 텍스트를 꺼냅니다. */
export function textOf(node, localName) {
  const child = firstChild(node, localName);
  return child ? nodeText(child) : '';
}
