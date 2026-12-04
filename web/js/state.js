export const state = {
  songId: null,
  analysis: null,
  sections: [],
  edited: false,
  // The loop: { start, end, label } plus `section: index` for a section loop or `loop: true` for a ruler loop.
  // It stays until removed; `active` is the same loop while it's on, and null while it's off (or there's none).
  loop: null,
  active: null,
  pps: 1,
}

export const downbeats = () => state.analysis?.downbeats ?? []
export const beats = () => state.analysis?.beats ?? []
