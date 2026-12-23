import { Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Alert } from './alert';

/** Native share sheet on phones. In a browser: the Web Share API if present, otherwise copy to the clipboard. */
export async function shareText(message: string) {
  if (Platform.OS !== 'web') { await Share.share({ message }); return; }
  const nav: any = typeof navigator !== 'undefined' ? navigator : null;
  if (nav?.share) { try { await nav.share({ text: message }); return; } catch (e: any) { if (e?.name === 'AbortError') return; } }
  await Clipboard.setStringAsync(message);
  Alert.alert('Copied', 'The message and link were copied. Paste it into a text or email.');
}
