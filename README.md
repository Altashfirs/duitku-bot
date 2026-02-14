# DuitKu Bot

Personal Telegram bot for tracking income and expenses with natural language input in Indonesian.

**Tech Stack:** TypeScript · Node.js (tsx) · grammY · SQLite + Drizzle ORM · Groq LLM · Groq Vision OCR · QuickChart.io · Google Sheets API

---

## Features

- **Natural Language Input** — Type transactions like you chat: `makan siang 35k gopay`
- **AI-Powered Parsing** — Groq LLM (Llama 3.3 70B Versatile) extracts amount, category, wallet, and type
- **Multi-Wallet** — BCA, SeaBank, BNI, ShopeePay, GoPay, DANA, OVO, Cash (add more anytime)
- **Category Management** — Expense & income categories with add/edit/delete
- **Transfer Between Wallets** — Track inter-wallet transfers
- **Transaction History** — Paginated list with edit/delete and balance reversal
- **Daily & Monthly Reports** — Text summaries with income vs expense comparison
- **Pie Charts** — Visual expense breakdown by category via QuickChart.io
- **3-Month Comparison** — Side-by-side income/expense trends
- **Budget Management** — Set monthly budgets per category with casual warnings at 80% and 100%+
- **Recurring Transactions** — Auto-create daily/weekly/monthly transactions via cron
- **Savings Goals** — Set targets, deposit/withdraw, track progress with visual bars
- **OCR Receipt Reading** — Send a receipt photo, Groq Vision AI (Llama 4 Scout) extracts the total with regex fallback
- **Google Sheets Sync** — Auto-sync every transaction (optional, one sheet per month + summary)
- **Inline Keyboard Navigation** — Button-based menus throughout
- **User Whitelist** — Restrict access by Telegram user ID
- **Confirmation Flow** — Every transaction shows [Ya] [Edit] [Batal] before saving

## Commands

| Command | Description |
|---------|-------------|
| `/start` | Welcome message & main menu |
| `/wallet` | Manage wallets (list, add, edit, delete) |
| `/transfer` | Transfer between wallets |
| `/kategori` | Manage categories (expense & income) |
| `/riwayat` | Transaction history with pagination |
| `/laporan` | Reports (daily, monthly, 3-month comparison) |
| `/budget` | Set & track monthly budgets |
| `/tabungan` | Savings goals with progress tracking |
| `/rutin` | Recurring transactions (daily/weekly/monthly) |

Or just type a transaction directly: `nasi goreng 25rb dana`

## Prerequisites

- Node.js 18+ (run via [tsx](https://github.com/privatenumber/tsx))
- Telegram Bot Token from [@BotFather](https://t.me/BotFather)
- Groq API Key (free at [console.groq.com](https://console.groq.com))
- (Optional) Google Cloud service account for Sheets sync

## Installation

```bash
# Clone the repository
git clone <repo-url>
cd duitku-bot

# Install dependencies
npm install --legacy-peer-deps
# Note: Must use Node.js/tsx, NOT Bun (better-sqlite3 native deps)

# Copy environment file
cp .env.example .env

# Edit .env with your credentials (see below)

# Run in development mode (with hot reload)
npm run dev

# Run in production mode
npm run start
```

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `BOT_TOKEN` | Yes | Telegram bot token from @BotFather |
| `GROQ_API_KEY` | Yes | Groq API key for AI parsing |
| `ALLOWED_USER_IDS` | No | Comma-separated Telegram user IDs (empty = allow all) |
| `DATABASE_PATH` | No | SQLite database path (default: `./data/duitku.db`) |
| `GOOGLE_SHEETS_ID` | No | Google Sheets spreadsheet ID for auto-sync |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | No | Google service account email |
| `GOOGLE_PRIVATE_KEY` | No | Google service account private key |

## Google Sheets Setup (Optional)

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a project and enable **Google Sheets API**
3. Create a **Service Account** and download the JSON key
4. Extract `client_email` and `private_key` from the JSON
5. Create a Google Sheets spreadsheet and copy its ID from the URL
6. Share the spreadsheet with the service account email (Editor access)
7. Set the three `GOOGLE_*` env vars in `.env`

The bot will automatically create monthly tabs (e.g., "Feb 2026") and a Summary tab.

## Number Formats

The bot understands these Indonesian number formats:

| Input | Parsed As |
|-------|-----------|
| `35k` | Rp35.000 |
| `35rb` | Rp35.000 |
| `35000` | Rp35.000 |
| `35.000` | Rp35.000 |
| `1.5jt` | Rp1.500.000 |
| `1500000` | Rp1.500.000 |

## Project Structure

```
duitku-bot/
├── src/
│   ├── index.ts                    # Entry point
│   ├── bot/
│   │   ├── index.ts                # Bot setup & middleware
│   │   ├── commands/
│   │   │   ├── start.ts            # /start welcome
│   │   │   ├── wallet.ts           # /wallet management
│   │   │   ├── transfer.ts         # /transfer between wallets
│   │   │   ├── category.ts         # /kategori management
│   │   │   ├── history.ts          # /riwayat transaction history
│   │   │   ├── report.ts           # /laporan reports + charts
│   │   │   ├── budget.ts           # /budget management
│   │   │   ├── recurring.ts        # /rutin recurring
│   │   │   └── savings.ts          # /tabungan savings goals
│   │   ├── handlers/
│   │   │   ├── text.ts             # Natural language handler
│   │   │   ├── photo.ts            # Receipt OCR handler
│   │   │   └── callback.ts         # Inline keyboard callbacks
│   │   └── keyboards/
│   │       └── index.ts            # Reusable keyboard builders
│   ├── services/
│   │   ├── llm.ts                  # Groq LLM parsing
│   │   ├── ocr.ts                  # Groq Vision OCR (Llama 4 Scout)
│   │   ├── charts.ts               # QuickChart.io charts
│   │   ├── sheets.ts               # Google Sheets sync
│   │   └── scheduler.ts            # Recurring transaction cron
│   ├── db/
│   │   ├── index.ts                # Database connection & seeding
│   │   ├── schema.ts               # Drizzle schema (8 tables)
│   │   └── queries/                # CRUD operations
│   ├── utils/
│   │   ├── format.ts               # Currency & number formatting
│   │   ├── date.ts                 # Date utilities
│   │   └── constants.ts            # Default wallets & categories
│   └── types/
│       └── index.ts                # TypeScript types
├── .env.example
├── package.json
├── tsconfig.json
└── drizzle.config.ts
```

## Deployment on VPS

### Using PM2 (Recommended)

```bash
# Install PM2 globally
npm install -g pm2

# Start the bot
pm2 start "npx tsx src/index.ts" --name duitku-bot

# Save process list & set startup
pm2 save
pm2 startup
```

### Using systemd

Create `/etc/systemd/system/duitku-bot.service`:

```ini
[Unit]
Description=DuitKu Bot
After=network.target

[Service]
Type=simple
User=ubuntu
WorkingDirectory=/path/to/duitku-bot
ExecStart=/usr/bin/env npx tsx src/index.ts
Restart=always
RestartSec=10
EnvironmentFile=/path/to/duitku-bot/.env

[Install]
WantedBy=multi-user.target
```

Then enable and start:

```bash
sudo systemctl enable duitku-bot
sudo systemctl start duitku-bot
sudo systemctl status duitku-bot
```

## Scripts

```bash
npm run dev        # Development with hot reload (tsx watch)
npm run start      # Production start (tsx)
npm run typecheck  # TypeScript type checking
npm run build      # Compile TypeScript
```

## License

MIT
