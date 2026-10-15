import { Role, UserRole } from '../types';

export const formatRoleName = (roleName: string): string => {
  return roleName.replace(/_/g, ' ');
};

export const normalizeRoleName = (roleName: string): string => {
  return roleName.toLowerCase().replace(/\s+/g, '_');
};

export const findRoleIdByName = (
  roles: Role[],
  roleName: string
): number | undefined => {
  const normalized = normalizeRoleName(roleName);
  return roles.find((r) => normalizeRoleName(r.name) === normalized)?.id;
};

export const mapUserRolesToRoleIds = (
  userRoles: UserRole[],
  roles: Role[]
): number[] => {
  return userRoles
    .map((roleName) => findRoleIdByName(roles, roleName))
    .filter((id): id is number => id !== undefined);
};

export const getRoleIdsFromUserRoles = (
  userRoles: string[],
  roles: Role[]
): number[] => {
  return userRoles
    .map((roleName) => {
      const role = roles.find(
        (r) => r.name.toLowerCase().replace(/\s+/g, '_') === roleName.toLowerCase()
      );
      return role?.id;
    })
    .filter((id): id is number => id !== undefined);
};

// The roles the Admin can give from the Roles screen, in the order and plain words they are shown in.
export const GRANTABLE_ROLES: { name: string; label: string }[] = [
  { name: 'admin', label: 'Admin' },
  { name: 'monitoring_evaluation', label: 'Monitoring and Evaluation (M&E)' },
  { name: 'finance', label: 'Finance (the Steward)' },
  { name: 'secretariat', label: 'Secretariat (the Secretary)' },
  { name: 'inventory', label: 'Inventory (the Guardian)' },
  { name: 'transport_lead', label: 'Transport lead' },
  { name: 'transport_dispatcher', label: 'Transport dispatcher' },
  { name: 'transport_coordinator', label: 'Transport coordinator' },
  { name: 'transport_conductor', label: 'Transport conductor' },
];

// Keeps only the grantable roles, in the shown order.
export const sortGrantableRoles = <T extends { name: string }>(roles: T[]): T[] =>
  GRANTABLE_ROLES.map((g) => roles.find((r) => r.name === g.name)).filter((r): r is T => r !== undefined);

export const grantableRoleLabel = (name: string): string =>
  GRANTABLE_ROLES.find((g) => g.name === name)?.label ?? formatRoleName(name);
