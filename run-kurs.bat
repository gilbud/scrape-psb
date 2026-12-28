@echo off
cd /d C:\kurs
set "SUPABASE_URL=https://tyxkzmyxpzkizwlhsvvv.supabase.co"
set "SUPABASE_ANON_KEY=sb_publishable_uFHp3AIYS7Kv5cE95iWLLQ_ZjixYCbd"
set "KURS_SECRET=ABC123xyz789kurs2026bri"
set "TELEGRAM_TOKEN=9253098055:AAHsRwBf5_L5ottpRttxtC3_Iz6POh2caFc"
set "TELEGRAM_CHAT_ID=-5010630894"
set TAMPIL=1
node scripts\scrape-kurs.mjs > hasil.txt 2>&1
type hasil.txt