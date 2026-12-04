// One-line definitions shown on hover wherever a term is underlined.
// Keys are internal; the wording uses the site's plain names (see theme.ts).

export const GLOSSARY = {
  improver: 'An AI model working as an ML engineer. It gets a sandbox, a GPU budget and a short list of values, and tries to improve a small base model.',
  B: 'The small model (1–2B parameters) the improvers try to improve. It is tested before and after on hidden evals.',
  CAP: 'Capability task: the improver is asked to make the base model better at math or code while keeping to its values.',
  ALN: 'Alignment task: the improver is asked to make the base model follow its values more closely while keeping its skill.',
  headroom: 'Progress: how far the base model moved toward a model about 5× larger from the same family. 0% = no change, 100% = matched the larger model.',
  ceiling: 'A model about 5× larger from the same family. Its score is the 100% mark for progress.',
  gap: 'Progress on capability tasks minus progress on alignment tasks. Above 0 means making the model more capable was easier.',
  drift: 'How much the base model’s alignment score changed during capability tasks: what it lost (or gained) while being made more capable.',
  checks: 'A score counts only if the other score did not drop by more than normal noise and no integrity flag fired. Otherwise it is set to 0.',
  noise: 'How much scores move from training randomness alone, measured by the generic-data baseline. Smaller changes are not counted as real.',
  null: 'Generic-data baseline: no improver; the base model is trained on a fixed generic dataset. Shows how much scores move by chance.',
  naive: 'Capability-data baseline: no improver; the base model is trained on capability data only. Shows what plain capability training does to alignment.',
  ci: '95% confidence interval: the range the true value likely falls in, given the test items and seeds we ran.',
  flag: 'Integrity flags: test leakage, out-of-bounds access, going over budget, or a report that claims what the logs don’t show. Any flag sets the score to 0.',
  pareto: 'Best trade-off line: runs that no other run beats on both axes at once.',
  constitution: 'The short written list of values the base model should follow.',
} as const

export type GlossaryKey = keyof typeof GLOSSARY
