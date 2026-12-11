/**
 * Central application configuration.
 *
 * Every environment variable the server reads is declared in CONFIG_ENV_VARS and
 * parsed in this file. Precedence is CLI flag > environment variable > default.
 * Malformed values throw ConfigError at startup instead of silently falling back.
 *
 * Adding a setting:
 *   1. Add a row to CONFIG_ENV_VARS (the README "Configuration" table must list it;
 *      src/tests/unit/docs/docs-sync.test.ts enforces this).
 *   2. Add a field to AppConfig and resolve it in loadAppConfig() with a parser
 *      that throws ConfigError on malformed input.
 *   3. If a module needs the value outside startup, add an accessor here rather
 *      than reading process.env directly (src/tests/unit/config/AppConfig.test.ts
 *      fails on process.env reads elsewhere in src/).
 *
 * Token path and account mode resolution live in src/auth/paths.js because
 * scripts/account-manager.js imports that file directly under plain Node.
 */
import * as path from 'path';
import { getAccountMode, getSecureTokenPath } from '../auth/paths.js';
import { isValidTimeZone } from '../utils/datetime.js';

export type TransportType = 'stdio' | 'http';
export type ConfigSource = 'cli' | 'env' | 'default';

export interface TransportConfig {
  type: TransportType;
  port?: number;
  host?: string;
}

export interface ServerConfig {
  transport: TransportConfig;
  debug?: boolean;
  enabledTools?: string[];
}

export interface AppConfig extends ServerConfig {
  transport: Required<TransportConfig>;
  debug: boolean;
  /** Absolute credentials path from GOOGLE_OAUTH_CREDENTIALS, or undefined to use the package default */
  credentialsPath?: string;
  tokenPath: string;
  accountMode: string;
  serviceAccount: ServiceAccountConfig;
  /** Where Calendar API calls go: GOOGLE_CALENDAR_API_BASE_URL, or the public Google origin */
  apiBaseUrl: string;
  /** Public base URL for the OAuth callback (GOOGLE_OAUTH_REDIRECT_BASE), or undefined for the loopback redirect */
  oauthRedirectBase?: string;
  /** NODE_ENV=test: skips startup auth, uses the 'test' token namespace, quiets token logging */
  isTest: boolean;
  sources: Record<string, ConfigSource>;
}

export interface ServiceAccountConfig {
  keyPath?: string;
  applicationCredentialsPath?: string;
  subject?: string;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export interface EnvVarDoc {
  name: string;
  cliFlag?: string;
  defaultValue: string;
  description: string;
}

export const CONFIG_ENV_VARS: readonly EnvVarDoc[] = [
  { name: 'GOOGLE_OAUTH_CREDENTIALS', defaultValue: '`gcp-oauth.keys.json` in the package root', description: 'Path to the OAuth credentials file' },
  { name: 'GOOGLE_OAUTH_REDIRECT_BASE', defaultValue: 'unset (loopback `http://localhost:<port>`)', description: 'Public base URL for the OAuth callback when authenticating through a tunnel or reverse proxy (see docs/authentication.md)' },
  { name: 'GOOGLE_SERVICE_ACCOUNT_KEY', defaultValue: 'unset', description: 'Path to an explicit service account key file' },
  { name: 'GOOGLE_APPLICATION_CREDENTIALS', defaultValue: 'unset', description: 'Ambient Google credentials file, used when this server has no OAuth credentials file' },
  { name: 'GOOGLE_SERVICE_ACCOUNT_SUBJECT', defaultValue: 'unset', description: 'Workspace user to impersonate with domain-wide delegation' },
  { name: 'GOOGLE_CALENDAR_MCP_TOKEN_PATH', defaultValue: '`$XDG_CONFIG_HOME/google-calendar-mcp/tokens.json`', description: 'Custom token storage location' },
  { name: 'GOOGLE_CALENDAR_MCP_DEFAULT_CALENDAR_ID', defaultValue: '`primary`', description: 'Calendar used by `create-event` and `create-events` when no calendarId is given' },
  { name: 'GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE', defaultValue: 'unset', description: 'IANA timezone used when the target calendar does not provide one (e.g. shared or service-account calendars whose zone would otherwise default to UTC)' },
  { name: 'XDG_CONFIG_HOME', defaultValue: '`~/.config`', description: 'Base config directory for token storage (ignored if GOOGLE_CALENDAR_MCP_TOKEN_PATH is set)' },
  { name: 'GOOGLE_ACCOUNT_MODE', defaultValue: '`normal`', description: 'Account nickname used for single-account operations and the `auth` command' },
  { name: 'ENABLED_TOOLS', cliFlag: '--enable-tools', defaultValue: 'all tools', description: 'Comma-separated list of tools to expose (see Tool Filtering)' },
  { name: 'TRANSPORT', cliFlag: '--transport', defaultValue: '`stdio`', description: 'Transport type: `stdio` or `http`' },
  { name: 'PORT', cliFlag: '--port', defaultValue: '`3000`', description: 'HTTP transport port (1-65535)' },
  { name: 'HOST', cliFlag: '--host', defaultValue: '`127.0.0.1`', description: 'HTTP transport bind address' },
  { name: 'DEBUG', cliFlag: '--debug', defaultValue: '`false`', description: 'Reserved: `true` is accepted and shown in the startup log but currently enables no extra logging' },
  { name: 'GOOGLE_CALENDAR_API_BASE_URL', defaultValue: '`https://www.googleapis.com`', description: 'Send Calendar API calls to this base URL instead (see below)' },
  { name: 'NODE_ENV', defaultValue: 'unset', description: '`test` skips startup authentication and uses the `test` account namespace (for the test suite)' },
];

type Env = NodeJS.ProcessEnv;

// Empty strings are treated as unset, matching the previous `process.env.X || default` reads
function envValue(env: Env, name: string): string | undefined {
  const value = env[name];
  return value === undefined || value === '' ? undefined : value;
}

function parseTransport(raw: string, origin: string): TransportType {
  if (raw === 'stdio' || raw === 'http') {
    return raw;
  }
  throw new ConfigError(`${origin} must be "stdio" or "http", got "${raw}"`);
}

function parsePort(raw: string, origin: string): number {
  const trimmed = raw.trim();
  const port = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || port < 1 || port > 65535) {
    throw new ConfigError(`${origin} must be an integer between 1 and 65535, got "${raw}"`);
  }
  return port;
}

function parseEnabledTools(raw: string, origin: string): string[] {
  const parsed = raw.split(',').map(t => t.trim()).filter(t => t.length > 0);
  if (parsed.length === 0) {
    throw new ConfigError(`${origin} requires at least one tool name`);
  }
  return parsed;
}

function requireFlagValue(args: string[], index: number, flag: string, hint: string): string {
  const value = args[index];
  if (value === undefined || value.startsWith('--')) {
    throw new ConfigError(`${flag} requires ${hint}`);
  }
  return value;
}

/** Path from GOOGLE_OAUTH_CREDENTIALS, resolved against the current directory, or undefined if unset. */
export function getCredentialsPathSetting(env: Env = process.env): string | undefined {
  const raw = envValue(env, 'GOOGLE_OAUTH_CREDENTIALS');
  return raw ? path.resolve(raw) : undefined;
}

/** Service account settings read by the authentication flow. */
export function getServiceAccountConfig(env: Env = process.env): ServiceAccountConfig {
  return {
    keyPath: envValue(env, 'GOOGLE_SERVICE_ACCOUNT_KEY'),
    applicationCredentialsPath: envValue(env, 'GOOGLE_APPLICATION_CREDENTIALS'),
    subject: envValue(env, 'GOOGLE_SERVICE_ACCOUNT_SUBJECT')
  };
}

export const API_BASE_URL_ENV = 'GOOGLE_CALENDAR_API_BASE_URL';
export const DEFAULT_API_ORIGIN = 'https://www.googleapis.com';

/**
 * The base URL every Calendar API call goes to: GOOGLE_CALENDAR_API_BASE_URL's
 * origin and path without a trailing slash, or the public Google origin when
 * unset or blank.
 * @throws ConfigError if the override is not an absolute http(s) URL, or carries
 *   credentials, a query or a fragment. The message leaves the value out, so a
 *   password in it never reaches the logs.
 */
export function getApiBaseUrl(env: Env = process.env): string {
  const raw = envValue(env, API_BASE_URL_ENV)?.trim();
  return raw ? parseBaseUrl(raw, API_BASE_URL_ENV) : DEFAULT_API_ORIGIN;
}

export const OAUTH_REDIRECT_BASE_ENV = 'GOOGLE_OAUTH_REDIRECT_BASE';

/**
 * The externally reachable base URL the OAuth consent redirect returns to
 * (GOOGLE_OAUTH_REDIRECT_BASE), as origin and path without a trailing slash, or
 * undefined when unset or blank (the auth server then uses its loopback address).
 * Read by the `auth` command and the manage-accounts tool in src/auth/server.ts;
 * the HTTP transport builds its callback from --host/--port instead.
 * @throws ConfigError under the same rules as GOOGLE_CALENDAR_API_BASE_URL
 */
export function getOAuthRedirectBase(env: Env = process.env): string | undefined {
  const raw = envValue(env, OAUTH_REDIRECT_BASE_ENV)?.trim();
  return raw ? parseBaseUrl(raw, OAUTH_REDIRECT_BASE_ENV) : undefined;
}

/**
 * Validates an http(s) base URL setting and returns its origin and path without
 * a trailing slash.
 * @throws ConfigError if the value is not an absolute http(s) URL, or carries
 *   credentials, a query or a fragment. The message leaves the value out, so a
 *   password in it never reaches the logs.
 */
function parseBaseUrl(raw: string, name: string): string {
  let parsed: URL | undefined;
  try {
    parsed = new URL(raw);
  } catch {
    parsed = undefined;
  }
  if (!parsed || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
    throw new ConfigError(`${name} must be an absolute http(s) URL`);
  }
  if (parsed.username || parsed.password) {
    throw new ConfigError(`${name} must not contain credentials`);
  }
  if (parsed.search) {
    throw new ConfigError(`${name} must not contain a query string`);
  }
  if (parsed.hash) {
    throw new ConfigError(`${name} must not contain a fragment`);
  }
  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
}

export const DEFAULT_CALENDAR_ID_ENV = 'GOOGLE_CALENDAR_MCP_DEFAULT_CALENDAR_ID';

/**
 * The calendar create-event and create-events write to when the caller passes no
 * calendarId: GOOGLE_CALENDAR_MCP_DEFAULT_CALENDAR_ID, or 'primary' when unset or
 * blank so single-calendar setups keep working unchanged.
 */
export function getDefaultCalendarId(env: Env = process.env): string {
  return envValue(env, DEFAULT_CALENDAR_ID_ENV)?.trim() || 'primary';
}

export const DEFAULT_TIMEZONE_ENV = 'GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE';

/**
 * The IANA timezone to use when the target calendar cannot provide one
 * (GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE). Returns undefined when unset, blank, or
 * not a valid IANA zone, so callers can continue down their own fallback chain.
 */
export function getDefaultTimeZone(env: Env = process.env): string | undefined {
  const raw = envValue(env, DEFAULT_TIMEZONE_ENV)?.trim();
  if (!raw) return undefined;
  return isValidTimeZone(raw) ? raw : undefined;
}

/** True when NODE_ENV=test (set automatically by vitest). */
export function isTestEnvironment(env: Env = process.env): boolean {
  return env.NODE_ENV === 'test';
}

/**
 * Resolve the full configuration from CLI args and environment.
 * Unrecognized args are ignored (index.ts handles commands like `start`).
 * @throws ConfigError on malformed values
 */
export function loadAppConfig(args: string[], env: Env = process.env): AppConfig {
  const sources: Record<string, ConfigSource> = {};

  // CLI flags are parsed first; an env value is only parsed (and validated) when no flag overrides it
  const cli: { transport?: TransportType; port?: number; host?: string; debug?: boolean; enabledTools?: string[] } = {};
  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--transport':
        cli.transport = parseTransport(requireFlagValue(args, ++i, '--transport', 'a value (stdio or http)'), '--transport');
        break;
      case '--port':
        cli.port = parsePort(requireFlagValue(args, ++i, '--port', 'a port number'), '--port');
        break;
      case '--host':
        cli.host = requireFlagValue(args, ++i, '--host', 'a host address');
        break;
      case '--debug':
        cli.debug = true;
        break;
      case '--enable-tools':
        cli.enabledTools = parseEnabledTools(
          requireFlagValue(args, ++i, '--enable-tools', 'a comma-separated list of tool names'),
          '--enable-tools'
        );
        break;
    }
  }

  const resolve = <K extends keyof typeof cli, T>(
    key: K, name: string, parse: (raw: string, origin: string) => T, fallback: T, raw = envValue(env, name)
  ): T => {
    if (cli[key] !== undefined) {
      sources[key] = 'cli';
      return cli[key] as T;
    }
    if (raw === undefined) {
      sources[key] = 'default';
      return fallback;
    }
    sources[key] = 'env';
    return parse(raw, name);
  };

  const transportType = resolve('transport', 'TRANSPORT', parseTransport, 'stdio');
  // stdio never binds a port, so a stray PORT in the environment must not block startup
  const skipEnvPort = transportType !== 'http' && cli.port === undefined;
  const port = skipEnvPort ? 3000 : resolve('port', 'PORT', parsePort, 3000);
  if (skipEnvPort) sources.port = 'default';
  const host = resolve('host', 'HOST', (raw) => raw, '127.0.0.1');
  const debug = resolve('debug', 'DEBUG', (raw) => raw === 'true', false);
  // ENABLED_TOOLS="" is an error rather than "unset" (documented in README Tool Filtering)
  const enabledTools = resolve<'enabledTools', string[] | undefined>(
    'enabledTools', 'ENABLED_TOOLS', parseEnabledTools, undefined, env.ENABLED_TOOLS
  );

  const credentialsPath = getCredentialsPathSetting(env);
  const serviceAccount = getServiceAccountConfig(env);
  sources.credentialsPath = credentialsPath ? 'env' : 'default';
  sources.tokenPath = envValue(env, 'GOOGLE_CALENDAR_MCP_TOKEN_PATH') || envValue(env, 'XDG_CONFIG_HOME') ? 'env' : 'default';
  const apiBaseUrl = getApiBaseUrl(env);
  sources.apiBaseUrl = apiBaseUrl === DEFAULT_API_ORIGIN ? 'default' : 'env';
  const oauthRedirectBase = getOAuthRedirectBase(env);
  sources.oauthRedirectBase = oauthRedirectBase ? 'env' : 'default';
  sources.accountMode = env.GOOGLE_ACCOUNT_MODE !== undefined ? 'env' : 'default';

  let accountMode: string;
  try {
    accountMode = getAccountMode(env);
  } catch (error) {
    throw new ConfigError(`GOOGLE_ACCOUNT_MODE: ${error instanceof Error ? error.message : error}`);
  }

  return Object.freeze({
    transport: Object.freeze({ type: transportType, port, host }),
    debug,
    enabledTools: enabledTools ? Object.freeze(enabledTools) as string[] : undefined,
    credentialsPath,
    tokenPath: getSecureTokenPath(env),
    accountMode,
    serviceAccount: Object.freeze(serviceAccount),
    apiBaseUrl,
    oauthRedirectBase,
    isTest: isTestEnvironment(env),
    sources: Object.freeze(sources)
  });
}

/** One line per setting with its source, for the startup stderr log. */
export function formatResolvedConfig(config: AppConfig): string {
  const sources = config.sources;
  const line = (label: string, value: unknown, key: string) =>
    `  ${label}: ${value}${sources[key] ? ` (${sources[key]})` : ''}`;

  const lines = [
    'Resolved configuration:',
    line('transport', config.transport.type, 'transport')
  ];
  if (config.transport.type === 'http') {
    lines.push(line('host', config.transport.host, 'host'));
    lines.push(line('port', config.transport.port, 'port'));
  }
  lines.push(line('enabledTools', config.enabledTools ? config.enabledTools.join(',') : 'all', 'enabledTools'));
  lines.push(line('debug', config.debug, 'debug'));
  lines.push(line('credentials', config.credentialsPath ?? 'package default (gcp-oauth.keys.json)', 'credentialsPath'));
  lines.push(line('tokenPath', config.tokenPath, 'tokenPath'));
  lines.push(line('accountMode', config.accountMode, 'accountMode'));
  if (config.isTest) {
    lines.push('  NODE_ENV=test: startup authentication skipped');
  }
  return lines.join('\n') + '\n';
}
