# Guild Run Relic Database Generation Workflow & Infrastructure Protocol

This document outlines the official technical pipeline used to extract, classify, resolve, verify, and generate `guildrundatabase.json` / `guildrundatabase.js` for the **Guild Run Twitch Extension** and **Game Data Bridge**.

---

## Master Workflow Overview

```mermaid
flowchart TD
    A["Local Game Files (Offline)"] --> B["Step 1: Fresh Offline Game-Data Extraction (100% PURE, ZERO WIKI INPUT)"]
    B --> C["1a. Extract String Templates (localization-string-tables-english.bundle)"]
    B --> D["1b. Extract Relic Metadata & Icons (RelicSheetHolder in sharedassets1.assets)"]
    B --> E["1c. Decompile Fresh C# Relic Registrations & Action Constructors (GameAssembly.dll + global-metadata.dat)"]
    B --> F["1d. Execute C# Action Parameter Mapping Engine & Automated Ascension Detection"]
    C & D & E & F --> G["Generated Offline Game Database"]

    H["Public Wiki (https://guildrun.wiki/relics/)"] --> I["Step 2: Scrape Live Public Wiki Data (Isolated for Diff Verification)"]
    
    G --> J["Step 3: Automated Offline DB vs Wiki Diffing Engine"]
    I --> J
    
    J --> K["Step 4: Present Diffs to User for Review & Approval"]
    K --> L["Step 5: Write Approved Database (guildrundatabase.js) & Package extension.zip"]
    L --> M["Step 6: Export CDN Payloads (version.json & guildrundatabase.json)"]
```

---

## Infrastructure Architecture & Remote Hot-Reload Sync

```mermaid
flowchart LR
    subgraph Local Client [Twitch Overlay Client]
        Overlay["overlay.js"] --> RAM["window.GUILD_RUN_DATABASE (RAM)"]
        Overlay --> Cache["localStorage ('guild_run_db_cache')"]
    end

    subgraph Global CDN [jsDelivr / GitHub Edge CDN]
        Overlay -->|1. Non-Blocking 50-byte Check| Ver["version.json"]
        Overlay -->|2. Patch Hot-Reload Payload| DBPayload["guildrundatabase.json"]
    end

    subgraph Backend Bridge [Live Streamer Bridge]
        Supa["Supabase Edge Functions"] --> Overlay
        CF["Cloudflare Workers Proxy"] --> Overlay
    end
```

### Infrastructure Components & Endpoints

1. **Supabase Edge Functions (Primary Backend Bridge API)**:
   - Endpoint: `https://xikiyonkixttbmdagehh.supabase.co/functions/v1/bridge`
   - Purpose: Primary backend database, streamer authentication, and live game session state bridge.

2. **Cloudflare Workers (Serverless Proxy Bridge)**:
   - Endpoint: `https://twitch-local-game-data-bridge.kalani-ehu-kai.workers.dev`
   - Purpose: Serverless edge worker proxy for local streamer RAM data payloads.

3. **jsDelivr Global CDN (Remote Hot-Reload Database Hosting)**:
   - Version Check: `https://cdn.jsdelivr.net/gh/KalaniEhuKai/GuildRunDataDisplayTwitchExtension@main/version.json`
   - Full Database: `https://cdn.jsdelivr.net/gh/KalaniEhuKai/GuildRunDataDisplayTwitchExtension@main/guildrundatabase.json`
   - Purpose: Zero-cost, zero-latency global edge CDN allowing instant game balance patch updates without waiting for Twitch extension re-approval.

---

## Official Database Update Protocol

> [!IMPORTANT]
> **Official Database Update Protocol**:
> 1. **Strict Offline Isolation Policy (Step 1)**:
>    Step 1 **MUST** run 100% purely from local game binaries (`GameAssembly.dll` + `global-metadata.dat` + Addressables bundles), with **ZERO input, reading, or dependency on `guildrun.wiki` or external web scrapers**. Web scraping occurs strictly in Step 2 for post-generation diffing.
> 2. **No Stale Cached Data Policy**:
>    **NEVER** use old cached JSON parameter files (`exact_base_relic_parameters.json`, `relic_asset_parameters.json`) or stale `.assets` float caches. Every database generation run **MUST** execute a fresh extraction directly from local game binary files.
> 3. **Automated Programmatic Ascension-Scaling Detection**:
>    For relics whose C# registration inherits from `AscensionScalingAction` / `SingleBattleBoostAction` or whose localized string templates indicate Ascension / Run Difficulty scaling (`Starter Kit:`, `Combat #`, `Until the Act Boss`), the generator **automatically appends an asterisk `*` to the substituted baseline parameter values** (e.g. `50*`, `15*`). This ensures that any new scaling relics added in future game updates are automatically detected and flagged without manual intervention!
> 4. **Primary Generation (Fresh Local Game Binaries)**:
>    Generate the initial database using the **100% pure offline extraction pipeline** from local game files (`localization-string-tables-english.bundle`, `sharedassets1.assets`, and `GameAssembly.dll`).
> 5. **Verification Acquisition (Public Wiki Scrape - Step 2)**:
>    Scrape active public data from [`https://guildrun.wiki/relics/`](https://guildrun.wiki/relics/) strictly as an independent verification source.
> 6. **Automated Diffing & User Review (Steps 3 & 4)**:
>    Compare the fresh offline game-file database against the Wiki scrape, and **present all diffs to the user for review and final decision**.
> 7. **CDN Hot-Reload Export (Step 6)**:
>    Run `python tools/export_r2_database_payloads.py` to generate `guildrundatabase.json` and `version.json` for instant CDN hot-reloading.

---

## Detailed Offline Technical Pipeline (Step 1)

### Phase 1: Raw String Template Extraction
* **Source Asset**: `Guildrun_Data/StreamingAssets/aa/StandaloneWindows64/localization-string-tables-english(en)_assets_all.bundle`
* **Outputs**: `Name`, `Description`, `QuestRequirements`, and `QuestRewards` localization string entries for all 408 relics.
* **Cleaning**: Strips Unity rich-text tags (`<bold>`, `<poison>`, `<shield>`, `<rush>`, `<stall>`), retaining exact template placeholders (`{0}`, `{1}`, `{2}`) in `raw_template`.

---

### Phase 2: Relic Sheet Metadata Extraction
* **Source Asset**: `Guildrun_Data/sharedassets1.assets` (`RelicSheetHolder`, Path ID 60847)
* **Outputs**: Relic IDs (`Relic_504`), Rarity (`Common`, `Rare`, `Epic`, `Legendary`, `Unique`), Class Filters (`Warrior`, `Tank`, `Mage`), and Addressable Icon sprite GUIDs.
* **Note**: Parameter numbers are **NOT** read from `.assets` files (`PassiveAbilityHolder` is ignored), as `.assets` files contain stale component placeholders.

---

### Phase 3: C# Executable Binary Decompilation (`GameAssembly.dll`)
* **Source Files**: `GameAssembly.dll` and `Guildrun_Data/il2cpp_data/Metadata/global-metadata.dat`
* **Tooling**: `Il2CppInspector` / `Cpp2IL` C# IL2CPP decompiler.
* **Action**:
  - Perform a fresh decompilation of `RelicEffectsProvider` C# registration methods (`PopulateCommon()`, `PopulateRare()`, `PopulateEpic()`, `PopulateLegendary()`, `PopulateUnique()`, `PopulateActBoss()`, `PopulateTeamSize()`).
  - Extract the exact C# `Action` class instances and constructor float parameters for each relic (e.g. `GrantShardsAction(45f)` for `Relic_6010`, `StatBuffAction(50f, 4f)` for `Relic_2014`, `RedRiftAct2BossFrostResistAction(5f, 2f, 50f)` for `Relic_900`).

---

### Phase 4: Group Classification & Dynamic Parameter Binding Engine

All 408 relics in game files are classified into **3 distinct categories**:

| Group | Category Name | Description | Count | Parameter Source | Parameter Indexing Rule |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Group 1** | **Pure Static Text** | Relics with zero `{0}` placeholders and no quest variables. | **36 relics** | String Tables | **N/A** (0 placeholders) |
| **Group 2** | **Pure Asset Constants** | Relics with static parameters defined in `.assets` files without custom C# logic. | **74 relics** | `GameAssembly.dll` / `PassiveAbilityHolder` | **100% 1:1 Match**: Floats map directly to `{0}`, `{1}`. |
| **Group 3** | **Code-Defined / Dynamic / Quests** | Relics with custom C# logic in `RelicEffectsProvider.cs`. | **298 relics** | `GameAssembly.dll` (`RelicEffectsProvider.cs`) | **Non-1:1 Mapping & Ascension Scaling**: Execute C# `FormatDescription()` index mapping on `Action` constructor parameters. Dynamic Ascension-scaling relics append `*` to baseline values. |

---

## Verification & Deployment (Steps 2–6)

1. **Step 2: Wiki Scrape**: Scrape active public relic data from [`https://guildrun.wiki/relics/`](https://guildrun.wiki/relics/).
2. **Step 3: Automated Diffing Engine**: Run `compare_offline_game_db_vs_wiki_scrape.py` to generate diffs.
3. **Step 4: User Review & Approval (Node K)**: Present all diffs directly to the user for explicit approval.
4. **Step 5: Deployment & Packaging (Node L)**: Write approved data to `guildrundatabase.js` and `guildrundatabase.new.js`, then run `node tools/build-zip.js` to package `extension.zip`.
5. **Step 6: CDN Hot-Reload Export**: Export `guildrundatabase.json` and `version.json` via `python tools/export_r2_database_payloads.py`.

---

## Output Schema Example (`guildrundatabase.js` / `guildrundatabase.new.js`)

```json
{
  "Relic_720": {
    "id": "720",
    "name": "Starter Kit: Instant Shards",
    "description": "Gain 50* Shards.",
    "raw_template": "Gain {0} Shards.",
    "rarity": "common",
    "icon": "https://pub-5518a73f4c5c4c6dbd8ea6053016bf1c.r2.dev/guildrun/database/relics/Relic_720.webp",
    "is_ascension_scaling": true
  }
}
```
