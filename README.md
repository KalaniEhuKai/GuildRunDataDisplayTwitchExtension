# GuildRunDataDisplayTwitchExtension

An interactive **Video Overlay extension** for Twitch streams that displays live Guild Run game data (Act, Floor, Relics, Party Deaths, and Challenge Progress). Uses the **Twitch Local Game Data Bridge** to access live stream data.

> [!NOTE]
> **Third-Party & Unofficial Project Disclaimer**:
> This software is an independent, third-party open-source project created by community members. It is **not** affiliated with, endorsed by, sponsored by, or officially associated with Guild Run, Twitch Interactive, Cloudflare, Supabase, or any game developers or publishers. All game titles, trademarks, and logos belong to their respective owners.

---

## Infrastructure Architecture

The Twitch Extension operates on a high-availability, zero-latency hybrid infrastructure stack:

```mermaid
flowchart TD
    subgraph Browser Overlay [Twitch Extension Overlay]
        A["overlay.js Controller"] --> B["JavaScript RAM Memory (GUILD_RUN_DATABASE)"]
        A --> C["localStorage Cache (guild_run_db_cache)"]
    end

    subgraph CDN & Remote Database Sync [Global Edge CDN]
        D["jsDelivr CDN (GitHub Repo)"] -->|50-byte Check| E["version.json"]
        D -->|Hot-Reload Payload| F["guildrundatabase.json"]
        A -->|Async Non-Blocking Fetch| D
    end

    subgraph Backend Bridge Infrastructure [Live RAM Bridge]
        G["Supabase Edge Functions"] -->|Primary Bridge API| A
        H["Cloudflare Workers"] -->|Serverless Proxy Bridge| A
    end
```

### Infrastructure Components

1. **Supabase Edge Functions (Primary Backend Bridge API)**:
   - Endpoint: `https://xikiyonkixttbmdagehh.supabase.co/functions/v1/bridge`
   - Role: Handles database queries, streamer authentication, and live run state bridges.

2. **Cloudflare Workers (Serverless Proxy Bridge)**:
   - Endpoint: `https://twitch-local-game-data-bridge.kalani-ehu-kai.workers.dev`
   - Role: Serverless edge worker proxy for local game data payloads.

3. **jsDelivr Global CDN (Remote Database Hot-Reload)**:
   - Endpoints:
     - `version.json`: `https://cdn.jsdelivr.net/gh/KalaniEhuKai/GuildRunDataDisplayTwitchExtension@main/version.json`
     - `guildrundatabase.json`: `https://cdn.jsdelivr.net/gh/KalaniEhuKai/GuildRunDataDisplayTwitchExtension@main/guildrundatabase.json`
   - Role: 100% free enterprise CDN serving game balance patch updates without requiring Twitch extension re-submittals.

---

## Payload Schema Versioning & Backwards Compatibility Policy

> [!IMPORTANT]
> **Payload Schema Versioning Protocol**:
> 1. **`BridgeSchemaVersion` Tracking**: Every payload received from the data bridge contains a top-level `"BridgeSchemaVersion"` string (e.g. `"1.1.0"`).
> 2. **Incrementing Version**: Always increment `BridgeSchemaVersion` when modifying or adding schema keys.
> 3. **Handling Incompatible Changes**: Future overlay releases should inspect `data.BridgeSchemaVersion` to gracefully handle schema migrations and backwards-incompatible payload changes.
> 4. **Future Status String Migration Protocol**:
>    To maintain 100% backwards compatibility with legacy extension overlays in production, the status string remains `"no_file_found"` even when only `Profile` data is present without an active `Run` file. In the future, once v1.1.0+ extension builds are deployed to 100% of production users, the backend status string can transition to distinguish `"no_active_run"` (Profile found, no Run) vs `"no_file_found"` (no files found).

---

## Features & Hover-Zone UX

- **Top-Left Hover Zone (`Relics`)**: Hovering your mouse into the top-left region opens an active Relics popover showing acquired relics.
- **Middle-Right Hover Zone (`Current Challenge`)**: Hovering your mouse into the middle-right region displays current challenge stats (Act, Floor, Deaths).
- **Interactive Version Badge**: A glassmorphic version badge (`v1.0.1`) displays in the popover header during user interaction, animating seamlessly to `Syncing v1.0.2...` when a game balance patch is hot-reloaded.
- **Unobstructed Video Stream**: Interactive zone boxes are 100% transparent with thin colored borders. Zero stream content visual obstruction when idle.
- **Hybrid Database Architecture**: Bundled packed database (`guildrundatabase.js`) for 0ms initial load time, combined with browser `localStorage` caching and background jsDelivr CDN patch hot-reloading.

---

## File Structure

```text
GuildRunDataDisplayTwitchExtension/
├── overlay.html                         Video Overlay UI (loaded directly on video stream)
├── overlay.js                           Overlay controller & R2/jsDelivr hot-reload sync logic
├── style.css                            Twitch-native glassmorphism hover-zone UI styles
├── guildrundatabase.js                  Bundled single database fallback (408 relics)
├── guildrundatabase.json                Exported JSON database payload for CDN hosting
├── version.json                         Tiny 50-byte version marker for CDN hot-reload checks
├── config.html                          Streamer configuration testing view
├── config.js                            Config test controller
├── manifest.json                        Official Twitch Extension Manifest
├── WORKFLOW.md                          Master Database Update Protocol & Technical Pipeline
├── tools/
│   ├── build-zip.js                     PowerShell/Node extension.zip package builder
│   └── export_r2_database_payloads.py   Generator for guildrundatabase.json & version.json
└── README.md                            Developer Documentation
```

---

## Database Management & Generator Pipeline

Database generation strictly follows the **Master Protocol** documented in [`WORKFLOW.md`](WORKFLOW.md).

To generate, diff, verify, and export the database following local game file updates:

```bash
# 1. Generate 100% pure offline database from local game files (GameAssembly.dll + Addressables)
python build_pure_offline_database_generator.py

# 2. Update extension database files (guildrundatabase.js & guildrundatabase.new.js)
python execute_offline_game_file_database_update.py

# 3. Export CDN hot-reload payloads (guildrundatabase.json & version.json)
python tools/export_r2_database_payloads.py

# 4. Rebuild Twitch Extension upload package (extension.zip)
node tools/build-zip.js
```

---

## Testing in Browser (Standalone Preview)

You can preview and test `overlay.html` in your browser outside Twitch by passing a `channelId` query parameter in the URL:

```text
file:///path/to/GuildRunDataDisplayTwitchExtension/overlay.html?channelId=48715826
```

1. Hover over the **Top-Left Zone**: Displays Relics popover and version badge.
2. Hover over the **Middle-Right Zone**: Displays Challenge & Party popover.

---

## Uploading to Twitch Developer Console

1. Log into [dev.twitch.tv/console/extensions](https://dev.twitch.tv/console/extensions).
2. Click **Create Extension** → **Extension Type: Video Overlay**.
3. Zip all required files by running `node tools/build-zip.js` (creates `extension.zip`).
4. Upload `extension.zip` under the **Files** section in Twitch Developer Console.
5. Set your Extension state to **In Testing** or submit for review.
