import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GaxiosError } from 'gaxios';
import { OAuth2Client } from 'google-auth-library';
import { BaseToolHandler } from '../../../handlers/core/BaseToolHandler.js';

class TestHandler extends BaseToolHandler<Record<string, never>> {
  async runTool() {
    return { content: [] };
  }
  timezone() {
    return this.getCalendarTimezone(new OAuth2Client(), 'cal-id');
  }
}

function apiError(status: number): GaxiosError {
  const error = new GaxiosError(`HTTP ${status}`, {} as any, { status, data: {} } as any);
  error.response = { status, data: {} } as any;
  return error;
}

describe('BaseToolHandler.getCalendarTimezone', () => {
  let handler: TestHandler;
  let listGet: ReturnType<typeof vi.fn>;
  let metadataGet: ReturnType<typeof vi.fn>;
  let stderr: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    handler = new TestHandler();
    listGet = vi.fn();
    metadataGet = vi.fn();
    vi.spyOn(handler as any, 'getCalendar').mockReturnValue({
      calendarList: { get: listGet },
      calendars: { get: metadataGet }
    });
    stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    delete process.env.GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE;
  });

  it("returns the calendar list entry's time zone without consulting metadata", async () => {
    listGet.mockResolvedValue({ data: { timeZone: 'Europe/Paris' } });
    await expect(handler.timezone()).resolves.toBe('Europe/Paris');
    expect(metadataGet).not.toHaveBeenCalled();
    expect(stderr).not.toHaveBeenCalled();
  });

  it('uses calendar metadata when the list entry has no time zone', async () => {
    listGet.mockResolvedValue({ data: {} });
    metadataGet.mockResolvedValue({ data: { timeZone: 'America/New_York' } });
    await expect(handler.timezone()).resolves.toBe('America/New_York');
    expect(stderr).not.toHaveBeenCalled();
  });

  it('uses calendar metadata when the list lookup fails (calendar not in list)', async () => {
    listGet.mockRejectedValue(apiError(404));
    metadataGet.mockResolvedValue({ data: { timeZone: 'Europe/Paris' } });
    await expect(handler.timezone()).resolves.toBe('Europe/Paris');
    expect(stderr).not.toHaveBeenCalled();
  });

  it('preserves an explicit UTC time zone from the calendar instead of substituting the host zone', async () => {
    listGet.mockResolvedValue({ data: { timeZone: 'UTC' } });
    vi.spyOn(handler as any, 'getSystemTimeZone').mockReturnValue('America/Denver');
    await expect(handler.timezone()).resolves.toBe('UTC');
    expect(metadataGet).not.toHaveBeenCalled();
    expect(stderr).not.toHaveBeenCalled();
  });

  it('preserves an explicit UTC time zone from calendar metadata', async () => {
    listGet.mockResolvedValue({ data: {} });
    metadataGet.mockResolvedValue({ data: { timeZone: 'UTC' } });
    vi.spyOn(handler as any, 'getSystemTimeZone').mockReturnValue('America/Denver');
    await expect(handler.timezone()).resolves.toBe('UTC');
    expect(stderr).not.toHaveBeenCalled();
  });

  it('uses GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE when both lookups fail', async () => {
    process.env.GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE = 'America/Chicago';
    listGet.mockRejectedValue(apiError(403));
    metadataGet.mockRejectedValue(apiError(404));
    await expect(handler.timezone()).resolves.toBe('America/Chicago');
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('Could not read time zone for calendar "cal-id"'));
  });

  it('ignores an invalid GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE and uses the system time zone', async () => {
    process.env.GOOGLE_CALENDAR_MCP_DEFAULT_TIMEZONE = 'Mars/Olympus_Mons';
    listGet.mockRejectedValue(apiError(403));
    metadataGet.mockRejectedValue(apiError(404));
    vi.spyOn(handler as any, 'getSystemTimeZone').mockReturnValue('America/Denver');
    await expect(handler.timezone()).resolves.toBe('America/Denver');
  });

  it('falls back to the system time zone with a warning when nothing provides one', async () => {
    listGet.mockRejectedValue(new Error('timeout of 3000ms exceeded'));
    metadataGet.mockRejectedValue(new Error('timeout of 3000ms exceeded'));
    vi.spyOn(handler as any, 'getSystemTimeZone').mockReturnValue('UTC');
    await expect(handler.timezone()).resolves.toBe('UTC');
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('Could not read time zone for calendar "cal-id" (timeout of 3000ms exceeded; timeout of 3000ms exceeded)'));
  });

  it('does not warn when the calendar simply has no time zone', async () => {
    listGet.mockResolvedValue({ data: {} });
    metadataGet.mockResolvedValue({ data: {} });
    vi.spyOn(handler as any, 'getSystemTimeZone').mockReturnValue('America/Denver');
    await expect(handler.timezone()).resolves.toBe('America/Denver');
    expect(stderr).not.toHaveBeenCalled();
  });

  it('skips the metadata lookup when the API surface has no calendars.get', async () => {
    vi.spyOn(handler as any, 'getCalendar').mockReturnValue({ calendarList: { get: listGet } });
    listGet.mockResolvedValue({ data: {} });
    vi.spyOn(handler as any, 'getSystemTimeZone').mockReturnValue('UTC');
    await expect(handler.timezone()).resolves.toBe('UTC');
    expect(stderr).not.toHaveBeenCalled();
  });
});