# Changelog

All notable changes to the OddSockets Realtime Unity SDK are documented here.
This project adheres to [Semantic Versioning](https://semver.org).

## [1.2.2] - 2026-12-08

### Fixed
- A publish the server refuses (for example over the per-minute message limit) now fails
  at once with `OddSocketsRequestRefusedException` (`Code`, `LimitType`,
  `RetryAfterSeconds`) instead of waiting 10 seconds and throwing "Publish timeout".
  Only a refusal of that channel's publish fails it.
- `PublishAsync` no longer leaves an `OnError` handler behind on every call.

## [1.2.1] - 2026-12-08

### Fixed
- Token refresh on day-first device cultures (for example en-GB). A game that read the
  token's expiry through `JObject` got a month-first date string, which those cultures
  read with day and month swapped: the token looked expired and the client refreshed it
  over and over. The client now times its refresh from the token's own `exp`, and reads
  `ExpiresAt` the same way on every culture.
- A token refresh never runs sooner than 5 seconds after the previous one, even for a
  token that already looks expired.
- Peer links: `Open` now throws when this platform cannot run a link (for example a
  WebRTC plugin that fails to load), instead of returning a link that stays on the
  channel with no visible error. The failed link is closed, so a later `Open` can retry.
  A new `PeerLink.StartError` holds the reason for incoming links.

## [1.2.0] - 2026-12-05

### Added
- Peer links: a separate package, `com.oddsockets.unity.peer` (same repository, `?path=/Peer~`).
  `client.Peer().Open(channel, userId)` opens a direct link to another player in a channel:
  an unreliable lane for positions, a reliable lane for events, a relay when no direct path
  forms, and delivery through OddSockets until the link is up. Works with players on the
  OddSockets JS and Godot SDKs. Native platforms use Unity's WebRTC package; WebGL uses the
  browser's own WebRTC.
- `OddSocketsClient.EmitWithAckAsync` (emit and wait for the worker's answer) and
  `OddSocketsClient.ConnectionId`.

### Fixed
- Includes the 1.1.1 WebGL fix: reconnects, token refresh and request timeouts complete on WebGL.

## [1.1.1] - 2026-12-05

### Fixed
- WebGL builds never reconnected after a dropped connection, never refreshed a token
  before it expired, and no request ever timed out: on WebGL there are no worker threads,
  so the timers these waits relied on never fired. Every wait now completes on WebGL too.

## [1.1.0] - Unreleased

A dropped connection now comes back with its subscriptions, and a message says who sent it.

### Added
- `OddSocketsClient.OnReconnected`. Raised after `OnConnected` when the client had been
  connected before and every subscribed channel has been subscribed again. Republish
  anything other clients need from you (state, status) here.
- Messages carry `Id` and `Publisher` (`Publisher.UserId`), live and from `GetHistoryAsync`.

### Fixed
- `Sender` was always null on live messages and in history. It is now the publishing
  user's id.
- A connection lost on the transport's own thread never came back: every reconnect
  attempt failed with "Create can only be called from the main thread". Connection loss
  is now handled on the main thread.
- After a reconnect the client reported its channels as subscribed but received nothing
  and was missing from presence. Subscribed channels are now subscribed again on the new
  connection before `OnConnected` is raised. A channel that cannot be restored is marked
  unsubscribed and reported through `OnError`.
- A reconnect could leave the previous connection alive next to the new one. The client
  is now the only thing that reconnects, and the previous connection is closed first.
- `client.On("message", ...)` (and the other built-in event names: `subscribed`,
  `unsubscribed`, `published`, `presence`, `presence_change`, `history`) replaced the
  SDK's own handling, so channel callbacks stopped; `client.Off(...)` then stopped both.
  Custom listeners on those names now run alongside the channel callbacks, and removing
  one leaves the channel callbacks in place.
- Two callers subscribing to the same channel at the same moment: the second
  `SubscribeAsync` returned at once, before the channel was joined, and reported success
  even when the subscribe then failed. Every caller now gets control back only once the
  channel is joined, and a subscribe that fails, fails for every caller waiting on it.
- Each `SubscribeAsync` left one listener behind on the client's `OnError` event. It is
  now removed whichever way the subscribe ends.

### Notes
- A channel's local presence list is cleared when its subscription is restored and is
  filled again by the roster the service sends straight after, so it can be empty for a
  moment inside `OnReconnected`. Use the channel's `OnPresence` event or
  `GetPresenceAsync()` rather than reading `PresenceMap` in that handler.
- No API was removed or renamed.

## [1.0.4] - 2026-10-23

Metadata and docs only - no code changes.

- Removed a transport-implementation name from the package keywords and from two
  README sentences; the dependency is unchanged and still bundled. Third-party
  attribution continues to live in `Third Party Notices.md`, as the MIT licence
  requires.

## [1.0.3] - 2026-10-05

This tag exists primarily so the keyless token path is fetchable again: the
previously pinnable commit (`37e72a64`, v1.0.1-era) was removed in a history
rewrite, and v1.0.2 was published before these notes called the keyless API
out explicitly. Pin `#v1.0.3`.

### Added
- Keyless authentication: `OddSocketsUnityConfig.TokenProvider` and the
  `OddSocketsToken` type. A game exchanges its own player JWT for a short-lived
  realtime token at the OddSockets front door, so App Store / shipping builds
  carry no API key. The client auto-refreshes the token before expiry.
- `OddSocketsUnityConfig.ManagerUrl` so a build can be pointed at a self-hosted or staging
  manager. It falls back to the `ODDSOCKETS_MANAGER_URL` environment variable and then to
  the public endpoint, and must be an absolute `http://` or `https://` URL.

### Fixed
- Manager discovery no longer ignores the configured manager and return the public endpoint
  unconditionally. A configured manager is now used verbatim, and if it is unreachable the
  connection fails with the underlying error instead of silently connecting to production.

### Changed
- `ManagerDiscovery.TestConnectivityAsync` is replaced by `VerifyConnectivityAsync`, which
  throws when the manager cannot be reached instead of returning a `bool` that a caller can
  ignore and read as success.
- `ManagerDiscovery.DiscoverManagerUrlAsync`, `DiscoverManagerUrl` and `GetManagerInfoAsync`
  now take the configured manager URL as an argument.

## [1.0.2] - 2026-09-05

### Changed
- The OddSockets runtime now ships as a precompiled, obfuscated managed plugin
  (`Runtime/OddSockets.Unity.dll`) instead of source. The public API, Inspector-serialized
  fields, and wire protocol are unchanged; internal members are renamed and string literals
  are encrypted. `ThirdParty/SocketIOUnity` and the `com.unity.nuget.newtonsoft-json`
  dependency are unchanged and continue to resolve the plugin's assembly references by name.

## [1.0.1] - 2026-07-27

### Fixed
- Channel and enhanced-feature callbacks now fire on Unity's main thread. Previously they
  ran on the SocketIOUnity background receive thread, so any Unity API call inside a handler
  (GameObject/Component access) threw `UnityException: ... can only be called from the main
  thread`. Handlers are now marshaled through a queue drained in `Update()`. (BUG-2026-0723-0007)
- Exceptions thrown inside a subscriber callback are now caught and logged with event context
  via `Debug.LogException`, instead of being silently swallowed. (BUG-2026-0723-0008)

## [1.0.0] - 2026-07-22

Initial public release.

### Added
- Core realtime client (`OddSocketsClient`) with automatic manager discovery and worker assignment.
- Channel pub/sub (`OddSocketsChannel`): subscribe, publish, presence, and message history.
- Enhanced-feature surface (`client.Enhanced`) covering reactions, threads, message editing,
  read receipts, presence and custom status, typing indicators, file uploads, direct messages,
  notifications, and channel management.
- Raw event API: `client.On(event, handler)` and `client.EmitAsync(event, payload)` for any
  worker event, with reconnect-safe listener re-binding.
- Samples: Basic Usage and Two-Client Round Trip.
- UPM package layout with automatic Newtonsoft Json dependency resolution.
