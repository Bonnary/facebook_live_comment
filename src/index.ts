import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import puppeteer, { Browser, Page } from 'puppeteer';
import fs from 'fs';
import path from 'path';

const app = express();
const port = 3000;

// Serve static files from public directory
app.use(express.static(path.join(process.cwd(), 'public')));

const server = createServer(app);
const wss = new WebSocketServer({ server });

let browser: Browser | null = null;
let page: Page | null = null;
let isScraping = false;
let scrapedCommentIds = new Set<string>();

// Load cookies
const loadCookies = async (page: Page) => {
    const cookiesPath = path.resolve(process.cwd(), 'fb_cookies.json');
    if (fs.existsSync(cookiesPath)) {
        const cookiesString = fs.readFileSync(cookiesPath, 'utf8');
        const cookies = JSON.parse(cookiesString);
        await page.setCookie(...cookies);
        console.log('Cookies loaded successfully.');
        return true;
    } else {
        console.log('No cookies found.');
        return false;
    }
};

wss.on('connection', (ws) => {
    console.log('Client connected');

    ws.on('message', async (message) => {
        try {
            const data = JSON.parse(message.toString());

            if (data.type === 'START_SCRAPING') {
                if (isScraping) {
                    ws.send(JSON.stringify({ type: 'ERROR', message: 'Already scraping' }));
                    return;
                }
                await startScraping(data.url, ws);
            } else if (data.type === 'STOP_SCRAPING') {
                await stopScraping();
                ws.send(JSON.stringify({ type: 'SCRAPING_STOPPED' }));
            }
        } catch (error) {
            console.error('Error processing message:', error);
            ws.send(JSON.stringify({ type: 'ERROR', message: 'Internal server error' }));
        }
    });

    ws.on('close', () => {
        console.log('Client disconnected');
        // Optional: stop scraping on disconnect? 
        // For now, let's keep it running or stop it if you prefer.
        // Usually better to stop if the controlling client leaves.
        stopScraping(); 
    });
});

async function startScraping(url: string, ws: WebSocket) {
    try {
        isScraping = true;
        scrapedCommentIds.clear();
        ws.send(JSON.stringify({ type: 'SCRAPING_STARTED' }));

        console.log('Launching browser...');
        browser = await puppeteer.launch({
            headless: false,
            defaultViewport: null,
            args: ['--start-maximized', '--no-sandbox', '--disable-setuid-sandbox', '--disable-notifications']
        });

        const pages = await browser.pages();
        const firstPage = pages[0];
        page = (pages.length > 0 && firstPage) ? firstPage : await browser.newPage();

        if (!page) {
            throw new Error('Could not create page');
        }

        // Pipe browser console logs to Node console for debugging
        page.on('console', msg => console.log('PAGE LOG:', msg.text()));

        // Load cookies
        const cookiesLoaded = await loadCookies(page);
        if (!cookiesLoaded) {
            ws.send(JSON.stringify({ type: 'ERROR', message: 'Cookies not found. Please run "npm run save-cookies" first.' }));
            await stopScraping();
            return;
        }

        console.log(`Navigating to ${url}`);
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });

        // Wait for user to interact (click play) if needed, or just wait for comments to load
        // We'll start the scraping loop immediately, but it might take a moment for comments to appear.
        
        scrapeLoop(ws);

    } catch (error: any) {
        console.error('Scraping error:', error);
        ws.send(JSON.stringify({ type: 'ERROR', message: error.message }));
        await stopScraping();
    }
}

async function stopScraping() {
    isScraping = false;
    if (browser) {
        await browser.close();
        browser = null;
        page = null;
    }
}

async function scrapeLoop(ws: WebSocket) {
    const currentPage = page;
    if (!isScraping || !currentPage) return;

    try {
        // This function runs in the browser context
        const newComments = await currentPage.evaluate((existingIds: string[]) => {
            const comments: any[] = [];
            // Selectors for Facebook Live comments
            // These are tricky and change often. We'll try a few common patterns.
            
            // Strategy: Look for elements that look like comments.
            // Often inside a list with role="log" or similar, or just div[role="article"]
            
            // Try to find the comment container first to narrow down
            // The chat container usually has a specific role or class, but it varies.
            // We will search for all potential comment elements.
            
            // Common selector for comments in live video:
            // div[role="article"] inside the chat area.
            // Sometimes aria-label="Comment by [Name]"
            
            const commentElements = document.querySelectorAll('div[role="article"]');
            
            commentElements.forEach((el) => {
                // Try to extract author and text
                // This is highly dependent on FB's current DOM structure
                
                // Author is usually in a span or anchor with a specific class or structure
                // Text is usually in a div or span
                
                // Let's try to get the text content and parse it, or look for specific aria-labels
                const ariaLabel = el.getAttribute('aria-label');
                let author = 'Unknown';
                let text = '';
                
                if (ariaLabel && ariaLabel.startsWith('Comment by')) {
                    // aria-label="Comment by John Doe; [text]" (sometimes)
                    // Or just "Comment by John Doe"
                    const parts = ariaLabel.split(';');
                    if (parts.length > 0 && parts[0]) {
                        author = parts[0].replace('Comment by ', '').trim();
                    }
                }
                
                // Fallback for author: look for the first link or strong text
                if (author === 'Unknown') {
                    const authorEl = el.querySelector('span > a, span > span'); // Very generic
                    if (authorEl) author = authorEl.textContent || 'Unknown';
                }

                // Clean up author name (remove timestamps)
                // Facebook sometimes includes relative time in the text content of the author element
                // e.g. "John Doe 1m", "Jane Smith about a minute ago"
                const timePatterns = [
                    /\s+\d+[mhdwys]$/, // 1m, 2h
                    /\s+\d+\s+(min|hr|day|week|year)s?(\s+ago)?$/, // 1 min ago
                    /\s+Just now$/i,
                    /\s+about a minute ago$/i,
                    /\s+a few seconds ago$/i,
                    /\s+Yesterday$/i,
                    /\s+\d+:\d+\s*(AM|PM)?$/i
                ];

                for (const pattern of timePatterns) {
                    author = author.replace(pattern, '').trim();
                }

                // Text extraction
                // The comment text is often in a div with dir="auto"
                const textEl = el.querySelector('div[dir="auto"]');
                if (textEl) {
                    text = textEl.textContent || '';
                } else {
                    // Fallback: get all text and remove author
                    text = el.textContent || '';
                    if (text.startsWith(author)) {
                        text = text.substring(author.length).trim();
                    }
                }
                
                // Generate a simple ID based on content if no real ID is found
                // Facebook usually has data-ft or similar attributes, but let's use a hash of content for simplicity if needed
                // Ideally we find a unique ID.
                // Sometimes there is no easy ID. We'll use author + text + timestamp approximation
                
                if (text && author) {
                    const id = `${author}-${text}`; // Simple ID for deduplication
                    
                    // Check if we already have this comment
                    // Note: existingIds is passed from Node context, but Set isn't serializable directly as is.
                    // We'll pass an array of IDs.
                    
                    if (!existingIds.includes(id)) {
                        comments.push({
                            id,
                            author,
                            text,
                            timestamp: new Date().toISOString() // Approximate time
                        });
                    }
                }
            });
            
            return comments;
        }, Array.from(scrapedCommentIds));

        if (newComments.length > 0) {
            newComments.forEach((c: any) => scrapedCommentIds.add(c.id));
            
            // Send each new comment
            newComments.forEach((comment: any) => {
                ws.send(JSON.stringify({
                    type: 'NEW_COMMENT',
                    comment
                }));
            });
        }

    } catch (error) {
        console.error('Error in scrape loop:', error);
    }

    // Schedule next scrape
    if (isScraping) {
        setTimeout(() => scrapeLoop(ws), 2000); // Poll every 2 seconds
    }
}

server.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});
