import { describe, it, expect } from 'vitest';
import { createCore } from '../src/core/index.js';
import { createWebApp } from '../src/web/index.js';

describe('scaffold', () => {
  it('core loads', () => {
    expect(createCore().version).toBe('0.1.0');
  });
  it('web loads', () => {
    expect(createWebApp().name).toBe('configwhy-web');
  });
});
