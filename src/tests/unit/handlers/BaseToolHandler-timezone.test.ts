import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GaxiosError } from 'gaxios';
import { OAuth2Client } from 'google-auth-library';
import { McpError } from '@modelcontextprotocol/sdk/types.js';
import { BaseToolHandler } from '../../../handlers/core/BaseToolHandler.js';

class TestHandler extends BaseToolHandler<Record<string, never>> {
  async runTool() {
    return { content: [] };
  }
  timezone(operation?: 'read' | 'write') {
    return this.getCalendarTimezone(new OAuth2Client(), 'cal-id', operation);
  }
  resolveDefault(calendarId: string, accounts: Map<string, OAuth2Client>, explicitTimeZone?: string) {
    return this.resolveDefaultCalendarTimeZone(calendarId, accounts, explicitTimeZone);
  }
}

function apiError(status: number): GaxiosError {
  const error = new GaxiosError(`HTTP ${status}`, {} as any, { status, data: {} } as any);
  error.response = { status, data: {} } as any;
  return error;
}

describe('BaseToolHandler.getCalendarTimezone', () => {
  let handler: TestHandler;
  let get: ReturnType<typeof vi.fn>;
  let stderr: ReturnType<typeof vi.spyOn>;

  let metadataGet: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    handler = new TestHandler();
    get = vi.fn();
    // Default: calendar metadata lookup also fails (404), matching a calendar
    // that is simply inaccessible. Individual tests override as needed.
    metadataGet = vi.fn().mockRejectedValue(apiError(404));
    vi.spyOn(handler as any, 'getCalendar').mockReturnValue({
      calendarList: { get },
      calendars: { get: metadataGet }
    });
    stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the calendar's time zone", async () => {
    get.mockResolvedValue({ data: { timeZone: 'Europe/Paris' } });
    await expect(handler.timezone('write')).resolves.toBe('Europe/Paris');
  });

  it('uses UTC when the calendar has no time zone', async () => {
    get.mockResolvedValue({ data: {} });
    await expect(handler.timezone('write')).resolves.toBe('UTC');
    expect(stderr).not.toHaveBeenCalled();
  });

  it('falls back to UTC with a warning on read paths', async () => {
    get.mockRejectedValue(new Error('timeout of 3000ms exceeded'));
    await expect(handler.timezone('read')).resolves.toBe('UTC');
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('Could not read time zone for calendar "cal-id" (timeout of 3000ms exceeded)'));
  });

  it('throws on write paths for transient failures', async () => {
    get.mockRejectedValue(apiError(500));
    await expect(handler.timezone('write')).rejects.toBeInstanceOf(McpError);
  });

  it.each([403, 404])('falls back to UTC on write paths when the calendar is not in the list (%i)', async (status) => {
    get.mockRejectedValue(apiError(status));
    await expect(handler.timezone('write')).resolves.toBe('UTC');
    expect(stderr).toHaveBeenCalled();
  });

  it('reads the time zone from calendar metadata when the list lookup misses (read)', async () => {
    get.mockRejectedValue(apiError(404));
    metadataGet.mockResolvedValue({ data: { timeZone: 'Asia/Tokyo' } });
    await expect(handler.timezone('read')).resolves.toBe('Asia/Tokyo');
    expect(stderr).not.toHaveBeenCalled();
  });

  it('reads the time zone from calendar metadata when the list lookup misses (write)', async () => {
    // Shared-by-ID calendar absent from the account's calendar list (e.g. with a
    // service account): still readable via the calendar metadata endpoint.
    get.mockRejectedValue(apiError(404));
    metadataGet.mockResolvedValue({ data: { timeZone: 'Asia/Tokyo' } });
    await expect(handler.timezone('write')).resolves.toBe('Asia/Tokyo');
    expect(stderr).not.toHaveBeenCalled();
  });

  it('still throws on write paths for transient failures when metadata also fails', async () => {
    get.mockRejectedValue(apiError(500));
    metadataGet.mockRejectedValue(new Error('timeout of 3000ms exceeded'));
    await expect(handler.timezone('write')).rejects.toBeInstanceOf(McpError);
  });

  it('reads the time zone from metadata when the list lookup returns 500 (write)', async () => {
    // A transient list failure must not discard a zone the metadata endpoint still serves
    get.mockRejectedValue(apiError(500));
    metadataGet.mockResolvedValue({ data: { timeZone: 'Asia/Tokyo' } });
    await expect(handler.timezone('write')).resolves.toBe('Asia/Tokyo');
  });
});

describe('BaseToolHandler.resolveDefaultCalendarTimeZone', () => {
  let handler: TestHandler;
  let stderr: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    handler = new TestHandler();
    stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prefers the explicit timeZone over any lookup', async () => {
    const get = vi.fn().mockRejectedValue(new Error('must not be called'));
    vi.spyOn(handler as any, 'getCalendar').mockReturnValue({
      calendarList: { get },
      calendars: { get }
    });
    await expect(handler.resolveDefault('family-cal', new Map([['a', new OAuth2Client()]]), 'Europe/London'))
      .resolves.toBe('Europe/London');
    expect(get).not.toHaveBeenCalled();
  });

  it('tries accounts in sorted order until one can read the calendar', async () => {
    const personalClient = new OAuth2Client();
    const workClient = new OAuth2Client();
    // 'personal' sorts first but cannot read the shared calendar; 'work' can
    vi.spyOn(handler as any, 'getCalendar').mockImplementation((client: OAuth2Client) =>
      client === personalClient
        ? {
            calendarList: { get: vi.fn().mockRejectedValue(apiError(404)) },
            calendars: { get: vi.fn().mockRejectedValue(apiError(404)) }
          }
        : {
            calendarList: { get: vi.fn().mockResolvedValue({ data: { timeZone: 'America/New_York' } }) },
            calendars: { get: vi.fn() }
          }
    );
    await expect(handler.resolveDefault(
      'family@group.calendar.google.com',
      new Map([['personal', personalClient], ['work', workClient]])
    )).resolves.toBe('America/New_York');
  });

  it('falls back to primary when no account can read the requested calendar', async () => {
    vi.spyOn(handler as any, 'getCalendar').mockImplementation(() => ({
      calendarList: {
        get: vi.fn(async ({ calendarId }: { calendarId: string }) => {
          if (calendarId === 'primary') {
            return { data: { timeZone: 'America/Los_Angeles' } };
          }
          throw apiError(404);
        })
      },
      calendars: { get: vi.fn().mockRejectedValue(apiError(404)) }
    }));
    await expect(handler.resolveDefault(
      'family@group.calendar.google.com',
      new Map([['only', new OAuth2Client()]])
    )).resolves.toBe('America/Los_Angeles');
  });

  it('returns UTC when no account can read the calendar or its primary', async () => {
    vi.spyOn(handler as any, 'getCalendar').mockReturnValue({
      calendarList: { get: vi.fn().mockRejectedValue(apiError(404)) },
      calendars: { get: vi.fn().mockRejectedValue(apiError(404)) }
    });
    await expect(handler.resolveDefault(
      'family@group.calendar.google.com',
      new Map([['only', new OAuth2Client()]])
    )).resolves.toBe('UTC');
    expect(stderr).not.toHaveBeenCalled();
  });
});
