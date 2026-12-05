import { describe, it, expect } from 'vitest';
import { renderMarkdown, renderJson } from '../src/core/sheet.js';
import { ConfigEntry } from '../src/core/schema.js';

const entry: ConfigEntry = {
  id: '.env::API_KEY', key: 'API_KEY', value: 'abc123', why: 'Auth for upstream API', owner: 'platform-team',
  links: [{ label: 'issue', url: 'https://example.com/1' }],
  source: { file: '.env', line: 3, type: 'env' }, status: 'ok',
  history: [{ value: 'old', recordedAt: '2026-01-01T00:00:00Z', reason: 'rotation' }],
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('sheet', () => {
  it('renders markdown with table and details', () => {
    const md = renderMarkdown([entry], { generatedAt: '2026-12-05T00:00:00Z' });
    expect(md).toContain('# ConfigWhy');
    expect(md).toContain('API_KEY');
    expect(md).toContain('platform-team');
    expect(md).toContain('Auth for upstream API');
    expect(md).toContain('[issue](https://example.com/1)');
    expect(md).toContain('.env:3');
  });
  it('renders JSON with summary', () => {
    const j = JSON.parse(renderJson([entry], { generatedAt: '2026-12-05T00:00:00Z' }));
    expect(j.summary.total).toBe(1);
    expect(j.summary.ok).toBe(1);
    expect(j.registry.entries[0].key).toBe('API_KEY');
  });
  it('filters entries', () => {
    const md = renderMarkdown([entry, { ...entry, id: 'x', key: 'OTHER', status: 'missing-why', why: null }], { filter: e => e.key === 'OTHER' });
    expect(md).toContain('OTHER');
    expect(md).not.toContain('API_KEY');
  });
});
