// Pure helpers for the Expo push API (no Deno/Node APIs, so unit-tested in node).
export interface Notif { id: string; user_id: string; title: string; body: string; data: Record<string, unknown> }
export interface Msg { to: string; title: string; body: string; data: Record<string, unknown>; sound: 'default'; channelId: 'default'; priority: 'high' }

/** One message per (notification, device). Tokens are grouped by user. */
export function buildMessages(notifs: Notif[], tokensByUser: Record<string, string[]>): Msg[] {
  const out: Msg[] = [];
  for (const n of notifs) {
    for (const to of new Set(tokensByUser[n.user_id] ?? [])) {
      out.push({ to, title: n.title, body: n.body, data: n.data ?? {}, sound: 'default', channelId: 'default', priority: 'high' });
    }
  }
  return out;
}

export const chunk = <T,>(a: T[], size = 100): T[][] => {
  const r: T[][] = [];
  for (let i = 0; i < a.length; i += size) r.push(a.slice(i, i + size));
  return r;
};

/** Expo returns one ticket per message, in order. Tokens Expo says are dead should be deleted. */
export function deadTokens(msgs: Msg[], tickets: any[]): string[] {
  const dead = new Set<string>();
  tickets.forEach((t, i) => {
    if (t?.status === 'error' && t?.details?.error === 'DeviceNotRegistered' && msgs[i]) dead.add(msgs[i].to);
  });
  return [...dead];
}

/** Notifications with no registered device are fine (the user simply has pushes off). */
export const failedCount = (tickets: any[]) => tickets.filter((t) => t?.status === 'error' && t?.details?.error !== 'DeviceNotRegistered').length;
