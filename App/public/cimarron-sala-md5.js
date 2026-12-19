/* Autenticación compatible con Cimarrón, sin cargar su interfaz completa. */
  function md5(text) {
    var utf8 = unescape(encodeURIComponent(text)), bytes = new Uint8Array(utf8.length);
    for (var bi = 0; bi < utf8.length; bi++) bytes[bi] = utf8.charCodeAt(bi);
    var
      total = Math.ceil((bytes.length + 9) / 64) * 64,
      padded = new Uint8Array(total);
    padded.set(bytes);
    padded[bytes.length] = 128;
    var bits = bytes.length * 8;
    for (var li = 0; li < 8; li++) padded[total - 8 + li] = Math.floor(bits / Math.pow(256, li)) % 256;
    var shifts = [
        7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
        5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15,
        21, 6, 10, 15, 21, 6, 10, 15, 21,
      ],
      k = [];
    for (var z = 0; z < 64; z++) k[z] = Math.floor(Math.abs(Math.sin(z + 1)) * 4294967296) | 0;
    var a0 = 0x67452301 | 0,
      b0 = 0xefcdab89 | 0,
      c0 = 0x98badcfe | 0,
      d0 = 0x10325476 | 0;
    function rot(x, n) {
      return (x << n) | (x >>> (32 - n));
    }
    for (var off = 0; off < total; off += 64) {
      var m = new Int32Array(16);
      for (var w = 0; w < 16; w++) {
        var p = off + w * 4;
        m[w] = padded[p] | (padded[p + 1] << 8) | (padded[p + 2] << 16) | (padded[p + 3] << 24) | 0;
      }
      var a = a0,
        b = b0,
        c = c0,
        d = d0;
      for (var i = 0; i < 64; i++) {
        var f, g;
        if (i < 16) {
          f = (b & c) | (~b & d);
          g = i;
        } else if (i < 32) {
          f = (d & b) | (~d & c);
          g = (5 * i + 1) % 16;
        } else if (i < 48) {
          f = b ^ c ^ d;
          g = (3 * i + 5) % 16;
        } else {
          f = c ^ (b | ~d);
          g = (7 * i) % 16;
        }
        var od = d;
        d = c;
        c = b;
        b = (b + rot((a + f + k[i] + m[g]) | 0, shifts[i])) | 0;
        a = od;
      }
      a0 = (a0 + a) | 0;
      b0 = (b0 + b) | 0;
      c0 = (c0 + c) | 0;
      d0 = (d0 + d) | 0;
    }
    function hex(v) {
      var s = '';
      for (var i = 0; i < 4; i++) s += ((v >>> (i * 8)) & 255).toString(16).padStart(2, '0');
      return s;
    }
    return hex(a0) + hex(b0) + hex(c0) + hex(d0);
  }

window.cimarronSalaMd5 = md5;
