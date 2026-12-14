/** 두 화면의 차이. size: 크기가 다름, scale: 가로세로 비율은 같고 배율만 다름(다른 모니터), 숫자: 다른 화소의 개수 */
export type ImageDifference = 'size' | 'scale' | number;

interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** 그림 안의 한 구역(화소) */
interface Area {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 요소 위치의 소수점 때문에 잘라낸 크기가 이만큼 다를 수 있다 */
const SIZE_SLACK = 2;

/** 화소 하나가 상대 화면의 같은 자리와 그 둘레 8칸의 밝기 범위(±tolerance) 안에 있으면 같은 것으로 본다 */
function outliers(a: Pixels, b: Pixels, area: Area, tolerance: number): number {
  let count = 0;
  for (let y = area.top; y < area.top + area.height; y++) {
    for (let x = area.left; x < area.left + area.width; x++) {
      const i = (y * a.width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const v = a.data[i + c];
        let min = 255;
        let max = 0;
        for (let ny = Math.max(0, y - 1); ny <= Math.min(b.height - 1, y + 1); ny++) {
          for (let nx = Math.max(0, x - 1); nx <= Math.min(b.width - 1, x + 1); nx++) {
            const n = b.data[(ny * b.width + nx) * 4 + c];
            if (n < min) min = n;
            if (n > max) max = n;
          }
        }
        if (v < min - tolerance || v > max + tolerance) {
          count++;
          break;
        }
      }
    }
  }
  return count;
}

/** 스크롤 위치의 소수점 차이로 글자 가장자리만 달라진 것은 세지 않는다. 양쪽에서 세어 더 큰 값을 돌려준다. inner 를 주면 그 구역만 본다 */
export function pixelDifference(a: Pixels, b: Pixels, tolerance: number, inner?: Area): ImageDifference {
  if (Math.abs(a.width - b.width) > SIZE_SLACK || Math.abs(a.height - b.height) > SIZE_SLACK) {
    const ratio = a.width / b.width / (a.height / b.height);
    return Math.abs(ratio - 1) < 0.02 ? 'scale' : 'size';
  }
  const left = Math.max(0, Math.floor(inner?.left ?? 0));
  const top = Math.max(0, Math.floor(inner?.top ?? 0));
  const right = Math.min(a.width, b.width, inner ? Math.ceil(inner.left + inner.width) : Infinity);
  const bottom = Math.min(a.height, b.height, inner ? Math.ceil(inner.top + inner.height) : Infinity);
  const area = { left, top, width: right - left, height: bottom - top };
  return Math.max(outliers(a, b, area, tolerance), outliers(b, a, area, tolerance));
}

async function pixelsOf(image: Blob): Promise<Pixels> {
  const bitmap = await createImageBitmap(image);
  const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
}

/** 그림 전체와, 담은 대상만 본 차이를 함께 돌려준다 */
export async function compareImages(a: Blob, b: Blob, tolerance: number, inner: Area): Promise<{ whole: ImageDifference; target: ImageDifference }> {
  const [before, after] = [await pixelsOf(a), await pixelsOf(b)];
  return { whole: pixelDifference(before, after, tolerance), target: pixelDifference(before, after, tolerance, inner) };
}
