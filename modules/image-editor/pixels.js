/**
 * TIP · 이미지 편집 픽셀 보정 — v1.31.0
 *
 * 색감(밝기·대비·채도·색온도)과 블러를 `ctx.filter` 에 기대지 않고 ImageData 로 직접 계산한다.
 *   · iOS 사파리는 캔버스 `filter` 를 지원하지 않거나(구버전) 결과가 브라우저마다 달라
 *     흑백·채도를 0으로 내려도 사진이 그대로이던 문제가 있었다.
 *   · 여기서는 모든 픽셀을 같은 식으로 계산해 아이폰·안드로이드·데스크톱이 같은 결과를 낸다.
 *   · 채도 0(흑백)은 한 픽셀의 R·G·B 를 같은 휘도값으로 맞추므로 R=G=B 가 정확히 성립한다.
 *
 * 값이 0 인 것도 유효한 값이다(채도 0 = 흑백, 색온도 0 = 그대로). 예전 `Number(v) || 100`
 * 처럼 0 을 기본값으로 덮어쓰지 않도록 `num()` 이 빈 값만 기본값으로 바꾼다.
 */

/** 빈 값(null·undefined·'')만 기본값으로 바꾼다. 0 은 그대로 쓴다. */
export function num(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** 색감 값이 사실상 '원본'인지 — 계산을 건너뛸 수 있으면 true. */
export function isNeutral(color) {
  const c = color || {};
  return num(c.brightness, 100) === 100
    && num(c.contrast, 100) === 100
    && num(c.saturation, 100) === 100
    && num(c.temperature, 0) === 0;
}

/**
 * ImageData 를 제자리에서 보정한다.
 * 순서: 밝기 → 대비 → 색온도 → 채도. (채도를 마지막에 두어 흑백이 정확히 R=G=B 가 된다)
 */
export function applyColorData(data, color) {
  const brightness = Math.max(0, num(color && color.brightness, 100)) / 100;
  const contrast = Math.max(0, num(color && color.contrast, 100)) / 100;
  const saturation = Math.max(0, num(color && color.saturation, 100)) / 100;
  const temperature = Math.max(-40, Math.min(40, num(color && color.temperature, 0)));
  const plain = brightness === 1 && contrast === 1 && saturation === 1 && temperature === 0;
  if (plain) return false;

  const warm = temperature * 0.9;      // +면 붉게, -면 푸르게
  const shift = 128;
  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] === 0) continue;   // 투명한 곳(회전 여백)은 건드리지 않는다
    let r = data[index] * brightness;
    let g = data[index + 1] * brightness;
    let b = data[index + 2] * brightness;

    if (contrast !== 1) {
      r = (r - shift) * contrast + shift;
      g = (g - shift) * contrast + shift;
      b = (b - shift) * contrast + shift;
    }

    if (temperature !== 0) {
      r += warm;
      g += warm * 0.25;
      b -= warm * 0.75;
    }

    if (saturation !== 1) {
      // 휘도(Rec.709) 한 값을 세 채널에 함께 쓴다 — 채도 0 이면 R=G=B.
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = luma + (r - luma) * saturation;
      g = luma + (g - luma) * saturation;
      b = luma + (b - luma) * saturation;
    }

    data[index] = r;
    data[index + 1] = g;
    data[index + 2] = b;
  }
  return true;
}

/** 캔버스 전체에 색감 보정을 건다. 바뀐 것이 없으면 false. */
export function applyColor(context, width, height, color) {
  if (!width || !height || isNeutral(color)) return false;
  const image = context.getImageData(0, 0, width, height);
  const changed = applyColorData(image.data, color);
  if (changed) context.putImageData(image, 0, 0);
  return changed;
}

/**
 * 한 사각형 안을 상자 블러로 뭉갠다 — iOS 에서 `ctx.filter = 'blur()'` 가 먹지 않아도 같게 보이게.
 * 두 번(가로·세로) 훑어 대각선 얼룩을 줄인다. 반지름은 픽셀.
 */
export function blurRegion(context, area, radius) {
  const x = Math.max(0, Math.floor(area.x));
  const y = Math.max(0, Math.floor(area.y));
  const w = Math.min(context.canvas.width - x, Math.ceil(area.w));
  const h = Math.min(context.canvas.height - y, Math.ceil(area.h));
  const r = Math.max(1, Math.round(radius));
  if (w < 3 || h < 3) return;
  const image = context.getImageData(x, y, w, h);
  const src = new Uint8ClampedArray(image.data);
  const out = image.data;
  const rows = new Uint8ClampedArray(src.length);

  // 가로
  for (let row = 0; row < h; row += 1) {
    for (let col = 0; col < w; col += 1) {
      let r0 = 0; let g0 = 0; let b0 = 0; let a0 = 0; let count = 0;
      const from = Math.max(0, col - r);
      const to = Math.min(w - 1, col + r);
      for (let k = from; k <= to; k += 1) {
        const i = (row * w + k) * 4;
        r0 += src[i]; g0 += src[i + 1]; b0 += src[i + 2]; a0 += src[i + 3];
        count += 1;
      }
      const o = (row * w + col) * 4;
      rows[o] = r0 / count;
      rows[o + 1] = g0 / count;
      rows[o + 2] = b0 / count;
      rows[o + 3] = a0 / count;
    }
  }
  // 세로
  for (let row = 0; row < h; row += 1) {
    for (let col = 0; col < w; col += 1) {
      let r0 = 0; let g0 = 0; let b0 = 0; let a0 = 0; let count = 0;
      const from = Math.max(0, row - r);
      const to = Math.min(h - 1, row + r);
      for (let k = from; k <= to; k += 1) {
        const i = (k * w + col) * 4;
        r0 += rows[i]; g0 += rows[i + 1]; b0 += rows[i + 2]; a0 += rows[i + 3];
        count += 1;
      }
      const o = (row * w + col) * 4;
      out[o] = r0 / count;
      out[o + 1] = g0 / count;
      out[o + 2] = b0 / count;
      out[o + 3] = a0 / count;
    }
  }
  context.putImageData(image, x, y);
}
