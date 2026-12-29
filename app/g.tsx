import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert } from '../src/lib/alert';
import { Button, Empty, Screen, Small } from '../src/components/ui';
import { joinGroup, kindTitle, previewInvite, type InvitePreview } from '../src/api/social';
import { useSession } from '../src/api/session';
import { type } from '../src/theme';

// Opened from an invite link. Shows only the group name and who runs it until the person chooses to join.
export default function JoinGroup() {
  const { t } = useLocalSearchParams<{ t?: string }>();
  const session = useSession((x) => x.session);
  const [pv, setPv] = useState<InvitePreview | null | 'loading'>('loading');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (t) previewInvite(t).then(setPv).catch(() => setPv(null)); else setPv(null); }, [t]);
  if (pv === 'loading') return <Screen><Small>Loading…</Small></Screen>;
  if (!pv || !t) return <Screen><Empty title="This invite is not valid any more" body="Ask the person who runs the group for a new link." /></Screen>;
  const join = async () => {
    if (!session) { router.push('/sign-in'); return; }
    setBusy(true);
    try { const id = await joinGroup(t); router.replace(`/group/${id}`); } catch (e: any) { Alert.alert('Could not join', e.message); setBusy(false); }
  };
  return (
    <Screen>
      <Text style={type.title}>{pv.groupName}</Text>
      <Small style={{ marginTop: 4, marginBottom: 24 }}>{kindTitle(pv.kind)} · run by {pv.ownerName || 'someone'} · {pv.memberCount} {pv.memberCount === 1 ? 'person' : 'people'}</Small>
      <Small style={{ marginBottom: 16 }}>Joining lets the people in this group see your name and photo (if you have one) and the wishes you add to it. You can leave any time.</Small>
      <Button label={pv.full ? 'This group is full' : session ? 'Join group' : 'Sign in to join'} onPress={join} loading={busy} disabled={pv.full} />
    </Screen>
  );
}
