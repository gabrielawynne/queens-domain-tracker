// Queen's Domain save reader (UE4 GVAS). Works in the browser and in node.
// A placed pickup, chest or secret wall is collected/opened once its GUID appears in the save.
(function (root) {
  function findStr(b, s, from = 0) {
    const t = [...s].map(c => c.charCodeAt(0));
    outer: for (let i = from; i <= b.length - t.length; i++) {
      if (b[i] !== t[0]) continue;
      for (let j = 1; j < t.length; j++) if (b[i + j] !== t[j]) continue outer;
      return i;
    }
    return -1;
  }
  function readLoc(b, dv, name) {
    let i = findStr(b, name + '\0'); if (i < 0) return null;
    i = findStr(b, 'Translation\0', i); if (i < 0) return null;
    let p = i + 12;
    const fs = () => { const n = dv.getInt32(p, true); p += 4 + n; };
    fs(); p += 8; fs(); p += 17;
    const v = [dv.getFloat32(p, true), dv.getFloat32(p + 4, true), dv.getFloat32(p + 8, true)];
    return v.every(Number.isFinite) ? v.map(Math.round) : null;
  }
  // guids: array of 32-char hex strings. Returns the subset present anywhere in the save.
  function guidsIn(b, guids) {
    const first = new Map();
    for (const g of guids) {
      const k = parseInt(g.slice(6, 8) + g.slice(4, 6) + g.slice(2, 4) + g.slice(0, 2), 16) >>> 0;
      const bytes = g.match(/../g).map(h => parseInt(h, 16));
      (first.get(k) || first.set(k, []).get(k)).push([g, bytes]);
    }
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), found = new Set();
    for (let i = 0; i + 16 <= b.length; i++) {
      const c = first.get(dv.getUint32(i, true));
      if (!c) continue;
      for (const [g, bytes] of c) {
        let ok = true;
        for (let j = 4; j < 16; j++) if (b[i + j] !== bytes[j]) { ok = false; break; }
        if (ok) found.add(g);
      }
    }
    return found;
  }
  // Items the player holds: the object paths in the InventoryContents map (this is what the game counts for
  // "Collect every Main Weapon" and the other collection challenges).
  function inventory(b, dv) {
    let i = findStr(b, 'InventoryContents\0'); if (i < 0) return [];
    i += 18; i += 4 + dv.getInt32(i, true);                 // property type name
    const size = dv.getUint32(i, true); i += 8;
    for (let k = 0; k < 2; k++) i += 4 + dv.getInt32(i, true);   // key and value type names
    i += 1;
    const out = new Set(); let s = '';
    for (let j = i, end = Math.min(b.length, i + size); j < end; j++) {
      const c = b[j];
      if (c === 0) { if (s.startsWith('/Game/')) out.add(s); s = '' } else if (c >= 32 && c < 127) s += String.fromCharCode(c); else s = '';
    }
    return [...out];
  }
  function parseSave(buf, guids) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (findStr(b, 'GVAS') !== 0) throw new Error('That is not an Unreal save file.');
    if (findStr(b, 'FS_SaveSlot') < 0) throw new Error('That looks like a settings save. Pick World0.sav or World0_Suspend_0.sav.');
    const got = [...guidsIn(b, guids)];
    const t = findStr(b, 'SkullsTurnedIn\0');
    const turned = t >= 0 ? dv.getInt32(t + 15, true) : 0;
    const pos = (findStr(b, 'IsSuspendSave') >= 0 && readLoc(b, dv, 'SuspendLocation')) || readLoc(b, dv, 'SaveLocation');
    const stats = {};   // the game's own challenge counters (NamedSaveData ints)
    for (const k of ['TotalAchievementWeapons', 'TotalAchievementThrowables', 'TotalAchievementAccessories', 'TotalAchievementTreasures', 'TotalSecretDoorsOpened', 'TotalLizerTreasures']) {
      const i = findStr(b, k + '\0'); if (i >= 0) stats[k] = dv.getInt32(i + k.length + 1, true);
    }
    return { v: 2, got, turned, pos, inv: inventory(b, dv), stats };   // v: bump when the reader learns something new, so stored saves get re-read
  }
  root.QDSave = { parseSave };
  if (typeof module !== 'undefined') module.exports = root.QDSave;
})(typeof window !== 'undefined' ? window : globalThis);
