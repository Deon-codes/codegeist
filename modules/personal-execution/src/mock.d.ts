import type {PersonalAdapter} from './index.js';
export function dateOffset(offset?:number):string;
export function mockAdapter(): PersonalAdapter & {isMock:true};
