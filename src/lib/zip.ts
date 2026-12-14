// A minimal .zip writer (stored, not compressed) for the notes export
// (S16). Markdown is small, so compression isn't worth a dependency.

let crcTable: Uint32Array | null = null;

/** CRC-32 (IEEE), as zip uses it. */
export function crc32(bytes: Uint8Array): number {
    if (crcTable === null) {
        crcTable = new Uint32Array(256);
        for (let n = 0; n < 256; n += 1) {
            let c = n;
            for (let k = 0; k < 8; k += 1) {
                c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            }
            crcTable[n] = c >>> 0;
        }
    }
    let crc = 0xffffffff;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { time: number; day: number } {
    return {
        time:
            (date.getHours() << 11) |
            (date.getMinutes() << 5) |
            (date.getSeconds() >> 1),
        day:
            ((Math.max(date.getFullYear(), 1980) - 1980) << 9) |
            ((date.getMonth() + 1) << 5) |
            date.getDate(),
    };
}

/**
 * The files, with UTF-8 names and text, as the bytes of a .zip. Throws past
 * the plain zip limits (65,535 files or 4 GiB), which an export of notes
 * doesn't reach; Zip64 isn't written.
 */
export function zipFiles(
    files: readonly { path: string; content: string }[],
    date = new Date(),
): Uint8Array<ArrayBuffer> {
    const encoder = new TextEncoder();
    const { time, day } = dosDateTime(date);
    const locals: Uint8Array[] = [];
    const centrals: Uint8Array[] = [];
    if (files.length > 0xffff) throw new RangeError("Too many files for a zip");
    let offset = 0;
    for (const file of files) {
        const name = encoder.encode(file.path);
        const data = encoder.encode(file.content);
        const crc = crc32(data);
        // Shared by the local header (from offset 4) and the central one
        // (from offset 6): version, flags (UTF-8 names), method (stored),
        // time, date, CRC, sizes, name length.
        const common = (view: DataView, at: number) => {
            view.setUint16(at, 20, true);
            view.setUint16(at + 2, 0x0800, true);
            view.setUint16(at + 4, 0, true);
            view.setUint16(at + 6, time, true);
            view.setUint16(at + 8, day, true);
            view.setUint32(at + 10, crc, true);
            view.setUint32(at + 14, data.length, true);
            view.setUint32(at + 18, data.length, true);
            view.setUint16(at + 22, name.length, true);
        };
        const local = new Uint8Array(30 + name.length + data.length);
        const lv = new DataView(local.buffer);
        lv.setUint32(0, 0x04034b50, true);
        common(lv, 4);
        local.set(name, 30);
        local.set(data, 30 + name.length);
        locals.push(local);

        const central = new Uint8Array(46 + name.length);
        const cv = new DataView(central.buffer);
        cv.setUint32(0, 0x02014b50, true);
        // Made on Unix (3), as macOS unzip reads only Unix-made names as
        // UTF-8; a regular file readable by everyone (0644).
        cv.setUint16(4, 0x0314, true);
        common(cv, 6);
        cv.setUint32(38, (0o100644 << 16) >>> 0, true);
        cv.setUint32(42, offset, true);
        central.set(name, 46);
        centrals.push(central);
        offset += local.length;
    }
    const centralSize = centrals.reduce((sum, c) => sum + c.length, 0);
    if (offset + centralSize > 0xffffffff) {
        throw new RangeError("Too large for a zip");
    }
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    const out = new Uint8Array(offset + centralSize + end.length);
    let at = 0;
    for (const part of [...locals, ...centrals, end]) {
        out.set(part, at);
        at += part.length;
    }
    return out;
}
