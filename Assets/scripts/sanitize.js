import DOMPurify from 'https://cdn.jsdelivr.net/npm/dompurify@3.2.6/dist/purify.es.mjs';

const REVIEW_CONFIG = {
    ALLOWED_TAGS: ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'ul', 'ol', 'li', 'a', 'span', 'h1', 'h2', 'h3', 'blockquote'],
    ALLOWED_ATTR: ['href', 'target', 'class'],
};

DOMPurify.addHook('afterSanitizeAttributes', node => {
    if (node.tagName === 'A' && node.getAttribute('target')) {
        node.setAttribute('rel', 'noopener noreferrer');
    }
});

export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Rich-text review HTML (from Quill) or plain text, made safe for innerHTML.
export function sanitizeReviewHtml(html) {
    if (html == null) return '';
    const s = String(html);
    if (!/<[a-z!/]/i.test(s)) return escapeHtml(s).replace(/\n/g, '<br>');
    return DOMPurify.sanitize(s, REVIEW_CONFIG);
}

// Only http(s) image URLs; anything else (javascript:, data:, etc.) becomes ''.
export function safeUrl(url) {
    const s = String(url ?? '').trim();
    return /^https?:\/\//i.test(s) ? escapeHtml(s) : '';
}

// Never show an email address as a public display name.
export function publicName(name, fallback = 'Anonymous') {
    const s = String(name ?? '').trim();
    if (!s) return fallback;
    return s.includes('@') ? fallback : s;
}
