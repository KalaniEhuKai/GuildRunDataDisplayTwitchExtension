import json
import os
import re

brain_scratch = r"C:\Users\family\.gemini\antigravity-ide\brain\80a64ee7-b9f8-46b1-8e6f-754e865839ec\scratch"
ext_dir = r"c:\Users\family\.gemini\antigravity-ide\scratch\GuildRunDataDisplayTwitchExtension"
db_js_path = os.path.join(ext_dir, "guildrundatabase.js")

with open(db_js_path, "r", encoding="utf-8") as f:
    text = f.read()

m = re.search(r'window\.GUILD_RUN_DATABASE\s*=\s*(\{[\s\S]*?\});', text)
if not m:
    print("Error: Could not parse window.GUILD_RUN_DATABASE")
    exit(1)

data_json = json.loads(m.group(1))

# Ensure metadata exists and is updated
if "metadata" not in data_json:
    data_json["metadata"] = {}

data_json["metadata"]["title"] = "Guild Run Database"
data_json["metadata"]["version"] = "1.0.1"
data_json["metadata"]["updated"] = "2026-08-22"
data_json["metadata"]["total_relics"] = len(data_json.get("relics", {}))

# Output 1: R2 Database JSON Payload
r2_db_file = os.path.join(ext_dir, "guildrundatabase.json")
with open(r2_db_file, "w", encoding="utf-8") as f:
    json.dump(data_json, f, indent=2, ensure_ascii=False)

# Output 2: R2 Version JSON Marker (50 bytes)
version_file = os.path.join(ext_dir, "version.json")
version_data = {
    "version": data_json["metadata"]["version"],
    "updated": data_json["metadata"]["updated"],
    "total_relics": data_json["metadata"]["total_relics"]
}

with open(version_file, "w", encoding="utf-8") as f:
    json.dump(version_data, f, indent=2, ensure_ascii=False)

print(f"=======================================================================")
print(f"--- R2 DATABASE PAYLOADS EXPORTED SUCCESSFULLY ---")
print(f"=======================================================================")
print(f"Database Payload File  : {r2_db_file} ({os.path.getsize(r2_db_file) / 1024:.2f} KB)")
print(f"Version Marker File    : {version_file} ({os.path.getsize(version_file)} bytes)")
