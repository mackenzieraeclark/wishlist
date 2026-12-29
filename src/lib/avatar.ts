import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';

/** Pick a photo, crop it square, shrink it to 256px and return base64 JPEG (about 15-30 KB). null if cancelled. */
export async function pickAvatar(): Promise<string | null> {
  if (Platform.OS !== 'web') {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) throw new Error('Allow photo access in Settings to choose a picture.');
  }
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (r.canceled || !r.assets?.[0]) return null;
  const out = await ImageManipulator.manipulateAsync(r.assets[0].uri, [{ resize: { width: 256, height: 256 } }], { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true });
  if (!out.base64) throw new Error('Could not read that photo.');
  return out.base64;
}
