import { MAX_LOGO_BYTES, MAX_LOGO_PIXELS, MAX_LOGO_SIDE } from "./logo-limits";

function dimensionsFit(width: number, height: number): boolean {
  return width > 0 && height > 0 && width <= MAX_LOGO_SIDE && height <= MAX_LOGO_SIDE
    && width * height <= MAX_LOGO_PIXELS;
}

const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});
const pngBitDepths: Record<number, readonly number[]> = {
  0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16],
};

function validPng(bytes: Uint8Array): boolean {
  if (!pngSignature.every((value, index) => bytes[index] === value)) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8, color = -1, depth = 0, palette = false;
  let sawData = false, dataEnded = false, dataBytes = 0;
  const zlibPrefix: number[] = [];

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const data = offset + 8, end = data + length;
    if (end + 4 > bytes.length) return false;
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    if (!/^[a-zA-Z]{2}[A-Z][a-zA-Z]$/.test(type)) return false;
    let crc = 0xffffffff;
    for (let position = offset + 4; position < end; position++) {
      crc = crcTable[(crc ^ bytes[position]) & 0xff] ^ (crc >>> 8);
    }
    if (((crc ^ 0xffffffff) >>> 0) !== view.getUint32(end)) return false;
    if (offset === 8 && type !== "IHDR") return false;

    if (type === "IHDR") {
      if (offset !== 8 || length !== 13 || !dimensionsFit(view.getUint32(data), view.getUint32(data + 4))) return false;
      depth = bytes[data + 8];
      color = bytes[data + 9];
      if (!pngBitDepths[color]?.includes(depth) || bytes[data + 10] !== 0 || bytes[data + 11] !== 0 || bytes[data + 12] > 1) return false;
    } else if (type === "PLTE") {
      if (palette || sawData || color === 0 || color === 4 || length === 0 || length > 768 || length % 3 !== 0) return false;
      if (color === 3 && length / 3 > 2 ** depth) return false;
      palette = true;
    } else if (type === "IDAT") {
      if (dataEnded || (color === 3 && !palette)) return false;
      sawData = true;
      dataBytes += length;
      for (let i = data; i < end && zlibPrefix.length < 2; i++) zlibPrefix.push(bytes[i]);
    } else if (type === "IEND") {
      if (length !== 0 || end + 4 !== bytes.length || dataBytes < 8) return false;
      const [cmf, flg] = zlibPrefix;
      return (cmf & 15) === 8 && (cmf >>> 4) <= 7 && (flg & 32) === 0 && ((cmf << 8) + flg) % 31 === 0;
    } else if (type === "acTL" || type === "fcTL" || type === "fdAT" || type[0] === type[0].toUpperCase()) {
      return false; // Animated PNG and unknown critical chunks are unsupported.
    }
    if (sawData && type !== "IDAT") dataEnded = true;
    offset = end + 4;
  }
  return false;
}

function validJpeg(bytes: Uint8Array): boolean {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const components = new Set<number>();
  let offset = 2, sawTable = false, sawHuffman = false, sawScan = false, progressive = false;
  while (offset < bytes.length) {
    if (bytes[offset++] !== 0xff) return false;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9) return sawScan && offset === bytes.length;
    if (offset + 2 > bytes.length) return false;
    const length = view.getUint16(offset), data = offset + 2, end = offset + length;
    if (length < 2 || end > bytes.length) return false;
    offset = end;

    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (components.size || length < 11 || !dimensionsFit(view.getUint16(data + 3), view.getUint16(data + 1))) return false;
      progressive = marker === 0xc2;
      const count = bytes[data + 5];
      if (count < 1 || count > 4 || length !== 8 + 3 * count) return false;
      if (bytes[data] !== 8 && !(marker !== 0xc0 && bytes[data] === 12)) return false;
      for (let i = data + 6; i < end; i += 3) {
        const horizontal = bytes[i + 1] >>> 4, vertical = bytes[i + 1] & 15;
        if (components.has(bytes[i]) || horizontal < 1 || horizontal > 4 || vertical < 1 || vertical > 4 || bytes[i + 2] > 3) return false;
        components.add(bytes[i]);
      }
    } else if (marker === 0xdb) {
      let pos = data;
      while (pos < end) {
        const table = bytes[pos++];
        if ((table & 15) > 3 || (table >>> 4) > 1) return false;
        pos += (table >>> 4) === 1 ? 128 : 64;
      }
      if (pos !== end || length === 2) return false;
      sawTable = true;
    } else if (marker === 0xda) {
      const count = bytes[data];
      if (!sawTable || !sawHuffman || count < 1 || count > components.size || length !== 6 + 2 * count) return false;
      const firstCoefficient = bytes[end - 3], lastCoefficient = bytes[end - 2], approximation = bytes[end - 1];
      if (progressive) {
        if (lastCoefficient > 63 || firstCoefficient > lastCoefficient || (firstCoefficient === 0 ? lastCoefficient !== 0 : count !== 1)) return false;
        const high = approximation >>> 4, low = approximation & 15;
        if (low > 13 || (high !== 0 && high !== low + 1)) return false;
      } else if (firstCoefficient !== 0 || lastCoefficient !== 63 || approximation !== 0) return false;
      const scanComponents = new Set<number>();
      for (let i = data + 1; i < data + 1 + count * 2; i += 2) {
        if (!components.has(bytes[i]) || scanComponents.has(bytes[i]) || (bytes[i + 1] >>> 4) > 3 || (bytes[i + 1] & 15) > 3) return false;
        scanComponents.add(bytes[i]);
      }
      // Scan bytes use FF00 for a literal FF, and may contain restart markers.
      let hasEntropy = false;
      while (offset < bytes.length) {
        if (bytes[offset] !== 0xff) { hasEntropy = true; offset++; continue; }
        const nextMarker = offset++;
        while (bytes[offset] === 0xff) offset++;
        const next = bytes[offset];
        if (next === 0x00) { hasEntropy = true; offset++; continue; }
        if (next >= 0xd0 && next <= 0xd7) { offset++; continue; }
        offset = nextMarker;
        break;
      }
      if (!hasEntropy) return false;
      sawScan = true;
    } else if (marker === 0xc4) {
      let pos = data;
      while (pos < end) {
        if (pos + 17 > end) return false;
        const table = bytes[pos++];
        if ((table >>> 4) > 1 || (table & 15) > 3) return false;
        let symbols = 0;
        for (let i = 0; i < 16; i++) symbols += bytes[pos++];
        if (symbols < 1 || symbols > 256) return false;
        pos += symbols;
      }
      if (pos !== end || length === 2) return false;
      sawHuffman = true;
    } else if (marker === 0xdd) {
      if (length !== 4) return false;
    } else if (marker !== 0xfe && !(marker >= 0xe0 && marker <= 0xef)) {
      return false;
    }
  }
  return false;
}

/** Checks bounded sizes, required segments and complete framing before storing an uploaded raster. */
export function isValidRaster(bytes: Uint8Array, mime: "image/png" | "image/jpeg", maxBytes: number): boolean {
  if (bytes.length < 16 || bytes.length > maxBytes) return false;
  if (mime === "image/png") return validPng(bytes);
  return mime === "image/jpeg" && validJpeg(bytes);
}

export function isValidLogo(bytes: Uint8Array, mime: "image/png" | "image/jpeg"): boolean {
  return isValidRaster(bytes, mime, MAX_LOGO_BYTES);
}
