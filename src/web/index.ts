export const WEB_VERSION = '0.1.0';

export function createWebApp() {
  return { version: WEB_VERSION, name: 'configwhy-web' };
}

export { createWebServer, startWebServer } from './server.js';
export type { WebServerOptions } from './server.js';
