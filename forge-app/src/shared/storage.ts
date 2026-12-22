import { kvs } from '@forge/kvs';
import type { ModuleId, Role } from './models';

/**
 * Thin typed wrapper over Forge KVS so every module uses one key scheme:
 *   role:<accountId>            -> Role
 *   data:<module>:<projectKey>  -> module payload
 *   meta:lastSync               -> ISO timestamp
 * Free allowance: 0.1 GB reads/writes per month. Keep payloads small.
 */
export const keys = {
  role: (accountId: string) => `role:${accountId}`,
  data: (module: ModuleId, projectKey: string) => `data:${module}:${projectKey}`,
  lastSync: 'meta:lastSync',
};

export async function getRole(accountId: string): Promise<Role | undefined> {
  return kvs.get<Role>(keys.role(accountId));
}

export async function setRole(accountId: string, role: Role): Promise<void> {
  await kvs.set(keys.role(accountId), role);
}

export async function getModuleData<T>(module: ModuleId, projectKey: string): Promise<T | undefined> {
  return kvs.get<T>(keys.data(module, projectKey));
}

export async function putModuleData<T extends object>(module: ModuleId, projectKey: string, value: T): Promise<void> {
  await kvs.set(keys.data(module, projectKey), value);
}

export async function getLastSync(): Promise<string | undefined> {
  return kvs.get<string>(keys.lastSync);
}

export async function setLastSync(iso: string): Promise<void> {
  await kvs.set(keys.lastSync, iso);
}

import type { ProjectConfig } from './models';

export const projectConfigKey = (projectKey: string) => `config:${projectKey}`;

export async function getProjectConfig(projectKey: string): Promise<ProjectConfig | undefined> {
  return kvs.get<ProjectConfig>(projectConfigKey(projectKey));
}

export async function putProjectConfig(config: ProjectConfig): Promise<void> {
  await kvs.set(projectConfigKey(config.projectKey), config);
}
