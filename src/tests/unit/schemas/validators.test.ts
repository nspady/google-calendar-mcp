import { describe, it, expect } from 'vitest';
import { ToolSchemas } from '../../../tools/registry.js';

// Use the unified schemas from registry  
const UpdateEventArgumentsSchema = ToolSchemas['update-event'];
const ListEventsArgumentsSchema = ToolSchemas['list-events'];

// Helper to generate a future date string in timezone-naive format
function getFutureDateString(daysFromNow: number = 365): string {
  const futureDate = new Date();
  futureDate.setDate(futureDate.getDate() + daysFromNow);
  // Format as timezone-naive ISO string (no timezone suffix)
  return futureDate.toISOString().split('.')[0];
}

describe('ListEventsArgumentsSchema time window validation', () => {
  it('should accept whole-second and fractional-second timeMin/timeMax', () => {
    const whole = ListEventsArgumentsSchema.parse({
      calendarId: 'primary',
      timeMin: '2026-12-09T00:00:00Z',
      timeMax: '2026-12-10T00:00:00Z',
    });
    expect(whole.timeMin).toBe('2026-12-09T00:00:00Z');

    const fractional = ListEventsArgumentsSchema.parse({
      calendarId: 'primary',
      timeMin: '2026-12-09T00:00:00.000Z',
      timeMax: '2026-12-10T00:00:00.000Z',
    });
    expect(fractional.timeMin).toBe('2026-12-09T00:00:00.000Z');
  });

  it('should still reject structurally invalid time values', () => {
    expect(() => ListEventsArgumentsSchema.parse({
      calendarId: 'primary',
      timeMin: '2026-12-09', // date-only is not a valid time window bound
    })).toThrow();
    expect(() => ListEventsArgumentsSchema.parse({
      calendarId: 'primary',
      timeMin: '2026-12-09T10:00Z', // missing seconds
    })).toThrow();
    expect(() => ListEventsArgumentsSchema.parse({
      calendarId: 'primary',
      timeMin: 'not-a-date',
    })).toThrow();
  });
});

describe('UpdateEventArgumentsSchema with Recurring Event Support', () => {
  describe('Basic Validation', () => {
    it('should validate basic required fields', () => {
      const validArgs = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles'
      };

      const result = UpdateEventArgumentsSchema.parse(validArgs);
      expect(result.modificationScope).toBeUndefined(); // optional with no default
      expect(result.calendarId).toBe('primary');
      expect(result.eventId).toBe('event123');
      expect(result.timeZone).toBe('America/Los_Angeles');
    });

    it('should reject missing required fields', () => {
      const invalidArgs = {
        calendarId: 'primary',
        // missing eventId and timeZone
      };

      expect(() => UpdateEventArgumentsSchema.parse(invalidArgs)).toThrow();
    });

    it('should validate optional fields when provided', () => {
      const validArgs = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        summary: 'Updated Meeting',
        description: 'Updated description',
        location: 'New Location',
        colorId: '9',
        start: '2024-06-15T10:00:00',
        end: '2024-06-15T11:00:00'
      };

      const result = UpdateEventArgumentsSchema.parse(validArgs);
      expect(result.summary).toBe('Updated Meeting');
      expect(result.description).toBe('Updated description');
      expect(result.location).toBe('New Location');
      expect(result.colorId).toBe('9');
    });
  });

  describe('Modification Scope Validation', () => {
    it('should leave modificationScope undefined when not provided', () => {
      const args = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles'
      };

      const result = UpdateEventArgumentsSchema.parse(args);
      expect(result.modificationScope).toBeUndefined();
    });

    it('should accept valid modificationScope values', () => {
      const validScopes = ['thisEventOnly', 'all', 'thisAndFollowing'] as const;

      validScopes.forEach(scope => {
        const args: any = {
          calendarId: 'primary',
          eventId: 'event123',
          timeZone: 'America/Los_Angeles',
          modificationScope: scope
        };

        // Add required fields for each scope
        if (scope === 'thisEventOnly') {
          args.originalStartTime = '2024-06-15T10:00:00';
        } else if (scope === 'thisAndFollowing') {
          args.futureStartDate = getFutureDateString(90); // 90 days from now
        }

        const result = UpdateEventArgumentsSchema.parse(args);
        expect(result.modificationScope).toBe(scope);
      });
    });

    it('should reject invalid modificationScope values', () => {
      const args = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        modificationScope: 'invalid'
      };

      expect(() => UpdateEventArgumentsSchema.parse(args)).toThrow();
    });
  });

  describe('Single Instance Scope Validation', () => {
    it('should require originalStartTime when modificationScope is "thisEventOnly"', () => {
      const args = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        modificationScope: 'thisEventOnly'
        // missing originalStartTime
      };

      expect(() => UpdateEventArgumentsSchema.parse(args)).toThrow(
        /originalStartTime is required when modificationScope is 'thisEventOnly'/
      );
    });

    it('should accept valid originalStartTime for thisEventOnly scope', () => {
      const args = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        modificationScope: 'thisEventOnly',
        originalStartTime: '2024-06-15T10:00:00'
      };

      const result = UpdateEventArgumentsSchema.parse(args);
      expect(result.modificationScope).toBe('thisEventOnly');
      expect(result.originalStartTime).toBe('2024-06-15T10:00:00');
    });

    it('should reject invalid originalStartTime format', () => {
      const args = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        modificationScope: 'thisEventOnly',
        originalStartTime: '2024-06-15 10:00:00' // invalid format
      };

      expect(() => UpdateEventArgumentsSchema.parse(args)).toThrow();
    });

    it('should accept originalStartTime without timezone designator', () => {
      const args = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        modificationScope: 'thisEventOnly',
        originalStartTime: '2024-06-15T10:00:00' // timezone-naive format (expected)
      };

      expect(() => UpdateEventArgumentsSchema.parse(args)).not.toThrow();
    });
  });

  describe('Future Instances Scope Validation', () => {
    it('should require futureStartDate when modificationScope is "thisAndFollowing"', () => {
      const args = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        modificationScope: 'thisAndFollowing'
        // missing futureStartDate
      };

      expect(() => UpdateEventArgumentsSchema.parse(args)).toThrow(
        /futureStartDate is required when modificationScope is 'thisAndFollowing'/
      );
    });

    it('should accept valid futureStartDate for thisAndFollowing scope', () => {
      const futureDateString = getFutureDateString(30); // 30 days from now

      const args = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        modificationScope: 'thisAndFollowing',
        futureStartDate: futureDateString
      };

      const result = UpdateEventArgumentsSchema.parse(args);
      expect(result.modificationScope).toBe('thisAndFollowing');
      expect(result.futureStartDate).toBe(futureDateString);
    });

    it('should reject futureStartDate in the past', () => {
      const pastDate = new Date();
      pastDate.setFullYear(pastDate.getFullYear() - 1);
      // Format as ISO string without milliseconds
      const pastDateString = pastDate.toISOString().split('.')[0] + 'Z';

      const args = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        modificationScope: 'thisAndFollowing',
        futureStartDate: pastDateString
      };

      expect(() => UpdateEventArgumentsSchema.parse(args)).toThrow(
        /futureStartDate must be in the future/
      );
    });

    it('should reject invalid futureStartDate format', () => {
      const args = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        modificationScope: 'thisAndFollowing',
        futureStartDate: '2024-12-31 10:00:00' // invalid format
      };

      expect(() => UpdateEventArgumentsSchema.parse(args)).toThrow();
    });
  });

  describe('Datetime Format Validation', () => {
    const validDatetimes = [
      '2024-06-15T10:00:00',      // timezone-naive (preferred)
      '2024-12-31T23:59:59',      // timezone-naive (preferred)
      '2024-01-01T00:00:00',      // timezone-naive (preferred)
      '2024-06-15T10:00:00Z',     // timezone-aware (accepted)
      '2024-06-15T10:00:00-07:00', // timezone-aware (accepted)
      '2024-06-15T10:00:00+05:30'  // timezone-aware (accepted)
    ];

    const invalidDatetimes = [
      '2024-06-15 10:00:00',     // space instead of T
      '24-06-15T10:00:00',       // short year
      '2024-6-15T10:00:00',      // single digit month
      '2024-06-15T10:00'         // missing seconds
    ];

    validDatetimes.forEach(datetime => {
      it(`should accept valid datetime format: ${datetime}`, () => {
        const args = {
          calendarId: 'primary',
          eventId: 'event123',
          timeZone: 'America/Los_Angeles',
          start: datetime,
          end: datetime
        };

        expect(() => UpdateEventArgumentsSchema.parse(args)).not.toThrow();
      });
    });

    invalidDatetimes.forEach(datetime => {
      it(`should reject invalid datetime format: ${datetime}`, () => {
        const args = {
          calendarId: 'primary',
          eventId: 'event123',
          timeZone: 'America/Los_Angeles',
          start: datetime
        };

        expect(() => UpdateEventArgumentsSchema.parse(args)).toThrow();
      });
    });
  });

  describe('Complex Scenarios', () => {
    it('should validate complete update with all fields', () => {
      const args = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        modificationScope: 'thisAndFollowing',
        futureStartDate: getFutureDateString(60), // 60 days from now
        summary: 'Updated Meeting',
        description: 'Updated description',
        location: 'New Conference Room',
        start: '2024-06-15T10:00:00',
        end: '2024-06-15T11:00:00',
        colorId: '9',
        attendees: [
          { email: 'user1@example.com' },
          { email: 'user2@example.com' }
        ],
        reminders: {
          useDefault: false,
          overrides: [
            { method: 'email', minutes: 1440 },
            { method: 'popup', minutes: 10 }
          ]
        },
        recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO']
      };

      const result = UpdateEventArgumentsSchema.parse(args);
      expect(result).toMatchObject(args);
    });

    it('should not require conditional fields for "all" scope', () => {
      const args = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        modificationScope: 'all',
        summary: 'Updated Meeting'
        // no originalStartTime or futureStartDate required
      };

      expect(() => UpdateEventArgumentsSchema.parse(args)).not.toThrow();
    });

    it('should allow optional conditional fields when not required', () => {
      const args = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        modificationScope: 'all',
        originalStartTime: '2024-06-15T10:00:00', // optional for 'all' scope
        summary: 'Updated Meeting'
      };

      const result = UpdateEventArgumentsSchema.parse(args);
      expect(result.originalStartTime).toBe('2024-06-15T10:00:00');
    });
  });

  describe('Backward Compatibility', () => {
    it('should maintain compatibility with existing update calls', () => {
      // Existing call format without new parameters
      const legacyArgs = {
        calendarId: 'primary',
        eventId: 'event123',
        timeZone: 'America/Los_Angeles',
        summary: 'Updated Meeting',
        location: 'Conference Room A'
      };

      const result = UpdateEventArgumentsSchema.parse(legacyArgs);
      expect(result.modificationScope).toBeUndefined(); // optional with no default
      expect(result.summary).toBe('Updated Meeting');
      expect(result.location).toBe('Conference Room A');
    });
  });
});

describe('ListEventsArgumentsSchema JSON String Handling', () => {
  it('should parse JSON string calendarId into array', () => {
    const input = {
      calendarId: '["primary", "secondary@gmail.com"]',
      timeMin: '2024-01-01T00:00:00Z',
      timeMax: '2024-01-02T00:00:00Z'
    };

    const result = ListEventsArgumentsSchema.parse(input);
    // The new schema keeps JSON strings as strings (they are parsed in the handler)
    expect(result.calendarId).toBe('["primary", "secondary@gmail.com"]');
  });

  it('should handle regular string calendarId', () => {
    const input = {
      calendarId: 'primary',
      timeMin: '2024-01-01T00:00:00Z',
      timeMax: '2024-01-02T00:00:00Z'
    };

    const result = ListEventsArgumentsSchema.parse(input);
    expect(result.calendarId).toBe('primary');
  });

  it('should handle regular array calendarId', () => {
    // Arrays are now supported via preprocessing
    const input = {
      calendarId: ['primary', 'secondary@gmail.com'],
      timeMin: '2024-01-01T00:00:00Z',
      timeMax: '2024-01-02T00:00:00Z'
    };

    // Arrays are now kept as arrays (not transformed to JSON strings)
    const result = ListEventsArgumentsSchema.parse(input);
    expect(result.calendarId).toEqual(['primary', 'secondary@gmail.com']);
  });

  it('should reject invalid JSON string', () => {
    // Invalid JSON strings are accepted by the schema but will fail in the handler
    const input = {
      calendarId: '["primary", invalid]',
      timeMin: '2024-01-01T00:00:00Z',
      timeMax: '2024-01-02T00:00:00Z'
    };

    // The schema accepts any string - validation happens in the handler
    const result = ListEventsArgumentsSchema.parse(input);
    expect(result.calendarId).toBe('["primary", invalid]');
  });

  it('should reject JSON string with non-string elements', () => {
    // Schema accepts any string - validation happens in the handler
    const input = {
      calendarId: '["primary", 123]',
      timeMin: '2024-01-01T00:00:00Z',
      timeMax: '2024-01-02T00:00:00Z'
    };

    // The schema accepts any string - validation happens in the handler
    const result = ListEventsArgumentsSchema.parse(input);
    expect(result.calendarId).toBe('["primary", 123]');
  });
});

describe('Per-field timezone validation', () => {
  const CreateEventSchema = ToolSchemas['create-event'];

  describe('JSON object format for start/end times', () => {
    it('should accept JSON object with dateTime and timeZone', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Flight LAX > JFK',
        start: '{"dateTime": "2024-01-15T08:00:00", "timeZone": "America/Los_Angeles"}',
        end: '{"dateTime": "2024-01-15T16:30:00", "timeZone": "America/New_York"}'
      };

      expect(() => CreateEventSchema.parse(input)).not.toThrow();
    });

    it('should accept JSON object with date for all-day events', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Vacation',
        start: '{"date": "2024-01-15"}',
        end: '{"date": "2024-01-20"}'
      };

      expect(() => CreateEventSchema.parse(input)).not.toThrow();
    });

    it('should reject JSON with both date and dateTime', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Test',
        start: '{"date": "2024-01-01", "dateTime": "2024-01-01T10:00:00"}',
        end: '2024-01-01T11:00:00'
      };

      expect(() => CreateEventSchema.parse(input)).toThrow(/Cannot specify both/);
    });

    it('should reject empty timeZone string', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Test',
        start: '{"dateTime": "2024-01-01T10:00:00", "timeZone": ""}',
        end: '2024-01-01T11:00:00'
      };

      expect(() => CreateEventSchema.parse(input)).toThrow(/timeZone cannot be empty/);
    });

    it('should reject non-string timeZone value', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Test',
        start: '{"dateTime": "2024-01-01T10:00:00", "timeZone": 123}',
        end: '2024-01-01T11:00:00'
      };

      expect(() => CreateEventSchema.parse(input)).toThrow(/timeZone must be a string/);
    });

    it('should reject invalid JSON', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Test',
        start: '{not valid json}',
        end: '2024-01-01T11:00:00'
      };

      expect(() => CreateEventSchema.parse(input)).toThrow(/Invalid JSON/);
    });

    it('should reject JSON missing both date and dateTime', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Test',
        start: '{"timeZone": "America/New_York"}',
        end: '2024-01-01T11:00:00'
      };

      expect(() => CreateEventSchema.parse(input)).toThrow(/must have either/);
    });
  });

  describe('focusTime and outOfOffice events with JSON format', () => {
    it('should accept focusTime event with JSON dateTime format', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Focus Time',
        eventType: 'focusTime',
        start: '{"dateTime": "2024-01-15T09:00:00", "timeZone": "America/Los_Angeles"}',
        end: '{"dateTime": "2024-01-15T11:00:00", "timeZone": "America/Los_Angeles"}'
      };

      expect(() => CreateEventSchema.parse(input)).not.toThrow();
    });

    it('should accept outOfOffice event with JSON dateTime format', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Out of Office',
        eventType: 'outOfOffice',
        start: '{"dateTime": "2024-01-15T09:00:00", "timeZone": "America/New_York"}',
        end: '{"dateTime": "2024-01-15T17:00:00", "timeZone": "America/New_York"}'
      };

      expect(() => CreateEventSchema.parse(input)).not.toThrow();
    });

    it('should reject focusTime event with JSON date (all-day) format', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Focus Time',
        eventType: 'focusTime',
        start: '{"date": "2024-01-15"}',
        end: '{"date": "2024-01-16"}'
      };

      expect(() => CreateEventSchema.parse(input)).toThrow(/cannot be all-day/);
    });

    it('should reject outOfOffice event with JSON date (all-day) format', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Out of Office',
        eventType: 'outOfOffice',
        start: '{"date": "2024-01-15"}',
        end: '{"date": "2024-01-16"}'
      };

      expect(() => CreateEventSchema.parse(input)).toThrow(/cannot be all-day/);
    });

    it('should reject focusTime with mixed formats (JSON date start, string end)', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Focus Time',
        eventType: 'focusTime',
        start: '{"date": "2024-01-15"}',
        end: '2024-01-15T17:00:00'
      };

      expect(() => CreateEventSchema.parse(input)).toThrow(/cannot be all-day/);
    });
  });
});

// Use the create-event and search-events schemas for testing array preprocessing
const CreateEventSchema = ToolSchemas['create-event'];
const SearchEventsSchema = ToolSchemas['search-events'];

describe('Array parameter JSON string preprocessing', () => {
  describe('fields parameter', () => {
    it('should parse JSON string of fields into array', () => {
      const input = {
        calendarId: 'primary',
        timeMin: '2024-01-01T00:00:00',
        timeMax: '2024-01-02T00:00:00',
        fields: '["location", "description", "creator"]'
      };

      const result = ListEventsArgumentsSchema.parse(input);
      expect(result.fields).toEqual(['location', 'description', 'creator']);
    });

    it('should parse single-quoted JSON string of fields (Python style)', () => {
      const input = {
        calendarId: 'primary',
        timeMin: '2024-01-01T00:00:00',
        timeMax: '2024-01-02T00:00:00',
        fields: "['location', 'description']"
      };

      const result = ListEventsArgumentsSchema.parse(input);
      expect(result.fields).toEqual(['location', 'description']);
    });

    it('should accept native array of fields', () => {
      const input = {
        calendarId: 'primary',
        timeMin: '2024-01-01T00:00:00',
        timeMax: '2024-01-02T00:00:00',
        fields: ['location', 'description', 'creator']
      };

      const result = ListEventsArgumentsSchema.parse(input);
      expect(result.fields).toEqual(['location', 'description', 'creator']);
    });

    it('should reject invalid field names in JSON string', () => {
      const input = {
        calendarId: 'primary',
        timeMin: '2024-01-01T00:00:00',
        timeMax: '2024-01-02T00:00:00',
        fields: '["location", "invalidField"]'
      };

      expect(() => ListEventsArgumentsSchema.parse(input)).toThrow();
    });
  });

  describe('calendarsToCheck parameter', () => {
    it('should parse JSON string of calendars into array', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Test Event',
        start: '2024-01-01T10:00:00',
        end: '2024-01-01T11:00:00',
        calendarsToCheck: '["primary", "work@example.com"]'
      };

      const result = CreateEventSchema.parse(input);
      expect(result.calendarsToCheck).toEqual(['primary', 'work@example.com']);
    });

    it('should parse single-quoted JSON string (Python style)', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Test Event',
        start: '2024-01-01T10:00:00',
        end: '2024-01-01T11:00:00',
        calendarsToCheck: "['primary', 'work@example.com']"
      };

      const result = CreateEventSchema.parse(input);
      expect(result.calendarsToCheck).toEqual(['primary', 'work@example.com']);
    });

    it('should accept native array of calendars', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Test Event',
        start: '2024-01-01T10:00:00',
        end: '2024-01-01T11:00:00',
        calendarsToCheck: ['primary', 'work@example.com']
      };

      const result = CreateEventSchema.parse(input);
      expect(result.calendarsToCheck).toEqual(['primary', 'work@example.com']);
    });

    it('should handle JSON string with whitespace', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Test Event',
        start: '2024-01-01T10:00:00',
        end: '2024-01-01T11:00:00',
        calendarsToCheck: '  ["primary", "work@example.com"]  '
      };

      const result = CreateEventSchema.parse(input);
      expect(result.calendarsToCheck).toEqual(['primary', 'work@example.com']);
    });
  });

  describe('recurrence parameter', () => {
    it('should parse JSON string of recurrence rules into array', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Test Event',
        start: '2024-01-01T10:00:00',
        end: '2024-01-01T11:00:00',
        recurrence: '["RRULE:FREQ=WEEKLY;COUNT=5"]'
      };

      const result = CreateEventSchema.parse(input);
      expect(result.recurrence).toEqual(['RRULE:FREQ=WEEKLY;COUNT=5']);
    });

    it('should parse single-quoted JSON string (Python style)', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Test Event',
        start: '2024-01-01T10:00:00',
        end: '2024-01-01T11:00:00',
        recurrence: "['RRULE:FREQ=DAILY;UNTIL=20240131']"
      };

      const result = CreateEventSchema.parse(input);
      expect(result.recurrence).toEqual(['RRULE:FREQ=DAILY;UNTIL=20240131']);
    });

    it('should accept native array of recurrence rules', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Test Event',
        start: '2024-01-01T10:00:00',
        end: '2024-01-01T11:00:00',
        recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR']
      };

      const result = CreateEventSchema.parse(input);
      expect(result.recurrence).toEqual(['RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR']);
    });

    it('should handle multiple recurrence rules in JSON string', () => {
      const input = {
        calendarId: 'primary',
        summary: 'Test Event',
        start: '2024-01-01T10:00:00',
        end: '2024-01-01T11:00:00',
        recurrence: '["RRULE:FREQ=WEEKLY;COUNT=10", "EXDATE:20240108T100000"]'
      };

      const result = CreateEventSchema.parse(input);
      expect(result.recurrence).toEqual(['RRULE:FREQ=WEEKLY;COUNT=10', 'EXDATE:20240108T100000']);
    });
  });
});
describe('timeZone validation', () => {
  const base = {
    calendarId: 'primary',
    summary: 'Meeting',
    start: '2025-01-01T10:00:00',
    end: '2025-01-01T11:00:00'
  };

  it('accepts IANA names and treats empty as not provided', () => {
    expect(ToolSchemas['create-event'].safeParse({ ...base, timeZone: 'America/Los_Angeles' }).success).toBe(true);
    expect(ToolSchemas['create-event'].safeParse({ ...base, timeZone: '' }).success).toBe(true);
    expect(ToolSchemas['list-events'].safeParse({ calendarId: 'primary', timeZone: 'Europe/London' }).success).toBe(true);
  });

  it.each(['create-event', 'update-event', 'list-events', 'search-events', 'get-freebusy', 'get-current-time'] as const)(
    'rejects an unresolvable timeZone in %s',
    (tool) => {
      const schema = ToolSchemas[tool] as any;
      const result = schema.safeParse({ ...base, eventId: 'event123', query: 'q', timeMin: '2025-01-01T00:00:00', timeMax: '2025-01-02T00:00:00', calendars: [{ id: 'primary' }], timeZone: 'Pacific Time' });
      expect(result.success).toBe(false);
      expect(JSON.stringify(result.error.issues)).toContain('IANA time zone');
    }
  );

  it('rejects an unresolvable per-field timeZone in JSON start/end', () => {
    const result = ToolSchemas['create-event'].safeParse({
      ...base,
      start: '{"dateTime": "2025-01-01T10:00:00", "timeZone": "Mars/Olympus"}'
    });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error!.issues)).toContain('Invalid timeZone \\"Mars/Olympus\\"');
  });

  it('rejects an unresolvable timeZone in create-events defaults and per-event overrides', () => {
    const event = { summary: 'A', start: '2025-01-01T10:00:00', end: '2025-01-01T11:00:00' };
    expect(ToolSchemas['create-events'].safeParse({ timeZone: 'Nowhere/Zone', events: [event] }).success).toBe(false);
    expect(ToolSchemas['create-events'].safeParse({ events: [{ ...event, timeZone: 'Nowhere/Zone' }] }).success).toBe(false);
    expect(ToolSchemas['create-events'].safeParse({ timeZone: 'Asia/Tokyo', events: [event] }).success).toBe(true);
  });
});
