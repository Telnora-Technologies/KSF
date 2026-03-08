import { Role } from '../api';
import { UserRole } from '../types';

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
