export const c = {
  bg: '#FFFFFF',
  surface: '#F5F5F5',
  line: '#E4E4E4',
  muted: '#8A8A8A',
  sub: '#555555',
  text: '#0A0A0A',
  inverse: '#FFFFFF',
};
export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
export const radius = { sm: 8, md: 14, pill: 999 };
export const type = {
  title: { fontSize: 30, fontWeight: '700' as const, letterSpacing: -0.5, color: c.text },
  h2: { fontSize: 18, fontWeight: '600' as const, color: c.text },
  body: { fontSize: 15, color: c.text },
  small: { fontSize: 13, color: c.muted },
  label: { fontSize: 11, fontWeight: '600' as const, letterSpacing: 1, color: c.muted, textTransform: 'uppercase' as const },
};
