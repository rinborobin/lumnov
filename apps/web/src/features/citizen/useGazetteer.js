import { useCallback, useMemo, useRef } from 'react';
import { transfer } from '../../lib/transfer.js';

// Gazetteer lists for one application, cached by parent code so the address pickers and the
// review screen share them. Each list is read through CamDX under the application's consent.
export function useGazetteer(applicationId) {
  const cache = useRef(new Map());

  const list = useCallback(
    (parent = '') => {
      const key = `${applicationId}:${parent}`;
      if (!cache.current.has(key)) {
        const pending = transfer.gazetteer(applicationId, parent).catch((err) => {
          cache.current.delete(key); // let the next call try again
          throw err;
        });
        cache.current.set(key, pending);
      }
      return cache.current.get(key);
    },
    [applicationId],
  );

  // '12040102' → { province, district, commune, village }, each { code, nameEn, nameKh }.
  const addressOf = useCallback(
    async (villageCode) => {
      const parents = ['', villageCode.slice(0, 2), villageCode.slice(0, 4), villageCode.slice(0, 6)];
      const levels = await Promise.all(parents.map(list));
      const [province, district, commune, village] = levels.map((rows, i) =>
        rows.find((g) => g.code === villageCode.slice(0, (i + 1) * 2)),
      );
      return { province, district, commune, village };
    },
    [list],
  );

  // Stable identity: components list it in effect dependencies.
  return useMemo(() => ({ list, addressOf }), [list, addressOf]);
}
