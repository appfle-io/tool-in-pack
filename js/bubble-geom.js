/* TIP · 물방울(오목 필렛) 도형 계산 — v1.41.0
 *
 * 엣지 독(A안)과 노치 물방울(B안)이 같은 규칙으로 '한 붓' SVG 패스를 만든다.
 * 두 도형 모두 두 개의 둥근 사각형(기둥 + 카드)을 **오목 필렛(concave fillet)** 으로 이어 붙인
 * 합집합의 바깥 테두리다. 필렛은 두 사각형이 만나는 모서리에 살을 더해, 경계가 뭉개지지 않고
 * 칼같이 매끈한 물방울처럼 보이게 한다.
 *
 *   기둥(strip)  화면 베젤에 붙는 세로 판. 바깥쪽(화면 끝)은 각지고, 안쪽 두 모서리만 둥글다.
 *   카드(bubble) 기둥 옆으로 뻗어 나오는 판. 기둥과 만나는 두 모서리가 필렛으로 바뀐다.
 *
 * 좌우 대칭은 '오른쪽 기준으로 한 번만 그리고, 왼쪽일 때 x 를 뒤집는' 방식으로 만든다.
 * 미러링은 좌표뿐 아니라 호의 진행 방향(sweep)도 뒤집어야 모양이 맞는다.
 *
 * 계산만 하는 파일이라 화면(DOM)을 모른다 — tools/v1410-e2e.mjs 가 이 함수들을 직접 검사한다.
 * 좌표 단위는 CSS px 이고, 도형은 창(또는 판)의 왼쪽 위가 (0, 0) 인 좌표계에 놓인다.
 */

/** 소수 둘째 자리까지 — 패스 문자열이 쓸데없이 길어지지 않게. */
const n = (value) => {
  const rounded = Math.round(Number(value) * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
};

/**
 * 패스 조각을 모으는 도우미.
 * `mirror` 가 true 면 x 를 width 기준으로 뒤집고 호의 sweep(시계 방향) 까지 뒤집는다.
 */
function tracer({ width, mirror }) {
  const parts = [];
  const x = (value) => (mirror ? width - value : value);
  const sweep = (value) => (mirror ? 1 - value : value);
  return {
    parts,
    move(px, py) {
      parts.push(`M ${n(x(px))} ${n(py)}`);
    },
    line(px, py) {
      parts.push(`L ${n(x(px))} ${n(py)}`);
    },
    /** 호 — 반지름 r, 끝점 (px, py), sweep 1=화면 기준 시계 방향. */
    arc(r, px, py, clockwise) {
      parts.push(`A ${n(r)} ${n(r)} 0 0 ${sweep(clockwise)} ${n(x(px))} ${n(py)}`);
    },
    close() {
      parts.push('Z');
    },
    d() {
      return parts.join(' ');
    },
  };
}

/** 값이 유한한 양수인지 — 잘못된 측정값(NaN·0·음수)으로 도형이 깨지지 않게 막는다. */
const positive = (value, fallback) => (Number.isFinite(value) && value > 0 ? value : fallback);
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

/**
 * 엣지 독 물방울 — 베젤에 붙은 세로 기둥(strip)과 그 옆으로 뻗는 카드(bubble)의 합집합 테두리.
 *
 * @param {object} spec
 * @param {number} spec.width      창 너비(px) — 기둥 오른쪽 끝이 곧 창 오른쪽 끝이다.
 * @param {number} spec.height     창 높이(px)
 * @param {number} spec.stripW     기둥 너비
 * @param {number} spec.stripH     기둥 높이 — 창 높이보다 작으면 세로 가운데에 놓인다.
 * @param {number} spec.bubbleW    카드 너비
 * @param {number} spec.bubbleH    카드 높이 — 창 높이보다 작으면 세로 가운데에 놓인다.
 * @param {number} [spec.fillet]   오목 필렛 반지름(기본 18)
 * @param {number} [spec.radius]   카드의 둥근 모서리 반지름(기본 18)
 * @param {number} [spec.stripRadius] 기둥 안쪽 모서리 반지름(기본 기둥 너비의 절반)
 * @param {'right'|'left'} [spec.side] 기둥이 화면 오른쪽이면 'right'(기본), 왼쪽이면 'left'
 * @returns {string} SVG path 의 d
 */
export function dockBubblePath(spec) {
  const width = positive(spec.width, 0);
  const height = positive(spec.height, 0);
  const stripW = positive(spec.stripW, 0);
  const stripH = Math.min(positive(spec.stripH, height), height);
  const bubbleW = positive(spec.bubbleW, 0);
  const bubbleH = Math.min(positive(spec.bubbleH, height), height);
  const side = spec.side === 'left' ? 'left' : 'right';
  const t = tracer({ width, mirror: side === 'left' });

  if (!width || !height || !stripW || !bubbleW || !bubbleH) return '';

  const sr = clamp(positive(spec.stripRadius, stripW / 2), 0, Math.min(stripW, stripH) / 2);
  const br = clamp(positive(spec.radius, 18), 0, Math.min(bubbleW, bubbleH) / 2);
  // 기둥은 화면 끝에 밀착한다 — 오른쪽 기준이므로 기둥 오른쪽 끝이 창 오른쪽 끝.
  const sx0 = width - stripW;
  const sx1 = width;
  const sy0 = (height - stripH) / 2;
  const sy1 = sy0 + stripH;
  const bx1 = sx0;
  const bx0 = sx0 - bubbleW;
  const by0 = (height - bubbleH) / 2;
  const by1 = by0 + bubbleH;

  // 필렛은 기둥의 둥근 모서리와 카드의 둥근 모서리 사이에 들어가야 한다.
  const room = Math.min(by0 - (sy0 + sr), sy1 - sr - by1, bubbleW - br, bubbleH / 2 - br);
  const fr = Math.max(0, Math.min(positive(spec.fillet, 18), room));

  t.move(sx0, sy0 + sr);
  t.arc(sr, sx0 + sr, sy0, 1);          // 기둥 안쪽 위 모서리
  t.line(sx1, sy0);                     // 위쪽 (화면 끝까지 — 각진 모서리)
  t.line(sx1, sy1);                     // 바깥쪽 세로 (화면 끝에 밀착)
  t.line(sx0 + sr, sy1);                // 아래쪽
  t.arc(sr, sx0, sy1 - sr, 1);          // 기둥 안쪽 아래 모서리
  if (fr > 0) {
    t.line(sx0, by1 + fr);              // 기둥 안쪽 세로를 따라 카드 아래 필렛까지
    t.arc(fr, sx0 - fr, by1, 0);        // 오목 필렛 (아래) — 모서리 쪽으로 볼록
    t.line(bx0 + br, by1);
    t.arc(br, bx0, by1 - br, 1);
    t.line(bx0, by0 + br);
    t.arc(br, bx0 + br, by0, 1);
    t.line(sx0 - fr, by0);
    t.arc(fr, sx0, by0 - fr, 0);        // 오목 필렛 (위)
  } else {
    t.line(sx0, by1);
    t.line(bx0 + br, by1);
    t.arc(br, bx0, by1 - br, 1);
    t.line(bx0, by0 + br);
    t.arc(br, bx0 + br, by0, 1);
    t.line(sx0, by0);
  }
  t.close();
  return t.d();
}

/**
 * 노치 물방울 — 위쪽 판(노치 판) 아래로 카드가 매달린 모양의 합집합 테두리.
 *
 * 판과 카드는 위아래로 붙어 있고, 카드의 위쪽 두 모서리가 오목 필렛으로 바뀐다.
 * 패스의 위쪽 변(y=0, 판의 아래 모서리)은 넓이가 0 인 선이라 그려도 보이지 않는다 —
 * 판 배경과 같은 색을 이어 붙이는 역할만 한다.
 *
 * @param {object} spec
 * @param {number} spec.width     판(창) 너비
 * @param {number} spec.bubbleX   카드 왼쪽 x
 * @param {number} spec.bubbleW   카드 너비
 * @param {number} spec.bubbleH   카드 높이(위쪽 y=0 부터)
 * @param {number} [spec.fillet]  오목 필렛 반지름(기본 18)
 * @param {number} [spec.radius]  카드 아래쪽 모서리 반지름(기본 18)
 * @returns {string} SVG path 의 d
 */
export function islandBubblePath(spec) {
  const width = positive(spec.width, 0);
  const bubbleW = positive(spec.bubbleW, 0);
  const bubbleH = positive(spec.bubbleH, 0);
  if (!width || !bubbleW || !bubbleH) return '';

  const bx0 = clamp(Number(spec.bubbleX) || 0, 0, Math.max(0, width - bubbleW));
  const bx1 = bx0 + bubbleW;
  const bh = bubbleH;
  const br = clamp(positive(spec.radius, 18), 0, Math.min(bubbleW, bh) / 2);
  const room = Math.min(bubbleW / 2 - br, bh - br);
  const fr = Math.max(0, Math.min(positive(spec.fillet, 18), room));

  const t = tracer({ width, mirror: false });
  if (fr > 0) {
    t.move(bx0 - fr, 0);
    t.arc(fr, bx0, fr, 1);              // 오목 필렛 (왼쪽) — 판 아래 모서리에서 카드로
    t.line(bx0, bh - br);
    t.arc(br, bx0 + br, bh, 1);
    t.line(bx1 - br, bh);
    t.arc(br, bx1, bh - br, 1);
    t.line(bx1, fr);
    t.arc(fr, bx1 + fr, 0, 1);          // 오목 필렛 (오른쪽)
  } else {
    t.move(bx0, 0);
    t.line(bx0, bh - br);
    t.arc(br, bx0 + br, bh, 1);
    t.line(bx1 - br, bh);
    t.arc(br, bx1, bh - br, 1);
    t.line(bx1, 0);
  }
  t.close();
  return t.d();
}
