export const CORE_VERSION = '0.2.0';

export * from './schema.js';
export * from './store.js';
export * from './scanner.js';

export interface ConfigWhyCore {
  version: string;
}

export function createCore(): ConfigWhyCore {
  return { version: CORE_VERSION };
}
export * from './sheet.js';
export * from './sync.js';
