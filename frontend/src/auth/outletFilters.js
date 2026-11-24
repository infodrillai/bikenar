import { createContext, useContext, useState } from 'react';

export const OutletScope = createContext(null);

export function useOutletFilter(locations, defaultLocation, {
  allLabel = 'All outlets', excludedId, scopeAll = true,
} = {}) {
  const outletIds = useContext(OutletScope);
  const [selected, setSelected] = useState(defaultLocation);
  const options = locations
    .filter(({ LocationID }) => String(LocationID) !== excludedId &&
      (outletIds === null || outletIds.includes(Number(LocationID))))
    .map(({ LocationID, LocationName }) => ({ value: String(LocationID), label: LocationName }));
  const eligible = options.length ? options.map(option => option.value) :
    outletIds?.map(String).filter(id => id !== excludedId) ?? [];
  const filtered = eligible.length ? selected.split(',').filter(id => eligible.includes(id)) : [];
  const value = selected === 'all' && allLabel ? 'all' :
    filtered.join(',') || (allLabel && defaultLocation === 'all' ? 'all' : eligible[0] ?? defaultLocation);

  if (allLabel) options.unshift({
    value: 'all', label: outletIds !== null && scopeAll ? 'All allowed outlets' : allLabel,
  });
  const queryValue = value === 'all' && outletIds !== null && scopeAll
    ? eligible.join(',') : value;
  return [queryValue, setSelected, options, value];
}
