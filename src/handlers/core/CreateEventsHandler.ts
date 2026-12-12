import { randomUUID } from "node:crypto";
import { CallToolResult, McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";
import { OAuth2Client } from "google-auth-library";
import { GaxiosError } from 'gaxios';
import { CreateEventsInput } from "../../tools/registry.js";
import { BaseToolHandler } from "./BaseToolHandler.js";
import type { calendar_v3 } from 'googleapis';
import { createTimeObject, usesFallbackTimeZone } from "../../utils/datetime.js";
import { createStructuredResponse } from "../../utils/response-builder.js";
import { CreateEventsResponse, convertGoogleEventToStructured, StructuredEvent } from "../../types/structured-responses.js";

const mayExist = (eventId: string) =>
    `The event may still have been created. Look up event ID ${eventId} before retrying.`;

// Failures where the request never left this machine, so Google can't have saved anything.
const NEVER_SENT = new Set(['ECONNREFUSED', 'ENOTFOUND']);

/** An insert whose outcome is unknown: Google may have saved the event under this ID. */
class InsertOutcomeUnknown extends McpError {
    constructor(reason: string, readonly eventId: string) {
        super(ErrorCode.InternalError, reason);
    }
}

export class CreateEventsHandler extends BaseToolHandler {
    async runTool(args: any, accounts: Map<string, OAuth2Client>): Promise<CallToolResult> {
        const validArgs = args as CreateEventsInput;
        const sharedDefaults = {
            account: validArgs.account,
            calendarId: validArgs.calendarId,
            timeZone: validArgs.timeZone,
            sendUpdates: validArgs.sendUpdates,
        };

        // Pre-validate shared defaults: resolve account and calendar once before the loop
        const defaultAccount = sharedDefaults.account;
        const defaultCalendarId = sharedDefaults.calendarId ?? 'primary';

        // Fail fast: validate default account/OAuth before iterating
        const hasPerEventAccountOverrides = validArgs.events.some(e => e.account);
        if (!hasPerEventAccountOverrides) {
            // All events will use the shared account — validate it once upfront
            await this.getClientWithAutoSelection(defaultAccount, defaultCalendarId, accounts, 'write');
        }

        // Caches per unique (account, calendarId) pair
        const clientCache = new Map<string, { client: OAuth2Client; accountId: string; calendarId: string }>();
        const calendarCache = new Map<string, calendar_v3.Calendar>();
        const timezoneCache = new Map<string, string>();

        const created: StructuredEvent[] = [];
        const failed: Array<{ index: number; summary: string; error: string }> = [];

        // Circuit breaker: stop after 3 consecutive identical failures
        let consecutiveFailures = 0;
        let lastErrorMessage = '';
        const MAX_CONSECUTIVE_FAILURES = 3;

        // And after 3 consecutive events whose first insert got no reply. The repeat can save each
        // one, but each costs a full timeout, and a long batch would outlast the client's own.
        let consecutiveRepeats = 0;
        const MAX_CONSECUTIVE_REPEATS = 3;

        for (let i = 0; i < validArgs.events.length; i++) {
            const eventInput = validArgs.events[i];

            // Merge shared defaults with per-event overrides
            const account = eventInput.account ?? sharedDefaults.account;
            const calendarId = eventInput.calendarId ?? sharedDefaults.calendarId ?? 'primary';
            const timeZone = eventInput.timeZone ?? sharedDefaults.timeZone;
            const sendUpdates = eventInput.sendUpdates ?? sharedDefaults.sendUpdates;

            let neededRepeat = false;
            let skipReason: string | undefined;

            try {
                const cacheKey = `${account ?? ''}:${calendarId}`;

                // Cache getClientWithAutoSelection per unique (account, calendarId)
                let clientResult = clientCache.get(cacheKey);
                if (!clientResult) {
                    const result = await this.getClientWithAutoSelection(account, calendarId, accounts, 'write');
                    clientResult = { client: result.client, accountId: result.accountId, calendarId: result.calendarId };
                    clientCache.set(cacheKey, clientResult);
                }

                const { client: oauth2Client, accountId: selectedAccountId, calendarId: resolvedCalendarId } = clientResult;

                // Cache getCalendar per unique (account, calendarId) — avoids redundant credential file reads
                let calendar = calendarCache.get(cacheKey);
                if (!calendar) {
                    calendar = this.getCalendar(oauth2Client);
                    calendarCache.set(cacheKey, calendar);
                }

                // Cache getCalendarTimezone per unique (account, calendarId, strictness): a lenient
                // lookup may have fallen back to UTC, which a timezone-naive event must not reuse
                let tz = timeZone;
                if (!tz) {
                    const operation = usesFallbackTimeZone(eventInput.start) || usesFallbackTimeZone(eventInput.end)
                        ? 'write' : 'read';
                    const tzCacheKey = `${selectedAccountId}:${resolvedCalendarId}:${operation}`;
                    let cachedTz = timezoneCache.get(tzCacheKey);
                    if (!cachedTz) {
                        cachedTz = await this.getCalendarTimezone(oauth2Client, resolvedCalendarId, operation);
                        timezoneCache.set(tzCacheKey, cachedTz);
                    }
                    tz = cachedTz;
                }

                // A client-chosen ID lets insertEvent repeat an insert without creating a second copy
                const eventId = randomUUID().replaceAll('-', '');
                const requestBody: calendar_v3.Schema$Event = {
                    id: eventId,
                    summary: eventInput.summary,
                    description: eventInput.description,
                    start: createTimeObject(eventInput.start, tz),
                    end: createTimeObject(eventInput.end, tz),
                    attendees: eventInput.attendees,
                    location: eventInput.location,
                    colorId: eventInput.colorId,
                    reminders: eventInput.reminders,
                    recurrence: eventInput.recurrence,
                    transparency: eventInput.transparency,
                    visibility: eventInput.visibility,
                    guestsCanInviteOthers: eventInput.guestsCanInviteOthers,
                    guestsCanModify: eventInput.guestsCanModify,
                    guestsCanSeeOtherGuests: eventInput.guestsCanSeeOtherGuests,
                    anyoneCanAddSelf: eventInput.anyoneCanAddSelf,
                    conferenceData: eventInput.conferenceData,
                };

                const conferenceDataVersion = eventInput.conferenceData ? 1 : undefined;

                const { event, repeated } = await this.insertEvent(calendar, eventId, {
                    calendarId: resolvedCalendarId,
                    requestBody,
                    sendUpdates,
                    ...(conferenceDataVersion && { conferenceDataVersion }),
                });
                neededRepeat = repeated;

                if (!event) {
                    throw new Error('Failed to create event, no data returned');
                }

                created.push(
                    convertGoogleEventToStructured(event, resolvedCalendarId, selectedAccountId)
                );

                // Reset circuit breaker on success
                consecutiveFailures = 0;
                lastErrorMessage = '';
            } catch (error: unknown) {
                // An unknown outcome only follows a first attempt that got no reply
                if (error instanceof InsertOutcomeUnknown) neededRepeat = true;
                const errorMessage = this.formatGoogleApiError(error);

                failed.push({
                    index: i,
                    summary: eventInput.summary,
                    // Only this event was sent, so the warning stays out of the skip message below
                    error: error instanceof InsertOutcomeUnknown ? `${errorMessage} ${mayExist(error.eventId)}` : errorMessage,
                });

                // Circuit breaker: track consecutive identical failures
                if (errorMessage === lastErrorMessage) {
                    consecutiveFailures++;
                } else {
                    consecutiveFailures = 1;
                    lastErrorMessage = errorMessage;
                }

                if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
                    skipReason = lastErrorMessage;
                }
            }

            consecutiveRepeats = neededRepeat ? consecutiveRepeats + 1 : 0;
            if (!skipReason && consecutiveRepeats >= MAX_CONSECUTIVE_REPEATS) {
                skipReason = `Google did not reply to the first attempt for ${MAX_CONSECUTIVE_REPEATS} events in a row. This event was not sent.`;
            }

            if (skipReason && i < validArgs.events.length - 1) {
                // Fail remaining events with the reason the batch stopped
                for (let j = i + 1; j < validArgs.events.length; j++) {
                    failed.push({
                        index: j,
                        summary: validArgs.events[j].summary,
                        error: `Skipped: ${skipReason}`,
                    });
                }
                break;
            }
        }

        const response: CreateEventsResponse = {
            totalRequested: validArgs.events.length,
            totalCreated: created.length,
            totalFailed: failed.length,
            created,
            ...(failed.length > 0 && { failed }),
        };

        // When all events fail, signal error to the MCP client
        if (created.length === 0) {
            return {
                ...createStructuredResponse(response),
                isError: true,
            };
        }

        return createStructuredResponse(response);
    }

    /**
     * Inserts an event, repeating the insert once if the first attempt gets no reply.
     *
     * A timeout or dropped connection doesn't mean Google didn't save the event. Reporting it as
     * failed invites a retry that creates a second copy. The repeat carries the same event ID, so
     * if the first attempt was saved Google answers 409 and the saved event is returned instead.
     * `repeated` says whether the second attempt was needed.
     * Throws InsertOutcomeUnknown when it can't tell whether the event was saved.
     */
    private async insertEvent(
        calendar: calendar_v3.Calendar,
        eventId: string,
        params: calendar_v3.Params$Resource$Events$Insert
    ): Promise<{ event: calendar_v3.Schema$Event | null | undefined; repeated: boolean }> {
        try {
            return { event: (await calendar.events.insert(params)).data, repeated: false };
        } catch (error) {
            if (!this.gotNoReply(error)) throw error;
        }

        try {
            return { event: (await calendar.events.insert(params)).data, repeated: true };
        } catch (error) {
            if (this.gotNoReply(error)) {
                throw new InsertOutcomeUnknown(`No reply from Google after two attempts (${error.message}).`, eventId);
            }

            // Google answered the repeat. A 409 means the first attempt was saved. Any other error
            // leaves that open, so look the event up by its ID.
            const saved = await calendar.events
                .get({ calendarId: params.calendarId, eventId })
                .then(response => response.data, () => undefined);
            if (saved) return { event: saved, repeated: true };

            // Saved but unreadable: report what was sent.
            if (error instanceof GaxiosError && error.response?.status === 409) {
                return { event: params.requestBody, repeated: true };
            }

            // Not finding the event doesn't show it was never saved: the first request can still
            // arrive, and a read straight after a write may not see it yet.
            const reason = error instanceof Error ? error.message : String(error);
            throw new InsertOutcomeUnknown(`The first attempt got no reply and the second failed (${reason}).`, eventId);
        }
    }

    /** True when a request may have reached Google but no HTTP response came back. */
    private gotNoReply(error: unknown): error is GaxiosError {
        return error instanceof GaxiosError && !error.response && !NEVER_SENT.has(String(error.code));
    }
}
