# Guild Run Relic Database Generation Workflow

This document outlines the official technical pipeline used to extract, classify, resolve, verify, and generate the `guildrundatabase.json` / `guildrundatabase.js` for the **Guild Run Twitch Extension** and **Game Data Bridge**.

---

## Master Workflow Overview

```mermaid
flowchart TD
    A["Local Game Files (Offline)"] --> B["Step 1: Fresh Offline Game-Data Extraction (100% PURE, ZERO WIKI INPUT)"]
    B --> C["1a. Extract String Templates (localization-string-tables-english.bundle)"]
    B --> D["1b. Extract Relic Metadata & Icons (RelicSheetHolder in sharedassets1.assets)"]
    B --> E["1c. Decompile Fresh C# Relic Registrations & Action Constructors (GameAssembly.dll + global-metadata.dat)"]
    B --> F["1d. Execute C# Action Parameter Mapping Engine (Handling Non-1:1 Indexing & Sentinels)"]
    C & D & E & F --> G["Generated Offline Game Database"]

    H["Public Wiki (https://guildrun.wiki/relics/)"] --> I["Step 2: Scrape Live Public Wiki Data (Isolated for Diff Verification)"]
    
    G --> J["Step 3: Automated Offline DB vs Wiki Diffing Engine"]
    I --> J
    
    J --> K["Step 4: Present Diffs to User for Review & Approval"]
    K --> L["Step 5: Write Approved Database (guildrundatabase.js) & Package extension.zip"]
```

---

## Official Database Update Protocol

> [!IMPORTANT]
> **Official Database Update Protocol**:
> 1. **Strict Offline Isolation Policy (Step 1)**:
>    Step 1 **MUST** run 100% purely from local game binaries (`GameAssembly.dll` + `global-metadata.dat` + Addressables bundles), with **ZERO input, reading, or dependency on `guildrun.wiki` or external web scrapers**. Web scraping occurs strictly in Step 2 for post-generation diffing.
> 2. **No Stale Cached Data Policy**:
>    **NEVER** use old cached JSON parameter files (`exact_base_relic_parameters.json`, `relic_asset_parameters.json`) or stale `.assets` float caches. Every database generation run **MUST** execute a fresh extraction directly from local game binary files.
> 3. **Dynamic Ascension-Scaling Relics**:
>    For certain internal/starter relics (e.g. `Relic_720` *Starter Kit: Instant Shards*), **there is NO static constant parameter value** in game files. In the game engine, parameters for these relics are calculated dynamically at runtime based on the player's active Ascension Rank / Run Difficulty. These placeholders (`{0}`, `{1}`) are preserved clean in the database so the Twitch Extension can dynamically compute or bind live RAM values during a broadcast.
> 4. **Primary Generation (Fresh Local Game Binaries)**:
>    Generate the initial database using the **100% pure offline extraction pipeline** from local game files (`localization-string-tables-english.bundle`, `sharedassets1.assets`, and `GameAssembly.dll`).
> 5. **Verification Acquisition (Public Wiki Scrape - Step 2)**:
>    Scrape active public data from [`https://guildrun.wiki/relics/`](https://guildrun.wiki/relics/) strictly as an independent verification source.
> 6. **Automated Diffing & User Review (Steps 3 & 4)**:
>    Compare the fresh offline game-file database against the Wiki scrape, and **present all diffs to the user for review and final decision**.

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
| **Group 3** | **Code-Defined / Dynamic / Quests** | Relics with custom C# logic in `RelicEffectsProvider.cs`. | **298 relics** | `GameAssembly.dll` (`RelicEffectsProvider.cs`) | **Non-1:1 Mapping & Ascension Scaling**: Execute C# `FormatDescription()` index mapping on `Action` constructor parameters. Dynamic Ascension-scaling relics retain clean `{0}`, `{1}` placeholders. |

---

### **Handling Non-1:1 Parameter Indexing, Sentinels, & Ascension Scaling**

> [!IMPORTANT]
> **Rules for Action Constructor Parameter Mapping**:
> 1. **Leading C# Event Listener / Trigger Flags**:
>    For trigger relics (e.g. `Relic_711` *Acceleration Fluctuator*), the `Action` constructor receives `[10.0, 10.0, 10.0]`. The leading element `[0]` (`10.0`) is an internal C# event flag (`TriggerType.Rush`) and **must be skipped**, while elements `[1]` and `[2]` map to `{0}` (Attack Speed) and `{1}` (Attack).
> 2. **Quest Requirement & Reward Reuse**:
>    For Quest relics (e.g. `Relic_1018` *Poison Vessel*), `{0}` is reused for both Quest Target and Reward. Element `[0]` (`100`) populates all `{0}` instances, while element `[1]` (`20`) populates `{1}`.
> 3. **Dynamic Ascension-Scaling Relics**:
>    Starter kits (e.g. `Relic_720` *Starter Kit: Instant Shards*) do not store static float constants in C#. The C# runtime calculates `{0}` dynamically based on active Ascension Rank (`Ascension 1 = 50`, `Ascension 5 = 35`, `Ascension 10 = 20`). These placeholders remain `{0}` in `guildrundatabase.js` for dynamic Twitch Extension runtime computation.

---

## Verification & Deployment (Steps 2–5)

1. **Step 2: Wiki Scrape**: Scrape active public relic data from [`https://guildrun.wiki/relics/`](https://guildrun.wiki/relics/).
2. **Step 3: Automated Diffing Engine**: Run `compare_offline_game_db_vs_wiki_scrape.py` to generate diffs.
3. **Step 4: User Review & Approval (Node K)**: Present all diffs directly to the user for explicit approval.
4. **Step 5: Deployment & Packaging (Node L)**: Write approved data to `guildrundatabase.js` and `guildrundatabase.new.js`, then run `node tools/build-zip.js` to package `extension.zip`.

---

## Output Schema Example (`guildrundatabase.js` / `guildrundatabase.new.js`)

```json
{
  "Relic_6010": {
    "id": "6010",
    "name": "All In",
    "description": "Gain 45 Shards. Start with Emergency Rewind unavailable.",
    "raw_template": "Gain {0} Shards. Start with Emergency Rewind unavailable.",
    "scraped_description": "Gain 40 Shards. Start with Emergency Rewind unavailable.",
    "rarity": "unique",
    "icon": "https://pub-5518a73f4c5c4c6dbd8ea6053016bf1c.r2.dev/guildrun/database/relics/Relic_6010-388279bc9572.webp"
  }
}
```
