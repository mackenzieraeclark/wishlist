import React from 'react';
import { Alert as NativeAlert, AlertButton, Modal, Platform, Pressable, Text, View } from 'react-native';
import { create } from 'zustand';
import { c, radius, space, type } from '../theme';

// react-native's Alert is a no-op in the browser. On phones this delegates to it unchanged;
// on web it renders an in-page dialog (mounted once via <AlertHost/>), so menus and confirmations work in the preview.
interface Req { title: string; message?: string; buttons: AlertButton[] }
const useAlerts = create<{ queue: Req[]; push: (r: Req) => void; shift: () => void }>((set) => ({
  queue: [],
  push: (r) => set((s) => ({ queue: [...s.queue, r] })),
  shift: () => set((s) => ({ queue: s.queue.slice(1) })),
}));

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    if (Platform.OS !== 'web') return NativeAlert.alert(title, message, buttons);
    useAlerts.getState().push({ title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] });
  },
};

export function AlertHost() {
  const req = useAlerts((s) => s.queue[0]);
  const shift = useAlerts((s) => s.shift);
  if (!req) return null;
  const press = (b: AlertButton) => { shift(); b.onPress?.(); };
  const cancel = req.buttons.find((b) => b.style === 'cancel');
  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => press(cancel ?? req.buttons[req.buttons.length - 1])}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center', padding: space.lg }}>
        <View style={{ width: '100%', maxWidth: 380, backgroundColor: c.bg, borderRadius: radius.md, padding: space.md }}>
          <Text style={type.h2}>{req.title}</Text>
          {req.message ? <Text style={[type.small, { marginTop: 6, color: c.sub }]}>{req.message}</Text> : null}
          <View style={{ marginTop: space.md, gap: 4 }}>
            {req.buttons.map((b, i) => (
              <Pressable key={i} accessibilityRole="button" onPress={() => press(b)} style={{ paddingVertical: 12, borderTopWidth: 0.5, borderTopColor: c.line }}>
                <Text style={{ textAlign: 'center', fontSize: 16, fontWeight: b.style === 'cancel' ? '400' : '600', color: b.style === 'destructive' ? '#B00020' : c.text }}>{b.text}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}
