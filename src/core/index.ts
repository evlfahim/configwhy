export const CORE_VERSION = '0.1.0';

export interface ConfigWhyCore {
  version: string;
}

export function createCore(): ConfigWhyCore {
  return { version: CORE_VERSION };
}
