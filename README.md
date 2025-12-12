# Facebook Live Comment Scraper

A real-time web application for scraping and monitoring Facebook Live video comments with filtering, export, and print capabilities.

## Features

- 🎥 Real-time comment scraping from Facebook Live videos
- Filter comments by text or author name
- ✅ Select multiple comments for export
- 📄 Export selected comments to PDF
- 🖨️ Print selected comments
- 📊 Live statistics (total, filtered, selected counts)
- 🎨 Beautiful, responsive UI

## Prerequisites

- [Bun](https://bun.sh) runtime installed
- Facebook account credentials (cookies saved)

## Installation

```bash
# Install dependencies
bun install
```

## Setup Facebook Cookies

Before scraping, you need to save your Facebook cookies:

```bash
# Run the cookie saver script
bun run save-cookies

# Follow the prompts to log in to Facebook
# Cookies will be saved to fb_cookies.json
```

Alternatively, you can set environment variables:

```bash
FACEBOOK_EMAIL=your_email FACEBOOK_PASSWORD=your_password bun run save-cookies
```

## Usage

1. **Start the server:**

```bash
bun run start
```

2. **Open the web app:**

Navigate to `http://localhost:3000` in your browser

3. **Scrape comments:**

- Enter a Facebook Live video URL
- Click "Start Scraping"
- Comments will appear in real-time

4. **Filter and export:**

- Use the filter box to search comments
- Select comments with checkboxes
- Export to PDF or print selected comments

## Project Structure

```
facebook_live_comment/
├── src/
│   ├── server.ts          # Express server with WebSocket
│   ├── scraper.ts         # Puppeteer-based comment scraper
│   ├── save_cookies.ts    # Cookie authentication helper
│   └── index.ts           # (legacy file)
├── public/
│   ├── index.html         # Frontend UI
│   ├── styles.css         # Styling
│   └── app.js            # Frontend logic & WebSocket client
├── fb_cookies.json        # Saved Facebook cookies (generated)
└── package.json
```

## API

### WebSocket Messages

**Client → Server:**

```json
{
  "type": "START_SCRAPING",
  "url": "https://www.facebook.com/..."
}
```

```json
{
  "type": "STOP_SCRAPING"
}
```

**Server → Client:**

```json
{
  "type": "NEW_COMMENT",
  "comment": {
    "id": "unique_id",
    "author": "John Doe",
    "text": "Great stream!",
    "timestamp": "2025-12-11T10:30:00.000Z",
    "avatarUrl": "https://..."
  }
}
```

## Technologies

- **Backend:** Bun, Express, WebSocket (ws)
- **Scraping:** Puppeteer
- **Frontend:** Vanilla JavaScript, HTML5, CSS3
- **PDF Export:** jsPDF

## Notes

- Facebook's HTML structure may change; scraper selectors might need updates
- Use responsibly and respect Facebook's Terms of Service
- Rate limiting and anti-bot measures may affect scraping
- Keep `fb_cookies.json` secure and don't commit to version control

## License

Private project - All rights reserved
