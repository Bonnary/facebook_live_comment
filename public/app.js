// WebSocket connection
let ws = null;
let comments = [];
let filteredComments = [];
let selectedComments = new Set();

// DOM elements
const liveUrlInput = document.getElementById('liveUrl');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const filterInput = document.getElementById('filterInput');
const sortSelect = document.getElementById('sortSelect');
const selectAllBtn = document.getElementById('selectAllBtn');
const deselectAllBtn = document.getElementById('deselectAllBtn');
const exportPdfBtn = document.getElementById('exportPdfBtn');
const printBtn = document.getElementById('printBtn');
const commentsContainer = document.getElementById('commentsContainer');
const totalCount = document.getElementById('totalCount');
const filteredCount = document.getElementById('filteredCount');
const selectedCount = document.getElementById('selectedCount');
const status = document.getElementById('status');

// Initialize WebSocket
function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    
    ws = new WebSocket(wsUrl);
    
    ws.onopen = () => {
        console.log('WebSocket connected');
    };
    
    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        
        switch(data.type) {
            case 'NEW_COMMENT':
                addComment(data.comment);
                break;
            case 'SCRAPING_STARTED':
                updateStatus('running', 'Scraping...');
                break;
            case 'SCRAPING_STOPPED':
                updateStatus('idle', 'Stopped');
                break;
            case 'ERROR':
                updateStatus('error', 'Error');
                showNotification(data.message, 'error');
                break;
        }
    };
    
    ws.onerror = (error) => {
        console.error('WebSocket error:', error);
        updateStatus('error', 'Connection Error');
    };
    
    ws.onclose = () => {
        console.log('WebSocket disconnected');
        updateStatus('idle', 'Disconnected');
    };
}

// Start scraping
function startScraping() {
    const url = liveUrlInput.value.trim();
    
    if (!url) {
        showNotification('Please enter a Facebook Live URL', 'error');
        return;
    }
    
    if (!url.includes('facebook.com')) {
        showNotification('Please enter a valid Facebook URL', 'error');
        return;
    }
    
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type: 'START_SCRAPING',
            url: url
        }));
        
        startBtn.disabled = true;
        stopBtn.disabled = false;
        liveUrlInput.disabled = true;
        
        // Clear existing comments
        comments = [];
        selectedComments.clear();
        renderComments();
    } else {
        showNotification('WebSocket not connected. Please refresh the page.', 'error');
    }
}

// Stop scraping
function stopScraping() {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type: 'STOP_SCRAPING'
        }));
        
        startBtn.disabled = false;
        stopBtn.disabled = true;
        liveUrlInput.disabled = false;
    }
}

// Add comment to list
function addComment(comment) {
    comments.unshift(comment); // Add to beginning
    applyFilters();
}

// Apply filters and sorting
function applyFilters() {
    const filterText = filterInput.value.toLowerCase().trim();
    
    filteredComments = comments.filter(comment => {
        if (!filterText) return true;
        return comment.author.toLowerCase().includes(filterText) ||
               comment.text.toLowerCase().includes(filterText);
    });
    
    // Apply sorting
    const sortBy = sortSelect.value;
    if (sortBy === 'oldest') {
        filteredComments.reverse();
    }
    
    renderComments();
}

// Render comments
function renderComments() {
    if (filteredComments.length === 0) {
        if (comments.length === 0) {
            commentsContainer.innerHTML = `
                <div class="empty-state">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                    </svg>
                    <p>No comments yet. Enter a Facebook Live URL and start scraping!</p>
                </div>
            `;
        } else {
            commentsContainer.innerHTML = `
                <div class="empty-state">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                    </svg>
                    <p>No comments match your filter.</p>
                </div>
            `;
        }
    } else {
        commentsContainer.innerHTML = filteredComments.map(comment => 
            createCommentHTML(comment)
        ).join('');
    }
    
    updateStats();
}

// Create comment HTML
function createCommentHTML(comment) {
    const isSelected = selectedComments.has(comment.id);
    const timestamp = new Date(comment.timestamp).toLocaleString();
    const initials = comment.author.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
    
    return `
        <div class="comment-item ${isSelected ? 'selected' : ''}" data-id="${comment.id}">
            <div class="comment-checkbox">
                <input type="checkbox" 
                       ${isSelected ? 'checked' : ''} 
                       onchange="toggleComment('${comment.id}')">
            </div>
            <div class="comment-avatar">
                ${comment.avatarUrl ? 
                    `<img src="${comment.avatarUrl}" alt="${comment.author}">` :
                    `<div class="avatar-placeholder">${initials}</div>`
                }
            </div>
            <div class="comment-content">
                <div class="comment-author">${escapeHtml(comment.author)}</div>
                <div class="comment-text">${escapeHtml(comment.text)}</div>
                <div class="comment-timestamp">${timestamp}</div>
            </div>
        </div>
    `;
}

// Toggle comment selection
function toggleComment(commentId) {
    if (selectedComments.has(commentId)) {
        selectedComments.delete(commentId);
    } else {
        selectedComments.add(commentId);
    }
    renderComments();
}

// Select all filtered comments
function selectAll() {
    filteredComments.forEach(comment => {
        selectedComments.add(comment.id);
    });
    renderComments();
}

// Deselect all comments
function deselectAll() {
    selectedComments.clear();
    renderComments();
}

// Export to PDF
async function exportToPDF() {
    if (selectedComments.size === 0) {
        showNotification('Please select at least one comment to export', 'error');
        return;
    }
    
    const selectedData = comments.filter(c => selectedComments.has(c.id));
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    // Title
    doc.setFontSize(18);
    doc.text('Facebook Live Comments', 20, 20);
    
    doc.setFontSize(10);
    doc.text(`Exported: ${new Date().toLocaleString()}`, 20, 28);
    doc.text(`Total Comments: ${selectedData.length}`, 20, 34);
    
    let y = 45;
    const pageHeight = doc.internal.pageSize.height;
    const marginBottom = 20;
    
    selectedData.forEach((comment, index) => {
        // Check if we need a new page
        if (y > pageHeight - marginBottom - 30) {
            doc.addPage();
            y = 20;
        }
        
        // Comment number
        doc.setFontSize(10);
        doc.setFont(undefined, 'bold');
        doc.text(`#${index + 1}`, 20, y);
        
        // Author
        doc.setFont(undefined, 'bold');
        doc.text(comment.author, 35, y);
        y += 6;
        
        // Text (with word wrap)
        doc.setFont(undefined, 'normal');
        const textLines = doc.splitTextToSize(comment.text, 170);
        doc.text(textLines, 35, y);
        y += (textLines.length * 5) + 3;
        
        // Timestamp
        doc.setFontSize(8);
        doc.setTextColor(128);
        doc.text(new Date(comment.timestamp).toLocaleString(), 35, y);
        doc.setTextColor(0);
        
        y += 10;
        
        // Separator line
        doc.setDrawColor(200);
        doc.line(20, y, 190, y);
        y += 8;
    });
    
    doc.save(`facebook-comments-${Date.now()}.pdf`);
    showNotification('PDF exported successfully!', 'success');
}

// Print selected comments
function printSelected() {
    if (selectedComments.size === 0) {
        showNotification('Please select at least one comment to print', 'error');
        return;
    }
    
    // Temporarily hide non-selected comments
    const allCommentItems = document.querySelectorAll('.comment-item');
    allCommentItems.forEach(item => {
        const commentId = item.dataset.id;
        if (!selectedComments.has(commentId)) {
            item.classList.add('hidden');
        }
    });
    
    window.print();
    
    // Restore visibility
    allCommentItems.forEach(item => {
        item.classList.remove('hidden');
    });
}

// Update statistics
function updateStats() {
    totalCount.textContent = comments.length;
    filteredCount.textContent = filteredComments.length;
    selectedCount.textContent = selectedComments.size;
}

// Update status
function updateStatus(statusClass, text) {
    status.className = `stat-value status-${statusClass}`;
    status.textContent = text;
}

// Show notification
function showNotification(message, type = 'info') {
    alert(message); // Simple alert for now
    console.log(`[${type.toUpperCase()}] ${message}`);
}

// Escape HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Event listeners
startBtn.addEventListener('click', startScraping);
stopBtn.addEventListener('click', stopScraping);
filterInput.addEventListener('input', applyFilters);
sortSelect.addEventListener('change', applyFilters);
selectAllBtn.addEventListener('click', selectAll);
deselectAllBtn.addEventListener('click', deselectAll);
exportPdfBtn.addEventListener('click', exportToPDF);
printBtn.addEventListener('click', printSelected);

// Enter key on URL input
liveUrlInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        startScraping();
    }
});

// Initialize
connectWebSocket();
updateStatus('idle', 'Idle');
