// Decides whether a host or IP is safe to fetch on a user's behalf. Pure functions, no platform APIs.
// Goal: a URL a user pastes must never make our server talk to localhost, our own network, or cloud metadata.

export function parseIPv4(s: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return null;
  const o = m.slice(1).map(Number);
  return o.every((n) => n >= 0 && n <= 255) ? o : null;
}

export function isPrivateIPv4(o: number[]): boolean {
  const [a, b, c] = o;
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||        // carrier-grade NAT
    (a === 169 && b === 254) ||                   // link-local, incl. cloud metadata 169.254.169.254
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0) ||          // IETF protocol assignments
    (a === 192 && b === 0 && c === 2) ||          // TEST-NET-1
    (a === 198 && (b === 18 || b === 19)) ||      // benchmarking
    (a === 198 && b === 51 && c === 100) ||       // TEST-NET-2
    (a === 203 && b === 0 && c === 113) ||        // TEST-NET-3
    a >= 224                                      // multicast, reserved, broadcast
  );
}

/** Eight 16-bit groups, or null. Handles "::" and an embedded IPv4 tail. */
export function parseIPv6(input: string): number[] | null {
  let s = input.toLowerCase().split('%')[0];
  if (!s.includes(':')) return null;
  const tail = /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(s);
  if (tail) {
    const v4 = parseIPv4(tail[1]);
    if (!v4) return null;
    s = s.slice(0, -tail[1].length) + ((v4[0] << 8) | v4[1]).toString(16) + ':' + ((v4[2] << 8) | v4[3]).toString(16);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const toGroups = (p: string) => (p === '' ? [] : p.split(':'));
  const head = toGroups(halves[0]);
  const rest = halves.length === 2 ? toGroups(halves[1]) : [];
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const all = [...head, ...Array(fill).fill('0'), ...rest];
  if (all.length !== 8) return null;
  const nums = all.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  return nums.some(Number.isNaN) ? null : nums;
}

export function isPrivateIPv6(g: number[]): boolean {
  const v4From = (hi: number, lo: number) => [hi >> 8, hi & 255, lo >> 8, lo & 255];
  if (g.every((x) => x === 0)) return true;                                    // ::
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true;          // ::1
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return isPrivateIPv4(v4From(g[6], g[7]));  // ::ffff:a.b.c.d
  if (g.slice(0, 6).every((x) => x === 0)) return isPrivateIPv4(v4From(g[6], g[7]));                       // ::a.b.c.d (deprecated)
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return isPrivateIPv4(v4From(g[6], g[7])); // NAT64
  if ((g[0] & 0xfe00) === 0xfc00) return true;                                  // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true;                                  // fe80::/10 link-local
  if ((g[0] & 0xff00) === 0xff00) return true;                                  // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true;                          // documentation
  if (g[0] === 0x2002) return true;                                             // 6to4: embeds arbitrary IPv4
  return false;
}

/** True if the string is an IP literal in a private/reserved range. Non-IPs return false. */
export function isPrivateIp(ip: string): boolean {
  const bare = ip.replace(/^\[|\]$/g, '');
  const v4 = parseIPv4(bare);
  if (v4) return isPrivateIPv4(v4);
  const v6 = parseIPv6(bare);
  return v6 ? isPrivateIPv6(v6) : false;
}

export const isIpLiteral = (h: string) => { const b = h.replace(/^\[|\]$/g, ''); return !!parseIPv4(b) || !!parseIPv6(b); };

/** Names that are internal by convention. Anything left still gets its DNS answers checked. */
export function isBlockedHostname(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (!h) return true;
  if (isIpLiteral(h)) return isPrivateIp(h);
  if (!h.includes('.')) return true;                                    // single-label: localhost, intranet names
  return /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|test|invalid|example)$/.test(h);
}
