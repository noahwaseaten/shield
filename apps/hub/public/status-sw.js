// A service worker that only looks after page loads: when one fails, times out or hits a hosting limit, it shows
// a page that says whether it is the visitor's internet or the site, and links to the status page.
// Registered by status-guard.js (data-sw), which passes the project's name and status page in this file's address.
importScripts("/status-guard.js");
