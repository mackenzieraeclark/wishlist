import type { ExpoConfig, ConfigContext } from 'expo/config';

// app.json holds the static settings. This adds universal/app links when you have set where the web pages are hosted
// (EXPO_PUBLIC_WEB_URL), so https://<your-domain>/s/<token> and /u/<handle> open the app when it is installed.
export default ({ config }: ConfigContext): ExpoConfig => {
  const raw = process.env.EXPO_PUBLIC_WEB_URL?.trim();
  let host: string | null = null;
  try { host = raw ? new URL(raw).host : null; } catch { host = null; }
  if (!host) return config as ExpoConfig;
  return {
    ...config,
    ios: { ...config.ios, associatedDomains: [`applinks:${host}`] },
    android: {
      ...config.android,
      intentFilters: [{
        action: 'VIEW',
        autoVerify: true,
        data: [{ scheme: 'https', host, pathPrefix: '/s/' }, { scheme: 'https', host, pathPrefix: '/u/' }, { scheme: 'https', host, pathPrefix: '/g/' }],
        category: ['BROWSABLE', 'DEFAULT'],
      }],
    },
  } as ExpoConfig;
};
