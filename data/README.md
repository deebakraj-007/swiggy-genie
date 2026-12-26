# Twiggy Dataset & Evaluation Intents Directory

Place the official provided files here before importing/running evaluation:

1. **Twiggy Dataset ZIP** (120 restaurants, 3,000 dishes)
   - Place the `.zip` archive in this folder (e.g., `data/twiggy_dataset.zip`), **or** pass its path directly to the importer:
     ```bash
     python backend/scripts/import_dataset.py --zip /path/to/twiggy_dataset.zip
     ```
   - You can also extract the JSON/CSV files manually and pass `--dir /path/to/extracted_folder`.
   - The importer does **not** fabricate or replace missing records with synthetic data.

2. **40 Sample User Intents** (for evaluation)
   - Place the intents file in this folder (e.g., `data/intents.json` or `data/intents.csv`), **or** pass `--intents /path/to/intents.json`:
     ```bash
     python backend/eval/run_eval.py --intents data/intents.json --limit 25
     ```
   - Supports JSON arrays, JSON objects with an `"intents"` / `"samples"` / `"cases"` key, JSONL, CSV, or plain text (one intent per line).
