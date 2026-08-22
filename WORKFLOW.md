# Guild Run Relic Database Generation Workflow

This document outlines the official technical pipeline used to extract, classify, resolve, and verify the `guildrundatabase.json` / `guildrundatabase.js` for the **Guild Run Twitch Extension** and **Game Data Bridge**.

---

## Master Workflow Overview

```mermaid
flowchart TD
    A["Local Game Files (Offline)"] --> B["Step 1: Offline Game-Data Database Generation"]
    B --> C["1a. Extract String Templates (localization-string-tables-english.bundle)"]
    B --> D["1b. Extract Metadata & Group 2 Floats (RelicSheetHolder & PassiveAbilityHolder)"]
    B --> E["1c. Decompile C# Base Parameters & Format Rules (GameAssembly.dll + global-metadata.dat)"]
    C & D & E --> F["Generated Offline Game Database"]

    G["Public Wiki (https://guildrun.wiki/relics/)"] --> H["Step 2: Scrape Live Public Wiki Data"]
    
    F --> I["Step 3: Automated Offline DB vs Wiki Diffing Engine"]
    H --> I
    
    I --> J["Step 4: Present Diffs to User for Review & Final Approval"]
    J --> K["Step 5: Write Approved Database (guildrundatabase.js) & Package extension.zip"]
```

---

## Official Database Update Protocol

> [!IMPORTANT]
> **Official Database Update Protocol**:
> 1. **Primary Generation (Offline Game Binaries)**:
>    Generate the initial database using the **100% offline extraction pipeline** from local game files (`localization-string-tables-english.bundle`, `sharedassets1.assets`, and `GameAssembly.dll`).
> 2. **Verification Acquisition (Public Wiki Scrape)**:
>    Scrape the active public data from [`https://guildrun.wiki/relics/`](https://guildrun.wiki/relics/).
> 3. **Diffing & Review**:
>    Compare the offline game-file database against the Wiki scrape, and **present all diffs to the user for review and final decision**.
> 4. **Benefits**:
>    - Uses the Wiki to validate and double-check offline data extraction logic.
>    - Protects against cases where the Wiki is outdated, wrong, or missing internal relics.
>    - Ensures the user maintains full architectural authority over all patch balance decisions.

---

## Detailed Technical Pipeline Phases

### Phase 1: Raw String Template Extraction
* **Source Asset**: `Guildrun_Data/StreamingAssets/aa/StandaloneWindows64/localization-string-tables-english(en)_assets_all.bundle`
* **Outputs**: `Name`, `Description`, `QuestRequirements`, and `QuestRewards` localization string entries for all 408 relics.
* **Cleaning**: Strips Unity rich-text tags (`<bold>`, `<poison>`, `<shield>`, `<rush>`, `<stall>`), retaining exact template placeholders (`{0}`, `{1}`, `{2}`) in `raw_template`.

---

### Phase 2: Relic Sheet & Asset Parameter Extraction
* **Source Asset**: `Guildrun_Data/sharedassets1.assets`
  - `RelicSheetHolder` (Path ID 60847): Extracts internal Relic IDs (`Relic_504`), Rarity (`Common`, `Rare`, `Epic`, `Legendary`, `Unique`), Class Filters (`Warrior`, `Tank`, `Mage`), and Addressable Icon sprite paths.
  - `PassiveAbilityHolder` (Path ID 60843): Extracts binary float parameter arrays (`GetFloatParameters`) for asset-defined constant relics (Group 2).

---

### Phase 3: C# Executable Binary Decompilation (`GameAssembly.dll`)
* **Source Files**: `GameAssembly.dll` and `Guildrun_Data/il2cpp_data/Metadata/global-metadata.dat`
* **Tooling**: `Il2CppInspector` / `Cpp2IL` C# IL2CPP decompiler.
* **Action**:
  - Decompile `RelicEffectsProvider` C# partial classes (`RelicEffectsProvider.Common.cs`, `Rare.cs`, `Epic.cs`, `Legendary.cs`, `Unique.cs`, `ActBoss.cs`).
  - Extract static parameter float arrays from `GetBaseParameters()` for each relic class.
  - Extract C# parameter binding and formatting rules from `FormatDescription()` methods.

---

### Phase 4: Group Classification & Parameter Indexing Engine

All 408 relics in game files are classified into **3 distinct categories**:

| Group | Category Name | Description | Count | Parameter Source | Parameter Indexing Rule |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Group 1** | **Pure Static Text** | Relics with zero `{0}` placeholders and no quest variables. | **36 relics** | String Tables | **N/A** (0 placeholders) |
| **Group 2** | **Pure Asset Constants** | Relics with static parameters defined in `.assets` files without custom C# logic. | **74 relics** | `PassiveAbilityHolder` (`sharedassets1.assets`) | **100% 1:1 Match**: `GetFloatParameters()` floats map directly to `{0}`, `{1}`. |
| **Group 3** | **Code-Defined / Dynamic / Quests** | Relics with custom C# logic in `RelicEffectsProvider.cs`. | **298 relics** | `GameAssembly.dll` (`RelicEffectsProvider.cs`) | **Non-1:1 Mapping**: Execute C# `FormatDescription()` index mapping on `GetBaseParameters()` (skipping leading trigger flags like `TriggerType.Rush = 10`). |

---

### Phase 5: Diffing, User Review, & Final Packaging
1. **Automated Diffing Script**: `compare_offline_game_db_vs_wiki_scrape.py`.
2. **User Review**: Present all diffs (text changes, number differences, missing items) directly to the user for approval.
3. **Final Deployment**: Write approved data to `guildrundatabase.js` and `guildrundatabase.new.js`, then run `node tools/build-zip.js` to package `extension.zip`.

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
