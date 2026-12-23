import React, { useCallback, useEffect, useState } from 'react';
import { Text, View, Pressable } from 'react-native';
import { Alert } from '../lib/alert';
import { router, useFocusEffect } from 'expo-router';
import { Button, Field, Label, Small } from './ui';
import { shareText } from '../lib/shareText';
import { useStore } from '../store';
import { cleanHandle, profileLink, validHandle } from '../api/links';
import { handleAvailable, myBlocks, unblockUser } from '../api/people';
import { type } from '../theme';

/** Profile-tab controls for the public side of an account. Only rendered when signed in to the cloud. */
export function HandleHint({ handle }: { handle: string }) {
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!handle) return setMsg('');
    if (!validHandle(handle)) return setMsg('3 to 30 letters, numbers, dots or underscores.');
    setMsg('');
    const t = setTimeout(() => { handleAvailable(handle).then((ok) => setMsg(ok ? '' : 'That handle is taken or not allowed.')).catch(() => {}); }, 500);
    return () => clearTimeout(t);
  }, [handle]);
  return msg ? <Small style={{ marginTop: -8, marginBottom: 12 }}>{msg}</Small> : null;
}

export function PeopleSection() {
  const { profile, updateProfile } = useStore();
  const [find, setFind] = useState('');
  const [blocked, setBlocked] = useState<{ handle: string; name: string }[]>([]);
  const refresh = useCallback(() => { myBlocks().then(setBlocked).catch(() => {}); }, []);
  useFocusEffect(refresh);

  const canShare = validHandle(profile.handle);
  return (
    <View>
      <Label>Your public profile</Label>
      <Small style={{ marginBottom: 12 }}>
        {profile.profilePublic ? 'People who know your handle or have your link can see the brands you like and your public lists. Nobody can browse or search for you.' : 'Hidden. Nobody can open your profile. Lists you send directly still work.'}
      </Small>
      <Button variant="outline" label={profile.profilePublic ? 'Profile is public. Tap to hide' : 'Profile is hidden. Tap to make public'} onPress={() => updateProfile({ profilePublic: !profile.profilePublic })} />
      {profile.profilePublic && (
        <View style={{ marginTop: 8, gap: 8 }}>
          <Button variant="ghost" label="Preview my profile" disabled={!canShare} onPress={() => router.push(`/u/${profile.handle}`)} />
          <Button variant="ghost" label="Share my profile" disabled={!canShare} onPress={() => shareText(`${profile.name || 'My'} wish list profile: ${profileLink(profile.handle)}`)} />
          {!canShare && <Small>Choose a handle above to share your profile.</Small>}
        </View>
      )}

      <Label>Find someone</Label>
      <Field placeholder="Their exact handle" value={find} onChangeText={setFind} autoCapitalize="none" autoCorrect={false} onSubmitEditing={() => validHandle(cleanHandle(find)) && router.push(`/u/${cleanHandle(find)}`)} />
      <Button variant="outline" label="Open profile" disabled={!validHandle(cleanHandle(find))} onPress={() => router.push(`/u/${cleanHandle(find)}`)} />

      {blocked.length > 0 && (
        <>
          <Label>Blocked</Label>
          {blocked.map((b) => (
            <View key={b.handle} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }}>
              <Text style={type.body}>@{b.handle}</Text>
              <Pressable onPress={() => unblockUser(b.handle).then(refresh, () => Alert.alert('Could not unblock'))}><Text style={{ fontWeight: '600' }}>Unblock</Text></Pressable>
            </View>
          ))}
        </>
      )}
    </View>
  );
}
