import type { ModuleId, Role } from './models';

/** Employees see their own work; managers and admins see every module. */
const ALLOWED: Record<Role, ModuleId[]> = {
  employee: ['personal-execution'],
  manager: ['personal-execution', 'daily-contribution', 'deadline-impact', 'project-drift'],
  admin: ['personal-execution', 'daily-contribution', 'deadline-impact', 'project-drift'],
};

export function isRole(value: unknown): value is Role {
  return value === 'employee' || value === 'manager' || value === 'admin';
}

export function canAccess(role: Role, module: ModuleId): boolean {
  return ALLOWED[role].includes(module);
}

export function visibleModules(role: Role): ModuleId[] {
  return [...ALLOWED[role]];
}

/** Only admins may change roles. */
export function canAssignRoles(role: Role): boolean {
  return role === 'admin';
}
