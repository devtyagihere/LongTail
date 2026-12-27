import { describe, expect, test } from 'vitest';
import { loadConfig } from '../src/config';

const production = {
  NODE_ENV: 'production',
  CLIENT_ORIGIN: 'https://web.example/',
  SESSION_SECRET: 'a-long-enough-test-secret',
  DATABASE_URL: 'postgres://db.example/longtail',
};

describe('production settings', () => {
  test('accepts a complete configuration', () => {
    const config = loadConfig(production);
    expect(config.clientOrigins).toEqual(['https://web.example']);
    expect(config.trustProxy).toBe(1);
  });

  test('refuses to start with something essential missing', () => {
    expect(() => loadConfig({ ...production, CLIENT_ORIGIN: '' })).toThrow(/CLIENT_ORIGIN/);
    expect(() => loadConfig({ ...production, SESSION_SECRET: '' })).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ ...production, SESSION_SECRET: 'short' })).toThrow(/16 characters/);
    expect(() => loadConfig({ ...production, DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
  });

  test('allows the embedded database only in a folder chosen on purpose', () => {
    expect(loadConfig({ ...production, DATABASE_URL: '', DATA_DIR: '/var/lib/longtail' }).databaseUrl).toBeNull();
  });
});
