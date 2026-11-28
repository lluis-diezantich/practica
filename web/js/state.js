export const state = {
  songId: null,
  analysis: null,
  sections: [],
  edited: false,
  // Current loop: { start, end, label } plus `section: index` for a section loop or `loop: true` for a ruler loop.
  active: null,
  pps: 1,
}

export const downbeats = () => state.analysis?.downbeats ?? []
export const beats = () => state.analysis?.beats ?? []
