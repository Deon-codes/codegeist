// Member 1's pure rules are plain JavaScript. They are used as they are, so the Forge app and the local server cannot disagree.
declare module '*/personal-execution/project-state.js' {
  export const APP_SITE: string;
  export const projectOf: (state: any, projectId: string) => any;
  export const todayOf: (state: any) => string;
  export const carryStatus: (state: any, before: any[], actor: any, now: string) => any;
  export const guardIncoming: (state: any, incoming: any[], identity: any) => any[];
  export const recordProgress: (state: any, actor: any, input: any, now: string) => any;
  export const createTask: (state: any, project: any, actor: any, input: any, now: string) => any;
  export const changeTask: (state: any, project: any, actor: any, taskId: string, input: any, now: string) => any;
  export const decideChange: (state: any, project: any, actor: any, changeId: string, decision: string, note: string, now: string) => any;
  export const cleanDate: (value: unknown, label?: string) => string;
  export const cleanPriority: (value: unknown) => string | null;
  export const leadView: (state: any, projectId: string) => any;
  export const driftView: (state: any, projectId: string) => any;
}
