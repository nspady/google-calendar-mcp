/**
 * Tests for configurable default calendar resolution when calendarId is omitted.
 *
 * Verifies that list-events, search-events, create-events, get-freebusy and
 * get-current-time:
 * 1. Validate successfully with calendarId omitted (schema-level).
 * 2. Resolve the omitted calendarId to GOOGLE_CALENDAR_MCP_DEFAULT_CALENDAR_ID.
 * 3. Fall back to 'primary' when the env var is unset (historical behavior).
 * 4. Still honor an explicit calendarId (including the literal 'primary' alias).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { OAuth2Client } from 'google-auth-library';
import { ListEventsHandler } from '../../../handlers/core/ListEventsHandler.js';
import { SearchEventsHandler } from '../../../handlers/core/SearchEventsHandler.js';
import { CreateEventsHandler } from '../../../handlers/core/CreateEventsHandler.js';
import { FreeBusyEventHandler } from '../../../handlers/core/FreeBusyEventHandler.js';
import { GetCurrentTimeHandler } from '../../../handlers/core/GetCurrentTimeHandler.js';
import { ToolSchemas, ToolRegistry } from '../../../tools/registry.js';

const ENV_KEY = 'GOOGLE_CALENDAR_MCP_DEFAULT_CALENDAR_ID';
const FAMILY_CAL = 'configured-default-calendar@group.calendar.google.com';

const listEventsToolDef = (ToolRegistry as any).tools?.find((t: any) => t.name === 'list-events');
const listEventsHandlerFn = listEventsToolDef?.handlerFunction;

describe('Default calendar resolution with calendarId omitted', () => {
  const savedEnv = process.env[ENV_KEY];
  let accounts: Map<string, OAuth2Client>;

  beforeEach(() => {
    accounts = new Map([['test1', new OAuth2Client()]]);
  });

  afterEach(() => {
    if (savedEnv === undefined) delete process.env[ENV_KEY];
    else process.env[ENV_KEY] = savedEnv;
    vi.restoreAllMocks();
  });

  describe('Schema validation', () => {
    it('accepts list-events input with calendarId omitted', () => {
      const parsed = ToolSchemas['list-events'].parse({});
      expect(parsed.calendarId).toBeUndefined();
    });

    it('accepts search-events input with calendarId omitted', () => {
      const parsed = ToolSchemas['search-events'].parse({
        query: 'standup',
        timeMin: '2026-01-01T00:00:00',
        timeMax: '2026-01-31T23:59:59'
      });
      expect(parsed.calendarId).toBeUndefined();
    });

    it('still rejects an empty calendarId array', () => {
      expect(() => ToolSchemas['list-events'].parse({ calendarId: [] })).toThrow();
    });

    it('still accepts explicit calendar IDs including literal primary', () => {
      expect(ToolSchemas['list-events'].parse({ calendarId: 'primary' }).calendarId).toBe('primary');
      expect(ToolSchemas['list-events'].parse({ calendarId: FAMILY_CAL }).calendarId).toBe(FAMILY_CAL);
    });

    it('passes handlerFunction preprocessing with calendarId omitted', async () => {
      const parsed = ToolSchemas['list-events'].parse({});
      const result = await listEventsHandlerFn(parsed);
      expect(result.calendarId).toBeUndefined();
    });
  });

  describe('list-events handler resolution', () => {
    it('queries the configured default calendar when calendarId is omitted', async () => {
      process.env[ENV_KEY] = FAMILY_CAL;
      const handler = new ListEventsHandler();
      const resolveSpy = vi
        .spyOn(handler as any, 'resolveCalendarIds')
        .mockImplementation(async (_client: unknown, names: string[]) => names);
      vi.spyOn(handler as any, 'fetchEvents').mockResolvedValue([] as never);

      await handler.runTool({} as any, accounts);

      expect(resolveSpy).toHaveBeenCalled();
      expect(resolveSpy.mock.calls[0][1]).toEqual([FAMILY_CAL]);
    });

    it('falls back to primary when the env var is unset', async () => {
      delete process.env[ENV_KEY];
      const handler = new ListEventsHandler();
      const resolveSpy = vi
        .spyOn(handler as any, 'resolveCalendarIds')
        .mockImplementation(async (_client: unknown, names: string[]) => names);
      vi.spyOn(handler as any, 'fetchEvents').mockResolvedValue([] as never);

      await handler.runTool({} as any, accounts);

      expect(resolveSpy.mock.calls[0][1]).toEqual(['primary']);
    });

    it('uses an explicit calendarId unchanged when provided', async () => {
      process.env[ENV_KEY] = FAMILY_CAL;
      const handler = new ListEventsHandler();
      const resolveSpy = vi
        .spyOn(handler as any, 'resolveCalendarIds')
        .mockImplementation(async (_client: unknown, names: string[]) => names);
      vi.spyOn(handler as any, 'fetchEvents').mockResolvedValue([] as never);

      await handler.runTool({ calendarId: 'Work' } as any, accounts);

      expect(resolveSpy.mock.calls[0][1]).toEqual(['Work']);
    });
  });

  describe('search-events handler resolution', () => {
    function searchArgs() {
      return {
        query: 'standup',
        timeMin: '2026-01-01T00:00:00',
        timeMax: '2026-01-31T23:59:59'
      };
    }

    it('searches the configured default calendar when calendarId is omitted', async () => {
      process.env[ENV_KEY] = FAMILY_CAL;
      const handler = new SearchEventsHandler();
      const autoSpy = vi
        .spyOn(handler as any, 'getClientWithAutoSelection')
        .mockImplementation(async (_account: unknown, calendarId: string) => ({
          accountId: 'test1',
          calendarId
        }));
      vi.spyOn(handler as any, 'searchEvents').mockResolvedValue([] as never);

      await handler.runTool(searchArgs() as any, accounts);

      expect(autoSpy.mock.calls[0][1]).toEqual(FAMILY_CAL);
    });

    it('falls back to primary when the env var is unset', async () => {
      delete process.env[ENV_KEY];
      const handler = new SearchEventsHandler();
      const autoSpy = vi
        .spyOn(handler as any, 'getClientWithAutoSelection')
        .mockImplementation(async (_account: unknown, calendarId: string) => ({
          accountId: 'test1',
          calendarId
        }));
      vi.spyOn(handler as any, 'searchEvents').mockResolvedValue([] as never);

      await handler.runTool(searchArgs() as any, accounts);

      expect(autoSpy.mock.calls[0][1]).toEqual('primary');
    });
  });

  describe('create-events handler resolution', () => {
    function mockInsert(handler: CreateEventsHandler) {
      vi.spyOn(handler as any, 'getCalendar').mockReturnValue({
        events: {
          insert: vi.fn().mockResolvedValue({
            data: {
              id: 'event-1',
              summary: 'Test Event',
              start: { dateTime: '2026-01-01T09:00:00Z' },
              end: { dateTime: '2026-01-01T10:00:00Z' },
              htmlLink: 'https://calendar.google.com/event?eid=abc'
            }
          })
        }
      });
      vi.spyOn(handler as any, 'getCalendarTimezone').mockResolvedValue('America/Los_Angeles');
    }

    it('uses the configured default calendar when an event omits calendarId', async () => {
      process.env[ENV_KEY] = FAMILY_CAL;
      const handler = new CreateEventsHandler();
      mockInsert(handler);
      const autoSpy = vi
        .spyOn(handler as any, 'getClientWithAutoSelection')
        .mockImplementation(async (_account: unknown, calendarId: string) => ({
          accountId: 'test1',
          calendarId
        }));

      const result = await handler.runTool({
        events: [{ summary: 'S', start: '2026-01-01T09:00:00', end: '2026-01-01T10:00:00' }]
      } as any, accounts);

      expect(autoSpy.mock.calls[0][1]).toEqual(FAMILY_CAL);
      const response = JSON.parse(result.content[0].text);
      expect(response.totalCreated).toBe(1);
    });

    it('does not pre-validate the shared default when every event specifies calendarId', async () => {
      process.env[ENV_KEY] = 'readonly-default@group.calendar.google.com';
      const handler = new CreateEventsHandler();
      mockInsert(handler);
      const autoSpy = vi
        .spyOn(handler as any, 'getClientWithAutoSelection')
        .mockImplementation(async (_account: unknown, calendarId: string) => ({
          accountId: 'test1',
          calendarId
        }));

      const result = await handler.runTool({
        events: [{
          summary: 'S',
          calendarId: 'writable-cal',
          start: '2026-01-01T09:00:00',
          end: '2026-01-01T10:00:00'
        }]
      } as any, accounts);

      expect(autoSpy.mock.calls.every(call => call[1] !== 'readonly-default@group.calendar.google.com')).toBe(true);
      const response = JSON.parse(result.content[0].text);
      expect(response.totalCreated).toBe(1);
    });
  });

  describe('timezone resolution with the env var set', () => {
    it('get-current-time anchors the configured default calendar time zone', async () => {
      process.env[ENV_KEY] = FAMILY_CAL;
      const handler = new GetCurrentTimeHandler();
      const resolverSpy = vi
        .spyOn(handler as any, 'resolveDefaultCalendarTimeZone')
        .mockResolvedValue('America/New_York');

      const result = await handler.runTool({}, accounts);

      expect(resolverSpy.mock.calls[0][0]).toEqual(FAMILY_CAL);
      const response = JSON.parse(result.content[0].text);
      expect(response.timezone).toBe('America/New_York');
    });

    it('get-freebusy resolves the configured default calendar timezone once', async () => {
      process.env[ENV_KEY] = FAMILY_CAL;
      const handler = new FreeBusyEventHandler();
      vi.spyOn(handler as any, 'getCalendar').mockReturnValue({
        freebusy: { query: vi.fn().mockResolvedValue({ data: { calendars: {} } }) }
      });
      const resolverSpy = vi
        .spyOn(handler as any, 'resolveDefaultCalendarTimeZone')
        .mockResolvedValue('America/New_York');

      await handler.runTool({
        timeMin: '2026-01-01T00:00:00',
        timeMax: '2026-01-01T23:59:59',
        calendars: [{ id: FAMILY_CAL }]
      } as any, accounts);

      expect(resolverSpy.mock.calls[0][0]).toEqual(FAMILY_CAL);
    });
  });
});
