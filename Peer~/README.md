# OddSockets Peer Links for Unity

Direct links between players in an OddSockets channel, for games that need a fast
connection between players (co-op, action, voice-adjacent data).

- Setup travels over your existing OddSockets connection; there is nothing else to host.
- Two lanes: unreliable (unordered, no retransmits) for positions, reliable (ordered) for events.
- A relay is used automatically when players cannot reach each other directly.
- Until the link is up, and whenever it drops, data still reaches that one player through OddSockets.
- Works with players on the OddSockets JS and Godot SDKs.

OddSockets - A division of Tyga.Cloud Ltd

## Requirements

- Unity 6000.0 or newer
- `com.oddsockets.unity` 1.2.0 or newer
- `com.unity.webrtc` 3.0.0 (pulled in automatically) on Windows, macOS, Linux, iOS and Android.
  WebGL builds use the browser's own WebRTC.

## Install

In `Window > Package Manager > + > Add package from git URL`, add both:
```
https://github.com/jyswee/oddsockets-unity-sdk.git#v1.2.0
https://github.com/jyswee/oddsockets-unity-sdk.git?path=/Peer~#v1.2.0
```

## Use

```csharp
using OddSockets.Unity;
using OddSockets.Unity.Peer;

// client: a connected OddSocketsClient (in shipped builds, use token auth - see the main README).
// Every player needs its own UserId. Both players subscribe to the channel first.
await client.Channel("squad-42").SubscribeAsync();

// Open a link (both players may do this at the same moment).
var link = await client.Peer().Open("squad-42", "player-2");

// A link the other player opens arrives here.
client.Peer().OnIncoming += incoming => { /* attach the same handlers */ };

link.OnPathChanged += path => Debug.Log("path: " + path); // Channel | Direct | Relay | Closed
link.OnUnreliable += bytes => { /* positions */ };
link.OnReliable += bytes => { /* events */ };

link.SendUnreliable(positionBytes);
link.SendReliable(eventBytes);
Debug.Log(link.RoundTripMs); // measured on the link itself, about once a second

link.Close();
```

- `new PeerOptions { RelayOnly = true }` as the third argument of `Open` connects only
  through a relay, so neither player sees the other's network address.
- Data on a link does not count as messages. Data sent while the path is `Channel`
  does, and each such message is limited to 16 KB.
- A link survives a reconnect of either player's OddSockets connection; a dropped
  link falls back to `Channel` and reconnects on its own.

## License

See [LICENSE.md](LICENSE.md).
