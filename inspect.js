// Decodes a CS2 inspect link into def index, paint index, float and seed.
// Works with the newer links that carry the item data as hex
// (masked or unmasked CEconItemPreviewDataBlock). Older S...A...D... links
// only point at an item, so they can't be read without Valve's servers.
(function () {
  function hexToBytes(hex) {
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }

  function readVarint(buf, pos) {
    let value = 0, mult = 1, b;
    do {
      if (pos >= buf.length) throw new Error("truncated");
      b = buf[pos++];
      value += (b & 0x7f) * mult;
      mult *= 128;
    } while (b & 0x80);
    return [value, pos];
  }

  function uintToFloat(u) {
    const dv = new DataView(new ArrayBuffer(4));
    dv.setUint32(0, u >>> 0);
    return dv.getFloat32(0);
  }

  function parseBlock(buf) {
    const item = {};
    let pos = 0;
    while (pos < buf.length) {
      let key;
      [key, pos] = readVarint(buf, pos);
      const field = Math.floor(key / 8), wire = key % 8;
      if (wire === 0) {
        let v;
        [v, pos] = readVarint(buf, pos);
        if (field === 3) item.defindex = v;
        else if (field === 4) item.paintindex = v;
        else if (field === 5) item.rarity = v;
        else if (field === 6) item.quality = v;
        else if (field === 7) item.paintwear = uintToFloat(v);
        else if (field === 8) item.paintseed = v;
        else if (field === 9) item.killeaterscoretype = v;
        else if (field === 10) item.killeatervalue = v;
      } else if (wire === 2) {
        let len;
        [len, pos] = readVarint(buf, pos);
        if (field === 11) item.customname = new TextDecoder().decode(buf.subarray(pos, pos + len));
        else if (field === 12) item.stickers = (item.stickers || 0) + 1;
        pos += len;
      } else if (wire === 1) pos += 8;
      else if (wire === 5) pos += 4;
      else throw new Error("bad wire type");
    }
    return item;
  }

  function decodeInspect(text) {
    const t = String(text || "").trim();
    if (!t) return { error: "empty" };
    const hexes = (t.replace(/%20/gi, " ").match(/[0-9A-Fa-f]{24,}/g) || []).filter(h => h.length % 2 === 0 && /[A-Fa-f]/.test(h));
    if (!hexes.length) {
      if (/[SM]\d+A\d+D\d+/.test(t)) return { error: "old" };
      return { error: "notfound" };
    }
    let bytes = hexToBytes(hexes.sort((a, b) => b.length - a.length)[0]);
    if (bytes.length < 6) return { error: "notfound" };
    const key = bytes[0];
    if (key !== 0) bytes = bytes.map(b => b ^ key);
    if (bytes[0] !== 0) return { error: "notfound" };
    try {
      const item = parseBlock(bytes.subarray(1, bytes.length - 4));
      if (item.defindex == null || item.paintindex == null) return { error: "notfound" };
      return item;
    } catch (e) {
      return { error: "notfound" };
    }
  }

  globalThis.decodeInspect = decodeInspect;
})();
