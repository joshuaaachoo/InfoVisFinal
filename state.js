
const state = {
  selectedTeam: null,      // team name or null
  selectedChampion: null,  // champion name or null
  minGames: 5              // champions below this are faded, not hidden
};

const listeners = new Set();

export const getState = () => ({ ...state });

export function setState(patch) {
  let changed = false;
  for (const key of Object.keys(patch)) {
    if (state[key] !== patch[key]) { state[key] = patch[key]; changed = true; }
  }
  if (changed) listeners.forEach(fn => fn(getState()));
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Clicking the selected item again clears it.
export const toggleTeam = name =>
  setState({ selectedTeam: state.selectedTeam === name ? null : name });
export const toggleChampion = name =>
  setState({ selectedChampion: state.selectedChampion === name ? null : name });

// Reset clears both selections but keeps the minimum-games setting.
export const resetSelection = () =>
  setState({ selectedTeam: null, selectedChampion: null });