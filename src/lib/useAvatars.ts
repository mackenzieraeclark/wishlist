import { useEffect, useState } from 'react';
import { getAvatars } from '../api/social';

/** Photos for these people, as far as the viewer is allowed to see them. */
export function useAvatars(ids: string[]) {
  const [map, setMap] = useState<Record<string, string>>({});
  const key = ids.join(',');
  useEffect(() => { if (ids.length) getAvatars(ids).then(setMap); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return map;
}
