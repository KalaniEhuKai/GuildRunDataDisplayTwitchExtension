# Guild Run Relic Database Generation Workflow

This document outlines the technical pipeline used to extract, classify, align, and generate the official `guildrundatabase.json` / `guildrundatabase.js` for the **Guild Run Twitch Extension** and **Game Data Bridge**.

---

## Workflow Overview

```mermaid
flowchart TD
    A["Game Installation Files & Public Wiki"] --> B["Phase 1: String Template Extraction<br/>(localization-string-tables-english.bundle)"]
    A --> C["Phase 2: Relic Sheet & Asset Parameter Extraction<br/>(RelicSheetHolder & PassiveAbilityHolder in sharedassets1.assets)"]
    A --> D["Phase 3: C# Executable Binary Decompilation<br/>(GameAssembly.dll + global-metadata.dat)"]
    B --> E["Phase 4: Golden Rule Resolution & Non-1:1 Indexing Engine"]
    C --> E
    D --> E
    E --> F["Phase 5: Automated Packaging & Verification"]
    F --> G["Generated Database<br/>(guildrundatabase.js / extension.zip)"]
```

---

## Detailed Pipeline Phases

### Phase 1: Raw String Template Extraction
1. **Source Asset**: `Guildrun_Data/StreamingAssets/aa/StandaloneWindows64/localization-string-tables-english(en)_assets_all.bundle`
2. **Contents**:
   - Extracted `Name`, `Description`, `QuestRequirements`, and `QuestRewards` localization string entries for all 408 relics.
   - Cleaned Unity rich-text tags (`<bold>`, `<poison>`, `<shield>`, `<rush>`, `<stall>`).
   - Retained exact template placeholders (`{0}`, `{1}`, `{2}`) in `raw_template` for all parameter-dependent relics.

---

### Phase 2: Relic Sheet & Asset Parameter Extraction
1. **Source Asset**: `Guildrun_Data/sharedassets1.assets`
   - `RelicSheetHolder` (Path ID 60847): Extracts internal Relic IDs (`Relic_504`), Rarity (`Common`, `Rare`, `Epic`, `Legendary`, `Unique`), Class Filters (`Warrior`, `Tank`, `Mage`), and Addressable Icon sprite paths.
   - `PassiveAbilityHolder` (Path ID 60843): Extracts binary float parameter arrays (`GetFloatParameters`) for asset-defined constant relics (Group 2).

---

### Phase 3: C# Executable Binary Decompilation (`GameAssembly.dll`)
1. **Source Files**: `GameAssembly.dll` and `Guildrun_Data/il2cpp_data/Metadata/global-metadata.dat`
2. **Tooling**: `Il2CppInspector` / `Cpp2IL` C# IL2CPP decompiler.
3. **Extraction Steps**:
   - Decompile `RelicEffectsProvider` C# partial classes (`RelicEffectsProvider.Common.cs`, `Rare.cs`, `Epic.cs`, `Legendary.cs`, `Unique.cs`, `ActBoss.cs`).
   - Extract static parameter float arrays from `GetBaseParameters()` for each relic class.
   - Extract C# parameter binding and formatting rules from `FormatDescription()` methods.

---

### Phase 4: Group Classification, Non-1:1 Indexing, & Golden Rule Resolution Engine

All 408 relics in game files are classified into **3 distinct categories**:

| Group | Category Name | Description | Count | Parameter Source | Parameter Indexing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Group 1** | **Pure Static Text** | Relics with zero `{0}` placeholders and no quest variables. | **36 relics** | String Tables | **N/A** (0 placeholders) |
| **Group 2** | **Pure Asset Constants** | Relics with static parameters defined in `.assets` files without custom C# logic. | **74 relics** | `PassiveAbilityHolder` (`sharedassets1.assets`) | **1:1 Match**: `GetFloatParameters()` floats map directly to `{0}`, `{1}`. |
| **Group 3** | **Code-Defined / Dynamic / Quests** | Relics with custom C# logic in `RelicEffectsProvider.cs`. | **298 relics** | `GameAssembly.dll` (`RelicEffectsProvider.cs`) | **Non-1:1 Mapping**: Execute C# `FormatDescription()` index mapping on `GetBaseParameters()`. |

---

### **Handling Non-1:1 Parameter Indexing in Group 3 Relics**

> [!IMPORTANT]
> **Why Group 3 Relics are NOT Always 1:1**:
> 1. **Leading C# Event Listener / Trigger Flags**:
>    For trigger relics (e.g. `Relic_711` *Acceleration Fluctuator*), `GetBaseParameters()` returns `[10.0, 10.0, 10.0]`. The leading element `[0]` (`10.0`) is an internal C# event flag (`TriggerType.Rush`) and **must be skipped**, while elements `[1]` and `[2]` map to `{0}` (Attack Speed) and `{1}` (Attack).
> 2. **Quest Requirement & Reward Reuse**:
>    For Quest relics (e.g. `Relic_1018` *Poison Vessel*), `{0}` is reused for both Quest Target and Reward. Element `[0]` (`100`) populates all `{0}` instances, while element `[1]` (`20`) populates `{1}`.

#### **C# FormatDescription Execution Rule:**
To prevent corrupting text descriptions, Step 4/5 parses the C# `FormatDescription(float[] baseParams)` method decompiled from `GameAssembly.dll`:

```csharp
// Example decompiled FormatDescription rule for Relic_711:
public override string FormatDescription(string rawTemplate, float[] baseParams) {
    // Explicitly skips baseParams[0] (Trigger Info) and maps baseParams[1] & baseParams[2]
    return string.Format(rawTemplate, baseParams[1], baseParams[2]);
}
```

---

### **The Golden Rule for Data Resolution**

> 👑 **C# Code (`GameAssembly.dll` / `RelicEffectsProvider.cs`) ALWAYS overrides `PassiveAbilityHolder`**.
> 1. If a relic has C# logic in `RelicEffectsProvider.cs` (Group 3), we read its active balance numbers from `GameAssembly.dll` via `GetBaseParameters()` and `FormatDescription()`. If it does not (Group 2), we read its parameters from `PassiveAbilityHolder` (`sharedassets1.assets`).
> 2. **`guildrun.wiki` Ground-Truth Validation**:
>    For public relics, descriptions are cross-referenced against `https://guildrun.wiki/relics/`, which pre-renders active `GameAssembly.dll` build values.
> 3. **Zero-Guessing Policy for Un-Scraped Relics**:
>    If a parameter value is not present in game files or web scrape, retain `{0}`, `{1}` placeholders clean for dynamic runtime binding during live Twitch broadcasts.

---

### Phase 5: Verification & Automated Packaging
1. **Automated Scripts**: `apply_wiki_descriptions_to_database.py` / `tools/build-zip.js`.
2. **Validation Rules**:
   - Verify 408 / 408 relics mapped and resolved cleanly with zero text corruption.
   - Maintain `scraped_description`, `raw_template`, and `description` as 3 distinct audit fields per relic.
3. **Packaging**: Output is saved to `guildrundatabase.js` and `guildrundatabase.new.js`, then packaged into `extension.zip`.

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
