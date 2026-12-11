import { describe, it, expect } from 'vitest';
import * as path from 'path';
import { readdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { ConfigError, formatResolvedConfig, getDefaultCalendarId, getDefaultTimeZone, getServiceAccountConfig, loadAppConfig } from '../../../config/AppConfig.js';

// Minimal env so tests don't depend on the developer's shell
const baseEnv = (overrides: Record<string, string> = {}): NodeJS.ProcessEnv => ({
  XDG_CONFIG_HOME: '/tmp/xdg',
  ...overrides
});

describe('loadAppConfig', () => {
  it('uses defaults when nothing is set', () => {
    const config = loadAppConfig([], baseEnv());

    expect(config.transport).toEqual({ type: 'stdio', port: 3000, host: '127.0.0.1' });
    expect(config.debug).toBe(false);
    expect(config.enabledTools).toBeUndefined();
    expect(config.credentialsPath).toBeUndefined();
    expect(config.tokenPath).toBe(path.join('/tmp/xdg', 'google-calendar-mcp', 'tokens.json'));
    expect(config.accountMode).toBe('normal');
    expect(config.apiBaseUrl).toBe('https://www.googleapis.com');
    expect(config.oauthRedirectBase).toBeUndefined();
    expect(config.isTest).toBe(false);
    expect(config.sources.transport).toBe('default');
    expect(config.sources.port).toBe('default');
    expect(config.sources.oauthRedirectBase).toBe('default');
  });

  it('normalizes GOOGLE_OAUTH_REDIRECT_BASE, keeping a path prefix and dropping a trailing slash', () => {
    expect(loadAppConfig([], baseEnv({ GOOGLE_OAUTH_REDIRECT_BASE: 'https://tunnel.example.com/' })).oauthRedirectBase)
      .toBe('https://tunnel.example.com');
    const config = loadAppConfig([], baseEnv({ GOOGLE_OAUTH_REDIRECT_BASE: ' https://proxy.example.com/gcal/ ' }));
    expect(config.oauthRedirectBase).toBe('https://proxy.example.com/gcal');
    expect(config.sources.oauthRedirectBase).toBe('env');
  });

  it('reads environment variables', () => {
    const config = loadAppConfig([], baseEnv({
      TRANSPORT: 'http',
      PORT: '4000',
      HOST: '0.0.0.0',
      DEBUG: 'true',
      ENABLED_TOOLS: 'list-events, get-event',
      GOOGLE_OAUTH_CREDENTIALS: 'creds.json',
      GOOGLE_CALENDAR_MCP_TOKEN_PATH: '/tmp/tokens.json',
      GOOGLE_ACCOUNT_MODE: 'work',
      NODE_ENV: 'test'
    }));

    expect(config.transport).toEqual({ type: 'http', port: 4000, host: '0.0.0.0' });
    expect(config.debug).toBe(true);
    expect(config.enabledTools).toEqual(['list-events', 'get-event']);
    expect(config.credentialsPath).toBe(path.resolve('creds.json'));
    expect(config.tokenPath).toBe('/tmp/tokens.json');
    expect(config.accountMode).toBe('work');
    expect(config.isTest).toBe(true);
    expect(config.sources.transport).toBe('env');
    expect(config.sources.accountMode).toBe('env');
  });

  it('lets CLI flags override environment variables', () => {
    const config = loadAppConfig(
      ['start', '--transport', 'stdio', '--port', '5000', '--host', 'localhost', '--debug', '--enable-tools', 'list-events'],
      baseEnv({ TRANSPORT: 'http', PORT: '4000', HOST: '0.0.0.0', ENABLED_TOOLS: 'get-event' })
    );

    expect(config.transport).toEqual({ type: 'stdio', port: 5000, host: 'localhost' });
    expect(config.debug).toBe(true);
    expect(config.enabledTools).toEqual(['list-events']);
    expect(config.sources.transport).toBe('cli');
    expect(config.sources.enabledTools).toBe('cli');
  });

  it('does not validate environment values that a CLI flag overrides', () => {
    const config = loadAppConfig(
      ['--transport', 'http', '--port', '3001', '--enable-tools', 'list-events'],
      baseEnv({ TRANSPORT: 'sse', PORT: 'abc', ENABLED_TOOLS: '' })
    );
    expect(config.transport.type).toBe('http');
    expect(config.transport.port).toBe(3001);
    expect(config.enabledTools).toEqual(['list-events']);
  });

  it('treats empty environment values as unset', () => {
    const config = loadAppConfig([], baseEnv({ TRANSPORT: '', PORT: '', HOST: '', GOOGLE_OAUTH_CREDENTIALS: '' }));
    expect(config.transport).toEqual({ type: 'stdio', port: 3000, host: '127.0.0.1' });
    expect(config.credentialsPath).toBeUndefined();
  });

  it('keeps DEBUG permissive because other tools share the variable', () => {
    expect(loadAppConfig([], baseEnv({ DEBUG: 'express:*' })).debug).toBe(false);
    expect(loadAppConfig([], baseEnv({ DEBUG: '1' })).debug).toBe(false);
  });

  it('returns a frozen config', () => {
    const config = loadAppConfig([], baseEnv());
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.transport)).toBe(true);
  });

  it('ignores PORT from the environment in stdio mode', () => {
    const config = loadAppConfig([], baseEnv({ PORT: 'abc' }));

    expect(config.transport.port).toBe(3000);
    expect(config.sources.port).toBe('default');
  });

  describe('fails loudly on malformed values', () => {
    it.each([
      [[], { TRANSPORT: 'http', PORT: 'abc' }, /PORT must be an integer/],
      [[], { TRANSPORT: 'http', PORT: '3000abc' }, /PORT must be an integer/],
      [[], { TRANSPORT: 'http', PORT: '70000' }, /PORT must be an integer/],
      [[], { TRANSPORT: 'http', PORT: '0' }, /PORT must be an integer/],
      [[], { TRANSPORT: 'htp' }, /TRANSPORT must be "stdio" or "http"/],
      [[], { ENABLED_TOOLS: '' }, /ENABLED_TOOLS requires at least one tool name/],
      [[], { ENABLED_TOOLS: ' , ,' }, /ENABLED_TOOLS requires at least one tool name/],
      [[], { GOOGLE_ACCOUNT_MODE: 'Work' }, /GOOGLE_ACCOUNT_MODE: Invalid account ID/],
      [[], { GOOGLE_CALENDAR_API_BASE_URL: 'proxy.internal/calendar' }, /GOOGLE_CALENDAR_API_BASE_URL must be an absolute http\(s\) URL/],
      [[], { GOOGLE_CALENDAR_API_BASE_URL: 'http://proxy/calendar?k=v' }, /GOOGLE_CALENDAR_API_BASE_URL must not contain a query string/],
      [[], { GOOGLE_OAUTH_REDIRECT_BASE: 'tunnel.example.com' }, /GOOGLE_OAUTH_REDIRECT_BASE must be an absolute http\(s\) URL/],
      [[], { GOOGLE_OAUTH_REDIRECT_BASE: 'ftp://tunnel.example.com' }, /GOOGLE_OAUTH_REDIRECT_BASE must be an absolute http\(s\) URL/],
      [[], { GOOGLE_OAUTH_REDIRECT_BASE: 'https://user:pw@tunnel.example.com' }, /GOOGLE_OAUTH_REDIRECT_BASE must not contain credentials/],
      [[], { GOOGLE_OAUTH_REDIRECT_BASE: 'https://tunnel.example.com#cb' }, /GOOGLE_OAUTH_REDIRECT_BASE must not contain a fragment/],
      [['--port', 'abc'], {}, /--port must be an integer/],
      [['--port'], {}, /--port requires a port number/],
      [['--transport', 'bogus'], {}, /--transport must be "stdio" or "http"/],
      [['--transport'], {}, /--transport requires a value/],
      [['--host', '--debug'], {}, /--host requires a host address/],
      [['--enable-tools'], {}, /--enable-tools requires a comma-separated list/],
      [['--enable-tools', ', ,'], {}, /--enable-tools requires at least one tool name/],
    ] as Array<[string[], Record<string, string>, RegExp]>)('%j with env %j', (args, env, message) => {
      expect(() => loadAppConfig(args, baseEnv(env))).toThrow(ConfigError);
      expect(() => loadAppConfig(args, baseEnv(env))).toThrow(message);
    });
  });
});

describe('getServiceAccountConfig', () => {
  it('returns the configured key paths and impersonated subject', () => {
    expect(getServiceAccountConfig({
      GOOGLE_SERVICE_ACCOUNT_KEY: '/keys/explicit.json',
      GOOGLE_APPLICATION_CREDENTIALS: '/keys/ambient.json',
      GOOGLE_SERVICE_ACCOUNT_SUBJECT: 'user@example.com'
    })).toEqual({
      keyPath: '/keys/explicit.json',
      applicationCredentialsPath: '/keys/ambient.json',
      subject: 'user@example.com'
    });
  });

  it('treats empty settings as unset', () => {
    expect(getServiceAccountConfig({
      GOOGLE_SERVICE_ACCOUNT_KEY: '',
      GOOGLE_APPLICATION_CREDENTIALS: '',
      GOOGLE_SERVICE_ACCOUNT_SUBJECT: ''
    })).toEqual({});
  });
});

describe('formatResolvedConfig', () => {
  it('lists each setting with its source', () => {
    const output = formatResolvedConfig(loadAppConfig(['--transport', 'http'], baseEnv({ PORT: '4000' })));

    expect(output).toContain('transport: http (cli)');
    expect(output).toContain('port: 4000 (env)');
    expect(output).toContain('host: 127.0.0.1 (default)');
    expect(output).toContain('accountMode: normal (default)');
  });

  it('omits HTTP-only settings for stdio', () => {
    const output = formatResolvedConfig(loadAppConfig([], baseEnv()));
    expect(output).not.toContain('  port:');
  });
});

describe('getDefaultCalendarId', () => {
  it('defaults to primary when unset or blank', () => {
    expect(getDefaultCalendarId(baseEnv())).toBe('primary');
    expect(getDefaultCalendarId(baseEnv({ GOOGLE_CALENDAR_MCP_DEFAULT_CALENDAR_ID: '' }))).toBe('primary');
    expect(getDefaultCalendarId(baseEnv({ GOOGLE_CALENDAR_MCP_DEFAULT_CALENDAR_ID: '   ' }))).toBe('primary');
  });

  it('returns the configured calendar id, trimmed', () => {
    expect(getDefaultCalendarId(baseEnv({ GOOGLE_CALENDAR_MCP_DEFAULT_CALENDAR_ID: 'team@group.calendar.google.com' })))
      .toBe('team@group.calendar.google.com');
    expect(getDefaultCalendarId(baseEnv({ GOOGLE_CALENDAR_MCP_DEFAULT_CALENDAR_ID: ' work ' }))).toBe('work');
  });
});

describe('getDefaultTimeZone', () => {
  it('returns undefined when unset, blank, or not a valid IANA zone', () => {
    expect(getDefaultTimeZone(baseEnv())).toBeUndefined();
    expect(getDefaultTimeZone(baseEnv({ GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE: '' }))).toBeUndefined();
    expect(getDefaultTimeZone(baseEnv({ GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE: 'Mars/Olympus_Mons' }))).toBeUndefined();
    expect(getDefaultTimeZone(baseEnv({ GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE: 'not a zone' }))).toBeUndefined();
  });

  it('accepts a valid IANA zone, including an explicit UTC', () => {
    expect(getDefaultTimeZone(baseEnv({ GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE: 'America/Chicago' }))).toBe('America/Chicago');
    expect(getDefaultTimeZone(baseEnv({ GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE: ' UTC ' }))).toBe('UTC');
  });
});

describe('process.env access', () => {
  // Env reads belong in AppConfig.ts (paths.js is shared with scripts/ under plain Node).
  // Runtime writes to process.env are shared mutable state across HTTP sessions.
  const ALLOWED = new Set(['config/AppConfig.ts', 'auth/paths.js']);
  const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

  function sourceFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === 'tests' ? [] : sourceFiles(full);
      return /\.(ts|js)$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : [];
    });
  }

  it('is confined to the config module', () => {
    const offenders = sourceFiles(srcRoot)
      .map(file => path.relative(srcRoot, file).split(path.sep).join('/'))
      .filter(rel => !ALLOWED.has(rel))
      .filter(rel => /process\.env\b/.test(readFileSync(path.join(srcRoot, rel), 'utf-8')));
    expect(offenders).toEqual([]);
  });
});
