// Extra tutor targets and screens for the "office" lessons. Each area keeps its own file so lessons can be added
// without touching the shared lists. Targets: ids of elements wrapped in <TourTarget>. Candidates: logical screen key -> phone
// screen names (must already exist in canAccessScreen). PathKeys: phone screen name -> logical key.
export const EXTRA_TARGETS_OFFICE = [] as const
export const EXTRA_CANDIDATES_OFFICE: Record<string, string[]> = {}
export const EXTRA_PATHKEYS_OFFICE: Record<string, string> = {}
