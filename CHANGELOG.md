# Changelog

## [2.8.2](https://github.com/nspady/google-calendar-mcp/compare/v2.8.1...v2.8.2) (2026-12-12)


### Bug Fixes

* **create-events:** keep the outcome open when the repeat fails ([2786538](https://github.com/nspady/google-calendar-mcp/commit/2786538a4cf64cf66070fab04ede8d5c0db8a2c5))
* **create-events:** stop reporting saved events as failed after a lost reply ([5265434](https://github.com/nspady/google-calendar-mcp/commit/52654341ed1a48c235562f61a8d17982bf2bc175))
* **create-events:** stop reporting saved events as failed after a lost reply ([c34747e](https://github.com/nspady/google-calendar-mcp/commit/c34747e11c145d5574d268b623f2aeb456bb901b))
* **create-events:** treat a missed lookup as unknown, not as never saved ([a87cc7e](https://github.com/nspady/google-calendar-mcp/commit/a87cc7e9a9e2088cdb7daf5b8cca3712bb1b0a3d))
* keep clearCache() from being undone by an older calendar request ([f72c2c8](https://github.com/nspady/google-calendar-mcp/commit/f72c2c87ae34f6a556a24d6f02e52217b5daa2fc))
* keep clearCache() from being undone by an older calendar request ([e41d219](https://github.com/nspady/google-calendar-mcp/commit/e41d2196484e5cebe6c449c9f9c45c33cc2e1b0a))

## [2.8.1](https://github.com/nspady/google-calendar-mcp/compare/v2.8.0...v2.8.1) (2026-10-28)


### Bug Fixes

* **deps:** update vulnerable dependencies ([7731068](https://github.com/nspady/google-calendar-mcp/commit/7731068e6dc30e72c0c8ac169a780afc4f4d41df))
* **http:** stop returning internal error details from account endpoints ([0e5a8bf](https://github.com/nspady/google-calendar-mcp/commit/0e5a8bf129a6134ed37edb2fc164881e0272e27f))
* read files directly instead of checking access first ([7edf6b5](https://github.com/nspady/google-calendar-mcp/commit/7edf6b51d2d4960f24d503b2c785e0e457c5fbcf))
* resolve security and code quality alerts ([d9289c8](https://github.com/nspady/google-calendar-mcp/commit/d9289c8bfbcf876bd227809b03d79c539ff2420b))

## [2.8.0](https://github.com/nspady/google-calendar-mcp/compare/v2.7.0...v2.8.0) (2026-10-13)


### Features

* **auth:** support GOOGLE_OAUTH_REDIRECT_BASE for remote/tunneled auth ([f7f379a](https://github.com/nspady/google-calendar-mcp/commit/f7f379a5971fafbc79432abdc4b62412a04e3ffa))
* **auth:** support GOOGLE_OAUTH_REDIRECT_BASE for remote/tunneled auth ([4d37c2b](https://github.com/nspady/google-calendar-mcp/commit/4d37c2b229fe067d081c9d84906e006fee956d2a))
* GOOGLE_CALENDAR_API_BASE_URL sends Calendar API calls to a base URL of your own ([22dc618](https://github.com/nspady/google-calendar-mcp/commit/22dc618cba7bf67f55a9229051101e6efa2b750a))
* GOOGLE_CALENDAR_API_BASE_URL sends Calendar API calls to a base URL of your own ([743f1a2](https://github.com/nspady/google-calendar-mcp/commit/743f1a22f318cdbdd1e413c3bdc722e05597abdd))
* support Google Calendar event labels (eventLabelId) ([#217](https://github.com/nspady/google-calendar-mcp/issues/217)) ([174990a](https://github.com/nspady/google-calendar-mcp/commit/174990a30fb0d1f28cf0396cf3450c2e056ba588))


### Bug Fixes

* address review on GOOGLE_CALENDAR_API_BASE_URL ([1243709](https://github.com/nspady/google-calendar-mcp/commit/1243709bf656f8fdc38ba91ca4cebf12f3c0b7a1))
* **auth:** validate GOOGLE_OAUTH_REDIRECT_BASE in AppConfig; pin the port when it is set ([c807342](https://github.com/nspady/google-calendar-mcp/commit/c8073423e6f4347aab43e2db5921bed24e51adcb))
* **http:** use fixed OAuth callback with single-use state and PKCE ([#215](https://github.com/nspady/google-calendar-mcp/issues/215)) ([24c79a6](https://github.com/nspady/google-calendar-mcp/commit/24c79a69963bd09bee618415f82f296b2291f383))

## [2.7.0](https://github.com/nspady/google-calendar-mcp/compare/v2.6.3...v2.7.0) (2026-09-28)


### Features

* **auth:** service account authentication (works with personal [@gmail](https://github.com/gmail).com calendars) ([#192](https://github.com/nspady/google-calendar-mcp/issues/192)) ([84583fc](https://github.com/nspady/google-calendar-mcp/commit/84583fc355407497a5bf8bb63b8a6add2b808df6))
* **auth:** support OAuth credentials in `web` (Web application) format ([830b5df](https://github.com/nspady/google-calendar-mcp/commit/830b5df1579591549ef81abece7f594bb2fcce1e))


### Bug Fixes

* **auth:** recognize web-format credentials in service account detection; document web client redirect URIs ([0215a42](https://github.com/nspady/google-calendar-mcp/commit/0215a42ed24812cd1f6bc477e51d517420ffda60))
* keep explicit OAuth credentials from falling back to a service account; ignore PORT in stdio mode ([#211](https://github.com/nspady/google-calendar-mcp/issues/211)) ([e0d05b7](https://github.com/nspady/google-calendar-mcp/commit/e0d05b77f4947913faec96fc647a7218c2423a42))
* repo hardening (CI test gate, central config, silent-failure and token fixes) ([#200](https://github.com/nspady/google-calendar-mcp/issues/200)) ([72afe99](https://github.com/nspady/google-calendar-mcp/commit/72afe99462b77cf6a53148bbbab15a7e8ff39363))

## [2.6.3](https://github.com/nspady/google-calendar-mcp/compare/v2.6.2...v2.6.3) (2026-09-02)


### Bug Fixes

* **http:** address review feedback on per-session transport ([c7fcf14](https://github.com/nspady/google-calendar-mcp/commit/c7fcf14336372cd06eaa96416ddc58ee3e04f7b8))
* **http:** harden session transport handling ([d71467b](https://github.com/nspady/google-calendar-mcp/commit/d71467b394ce3dc5aff9b70ed10e6188831414fc))
* **http:** harden session transport handling ([c3255b4](https://github.com/nspady/google-calendar-mcp/commit/c3255b40891002c7436935201dcc8343200573b6))
* **http:** per-session StreamableHTTP transports ([985cffd](https://github.com/nspady/google-calendar-mcp/commit/985cffd092403a5ef30d3c331fd6edc4b36626bb))
* **http:** use per-session StreamableHTTP transports ([7c393dc](https://github.com/nspady/google-calendar-mcp/commit/7c393dce68c2db76eb1b8714c0bb9d76a8c452af))
* **review:** close init transport whose handshake never commits a session ([023a8d2](https://github.com/nspady/google-calendar-mcp/commit/023a8d28e31e1e8986ae6aef5b672a9e19b02d91))

## [2.6.2](https://github.com/nspady/google-calendar-mcp/compare/v2.6.1...v2.6.2) (2026-06-01)


### Bug Fixes

* replace z.string().email() with RE2-safe regex ([#184](https://github.com/nspady/google-calendar-mcp/issues/184)) ([0c5bf49](https://github.com/nspady/google-calendar-mcp/commit/0c5bf490da97afb534bfd823414221d25efcc524))

## [2.6.1](https://github.com/nspady/google-calendar-mcp/compare/v2.6.0...v2.6.1) (2026-03-02)


### Bug Fixes

* **ci:** remove registry-url so npm OIDC handles auth ([385fd02](https://github.com/nspady/google-calendar-mcp/commit/385fd02875555aeceb9cb94a259b6d2a96493174))
* **ci:** upgrade npm to 11.5.1+ for OIDC trusted publishing ([934b5b5](https://github.com/nspady/google-calendar-mcp/commit/934b5b58b47a615abe968517adc9df0f25daf633))

## [2.6.0](https://github.com/nspady/google-calendar-mcp/compare/v2.5.0...v2.6.0) (2026-02-28)


### Features

* add PKCE and state parameter validation for OAuth security ([#173](https://github.com/nspady/google-calendar-mcp/issues/173)) ([c688a5c](https://github.com/nspady/google-calendar-mcp/commit/c688a5caa87222924e2b7d34fd6512e610daef25))

## [2.5.0](https://github.com/nspady/google-calendar-mcp/compare/v2.4.1...v2.5.0) (2026-02-28)


### Features

* add create-events bulk tool for batch event creation ([#169](https://github.com/nspady/google-calendar-mcp/issues/169)) ([fa7ab34](https://github.com/nspady/google-calendar-mcp/commit/fa7ab34daaec48ed953b16bb4ebe53d5ca912b36))
* per-field timezone support for start/end times ([#171](https://github.com/nspady/google-calendar-mcp/issues/171)) ([6394e36](https://github.com/nspady/google-calendar-mcp/commit/6394e36bb66cc85c8ab301c0e76995e962412a0c))


### Bug Fixes

* clean up create-events handler error handling and caching ([f4265c9](https://github.com/nspady/google-calendar-mcp/commit/f4265c980094dcc82abf633ec20ea0ac5de9d28e))
* detect recurring event instances via recurringEventId ([#164](https://github.com/nspady/google-calendar-mcp/issues/164)) ([a26140c](https://github.com/nspady/google-calendar-mcp/commit/a26140ce19b93d08dbbada70e768bd9ba8fa9463))

## [2.4.1](https://github.com/nspady/google-calendar-mcp/compare/v2.4.0...v2.4.1) (2026-01-18)


### Bug Fixes

* add gaxios as direct dependency ([00a0755](https://github.com/nspady/google-calendar-mcp/commit/00a0755fd29cf4070a4534917d36c2860da695fa))

## [2.4.0](https://github.com/nspady/google-calendar-mcp/compare/v2.3.1...v2.4.0) (2026-01-18)


### Features

* add dayOfWeek to get-current-time response ([#159](https://github.com/nspady/google-calendar-mcp/issues/159)) ([cf588b8](https://github.com/nspady/google-calendar-mcp/commit/cf588b8f77cf3754a84e2d2d98e5d1c7999c15a6))
* add startDayOfWeek and endDayOfWeek to StructuredEvent ([#157](https://github.com/nspady/google-calendar-mcp/issues/157)) ([49342fc](https://github.com/nspady/google-calendar-mcp/commit/49342fccc5f01423b942d7af0663fa39e2f9fa3e))
* add tool description token analysis for PRs ([ee56e8c](https://github.com/nspady/google-calendar-mcp/commit/ee56e8cbcc198f1de70fc2a0782ddbfab06af916))

## [2.3.1](https://github.com/nspady/google-calendar-mcp/compare/v2.3.0...v2.3.1) (2026-01-07)


### Features

* consolidate event types into create-event tool ([#151](https://github.com/nspady/google-calendar-mcp/issues/151)) ([7bbacf8](https://github.com/nspady/google-calendar-mcp/commit/7bbacf8f7dd4a5a9e3a4f0f6c38917401c49d0af))

## [2.3.0](https://github.com/nspady/google-calendar-mcp/compare/v2.2.0...v2.3.0) (2026-01-06)


### Features

* Add Focus Time, Out of Office, and Working Location event types ([#144](https://github.com/nspady/google-calendar-mcp/issues/144)) ([ee5f870](https://github.com/nspady/google-calendar-mcp/commit/ee5f870830d0c9f10b01d3624ebd2c24764bf928))
* add tool filtering via --enable-tools flag ([#149](https://github.com/nspady/google-calendar-mcp/issues/149)) ([7cdba06](https://github.com/nspady/google-calendar-mcp/commit/7cdba06a0339d37d6f3616d7a984039ffadc8e88))


### Bug Fixes

* **update-event:** preserve attendee responseStatus when updating attendees ([#148](https://github.com/nspady/google-calendar-mcp/issues/148)) ([48d5f3f](https://github.com/nspady/google-calendar-mcp/commit/48d5f3f28b563cc8b83d2a64a9ecb6fa59111761))

## [2.2.0](https://github.com/nspady/google-calendar-mcp/compare/v2.1.0...v2.2.0) (2025-12-07)


### Features

* add manage-accounts tool for in-chat account management ([#139](https://github.com/nspady/google-calendar-mcp/issues/139)) ([9d938b0](https://github.com/nspady/google-calendar-mcp/commit/9d938b0856ad0e4c74a60bd50de22a367ced8630))
* support account-id in auth CLI command ([#137](https://github.com/nspady/google-calendar-mcp/issues/137)) ([cbdf2db](https://github.com/nspady/google-calendar-mcp/commit/cbdf2dbd13e8ad758b54281ba6248d0c0bf26165))

## [2.1.0](https://github.com/nspady/google-calendar-mcp/compare/v2.0.7...v2.1.0) (2025-12-06)


### Features

* Multi-account support with smart calendar routing and security hardening ([#132](https://github.com/nspady/google-calendar-mcp/issues/132)) ([11fff7f](https://github.com/nspady/google-calendar-mcp/commit/11fff7f9206150f612c75fafca82c75dbff8268a))
* respond-to-event tool with multi-account support ([#136](https://github.com/nspady/google-calendar-mcp/issues/136)) ([7ccfae4](https://github.com/nspady/google-calendar-mcp/commit/7ccfae44be387d8f484a731a7ecd622490a424e2))


### Bug Fixes

* handle "primary" calendar alias for single-account mode ([b3949d2](https://github.com/nspady/google-calendar-mcp/commit/b3949d2b0a1402f210332d61d53d35afc0168c1f))
* prevent origin bypass via subdomain in HTTP transport ([f8cacd6](https://github.com/nspady/google-calendar-mcp/commit/f8cacd68d5509eb1872e6ebcf23723e672934ef4))

## [Unreleased]

### Added
- **Multi-account support**: Connect and manage multiple Google accounts simultaneously
  - Query events across all accounts with automatic result merging
  - Permission-based account auto-selection for write operations
  - Case-insensitive account nicknames and calendar name resolution
- **`manage-accounts` tool**: Add, list, and remove Google accounts directly from chat - no terminal or browser needed
- **Account management UI**: Web-based interface at `/accounts` endpoint (HTTP mode)
- **CalendarRegistry service**: Centralized calendar discovery with caching and deduplication

### Changed
- All tools now accept optional `account` parameter for explicit account selection
- Read operations (list-events, list-calendars, get-freebusy) query all accounts when `account` is omitted
- Write operations auto-select account with appropriate calendar permissions
- Token storage format now supports multiple accounts (automatic migration from single-account format)

### Fixed
- Race conditions in token refresh and cache operations
- HTTP transport security hardening (origin validation, input sanitization)

### Backwards Compatibility
- Fully backwards compatible: existing single-account setups work unchanged
- Automatic token migration on first load (no manual intervention required)
- All new parameters are optional with sensible defaults

## [2.0.7](https://github.com/nspady/google-calendar-mcp/compare/v2.0.6...v2.0.7) (2025-11-05)


### Bug Fixes

* add reminders and recurrence to default event fields ([#128](https://github.com/nspady/google-calendar-mcp/issues/128)) ([#130](https://github.com/nspady/google-calendar-mcp/issues/130)) ([5b32b9b](https://github.com/nspady/google-calendar-mcp/commit/5b32b9b6f30866c9382bbbea578c457a06ac6d3f))
* return currentTime in requested timezone, not UTC ([#127](https://github.com/nspady/google-calendar-mcp/issues/127)) ([63f7aed](https://github.com/nspady/google-calendar-mcp/commit/63f7aed9f7725c90de858e1b75fa9a59d6f3c77f))

## [2.0.6](https://github.com/nspady/google-calendar-mcp/compare/v2.0.5...v2.0.6) (2025-10-22)


### Bug Fixes

* support converting between timed and all-day events in update-event ([#119](https://github.com/nspady/google-calendar-mcp/issues/119)) ([407e4c8](https://github.com/nspady/google-calendar-mcp/commit/407e4c89753932e13f9ccd55800999b4b12288be))

## [2.0.5](https://github.com/nspady/google-calendar-mcp/compare/v2.0.4...v2.0.5) (2025-10-19)


### Bug Fixes

* **list-events:** support native arrays for Python MCP clients ([#95](https://github.com/nspady/google-calendar-mcp/issues/95)) ([#116](https://github.com/nspady/google-calendar-mcp/issues/116)) ([0e91c23](https://github.com/nspady/google-calendar-mcp/commit/0e91c23c9ae9db0c0ff863cd9019f6212544f62a))

## [2.0.4](https://github.com/nspady/google-calendar-mcp/compare/v2.0.3...v2.0.4) (2025-10-15)


### Bug Fixes

* resolve macOS installation error and improve publish workflow ([ec13f39](https://github.com/nspady/google-calendar-mcp/commit/ec13f397652a864cccd003f05ddd03d4e046316f)), closes [#113](https://github.com/nspady/google-calendar-mcp/issues/113)

## [2.0.3](https://github.com/nspady/google-calendar-mcp/compare/v2.0.2...v2.0.3) (2025-10-15)


### Bug Fixes

* move esbuild to devDependencies and fix publish workflow ([3900358](https://github.com/nspady/google-calendar-mcp/commit/39003589278dbab95c85f27af012293405f34f74)), closes [#113](https://github.com/nspady/google-calendar-mcp/issues/113)

## [2.0.2](https://github.com/nspady/google-calendar-mcp/compare/v2.0.1...v2.0.2) (2025-10-14)


### Bug Fixes

* **auth:** improve port availability error message ([9205fd7](https://github.com/nspady/google-calendar-mcp/commit/9205fd75445702d9e49520e4183c96a93078ea46)), closes [#110](https://github.com/nspady/google-calendar-mcp/issues/110)

## [2.0.1](https://github.com/nspady/google-calendar-mcp/compare/v2.0.0...v2.0.1) (2025-10-13)


### Bug Fixes

* auto-resolve calendar names and summaryOverride to IDs (closes [#104](https://github.com/nspady/google-calendar-mcp/issues/104)) ([#105](https://github.com/nspady/google-calendar-mcp/issues/105)) ([d10225c](https://github.com/nspady/google-calendar-mcp/commit/d10225ca767a0641fef118cf3d56869bf66e2421))
* Resolve rollup optional dependency issue in CI ([#102](https://github.com/nspady/google-calendar-mcp/issues/102)) ([0bc39bd](https://github.com/nspady/google-calendar-mcp/commit/0bc39bd54fdb57828b033153974e1a93e2b38737))
* Support single-quoted JSON arrays in list-events calendarId ([d2af7cf](https://github.com/nspady/google-calendar-mcp/commit/d2af7cf99e3d090bceb388cbf10f7f9649100e3c))
* update publish workflow to use release-please ([47addc9](https://github.com/nspady/google-calendar-mcp/commit/47addc95cc04e552017afd7523638795bf9f9090))

## [2.0.2](https://github.com/nspady/google-calendar-mcp/compare/v2.0.1...v2.0.2) (2025-10-13)

### Bug Fixes

* auto-resolve calendar names and summaryOverride to IDs (closes [#104](https://github.com/nspady/google-calendar-mcp/issues/104)) ([#105](https://github.com/nspady/google-calendar-mcp/issues/105)) ([d10225c](https://github.com/nspady/google-calendar-mcp/commit/d10225ca767a0641fef118cf3d56869bf66e2421))
* update publish workflow to use release-please ([47addc9](https://github.com/nspady/google-calendar-mcp/commit/47addc95cc04e552017afd7523638795bf9f9090))

## [2.0.1](https://github.com/nspady/google-calendar-mcp/compare/v2.0.0...v2.0.1) (2025-10-11)

### Bug Fixes

* Resolve rollup optional dependency issue in CI ([#102](https://github.com/nspady/google-calendar-mcp/issues/102)) ([0bc39bd](https://github.com/nspady/google-calendar-mcp/commit/0bc39bd54fdb57828b033153974e1a93e2b38737))
* Support single-quoted JSON arrays in list-events calendarId ([d2af7cf](https://github.com/nspady/google-calendar-mcp/commit/d2af7cf99e3d090bceb388cbf10f7f9649100e3c))
