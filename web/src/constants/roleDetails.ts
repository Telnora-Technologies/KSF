// Mirrors frontend/src/features/auth/roleDetails.ts - the real list of
// assignable roles a broadcast can target by role_name. Kept here since web
// has no equivalent shared constant yet.
export const roleDetails: Record<string, { title: string }> = {
  admin: { title: 'Admin Control' },
  gideon: { title: 'Gideon Commander' },
  monitoring_evaluation: { title: 'M & E' },
  inventory: { title: 'Inventory' },
  secretariat: { title: 'Secretariat' },
  finance: { title: 'Finance' },
  surveillance: { title: 'Surveillance' },
  traffic_unit: { title: 'Traffic Unit' },
  crowd_control: { title: 'Crowd Control' },
  access_control: { title: 'Access Control' },
  quick_response: { title: 'Quick Response Force' },
  transport_coordinator: { title: 'Transport Coordinator' },
  transport_dispatcher: { title: 'Transport Dispatcher' },
  transport_conductor: { title: 'Transport Conductor' },
  transport_lead: { title: 'Transport Lead' },
};
