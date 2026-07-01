// Reads your Notion session cookies LOCALLY (nothing is sent anywhere except the
// optional getSpaces call to notion.so itself to resolve your user id).

const NOTION = 'https://www.notion.so';
const NOTION_SITES = ['https://www.notion.so', 'https://notion.so'];
const $ = (id) => document.getElementById(id);

// Promisified chrome.cookies.getAll that never rejects.
function getAll(query) {
  return new Promise((resolve) => {
    try {
      chrome.cookies.getAll(query, (cookies) => {
        void chrome.runtime.lastError; // swallow benign "no cookies" lastError noise
        resolve(Array.isArray(cookies) ? cookies : []);
      });
    } catch (_e) {
      resolve([]);
    }
  });
}

// Robustly find a Notion cookie by name. chrome.cookies.get({url,name}) is too
// narrow: it does strict host matching and only sees UNPARTITIONED cookies, so a
// cookie that's clearly visible in DevTools can still come back null. We handle:
//   - www vs apex, and host-only (notion.so) vs domain (.notion.so) cookies
//   - partitioned cookies (CHIPS) that chrome.cookies.get() can't see by default
async function getCookie(name) {
  // 1) Unpartitioned cookies on notion.so or any subdomain.
  let matches = await getAll({ name, domain: 'notion.so' });

  // 2) Partitioned (CHIPS) cookies keyed to Notion as the top-level site.
  if (!matches.length) {
    for (const topLevelSite of NOTION_SITES) {
      const part = await getAll({ name, domain: 'notion.so', partitionKey: { topLevelSite } });
      if (part.length) { matches = part; break; }
    }
  }

  // 3) Last resort: scan everything the extension can see and keep notion.so.
  if (!matches.length) {
    const all = await getAll({ name });
    matches = all.filter((c) => (c.domain || '').includes('notion.so'));
  }

  if (!matches.length) return null;
  // If duplicates exist (e.g. apex + subdomain), prefer the longest value —
  // token_v2 is a long string, unlikely to collide with a stub.
  matches.sort((a, b) => (b.value ? b.value.length : 0) - (a.value ? a.value.length : 0));
  return matches[0].value || null;
}

async function userIdFromApi() {
  try {
    const r = await fetch(`${NOTION}/api/v3/getSpaces`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    if (!r.ok) return '';
    const data = await r.json();
    return Object.keys(data)[0] || '';
  } catch (e) {
    return '';
  }
}

async function load() {
  $('status').textContent = 'Reading cookies…';
  $('out').value = '';
  const token = await getCookie('token_v2');
  if (!token) {
    $('status').textContent =
      '⚠ No token_v2 found. Make sure you are logged in at notion.so, then click Refresh.';
    return;
  }
  let userId = await getCookie('notion_user_id');
  if (!userId) userId = await userIdFromApi();

  $('out').value = `NOTION_TOKEN_V2=${token}\nNOTION_USER_ID=${userId || ''}`;
  $('status').textContent = userId
    ? '✓ Found token + user id. Click “Copy .env”.'
    : '✓ Found token (user id unknown — that field is optional). Click “Copy .env”.';
}

$('copy').addEventListener('click', async () => {
  const out = $('out');
  if (!out.value) return;
  try {
    await navigator.clipboard.writeText(out.value);
    $('status').textContent = '📋 Copied to clipboard.';
  } catch (e) {
    out.select();
    document.execCommand('copy');
    $('status').textContent = '📋 Copied (fallback).';
  }
});

$('refresh').addEventListener('click', load);
load();
