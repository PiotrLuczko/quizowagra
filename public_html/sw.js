var CACHE_NAME = 'quizowagra-v1';

var ASSETS = [
    '/',
    '/index.html',
    '/style.css',
    '/app.js',
    '/app-old.js',
    '/favicon.svg',
    '/questions.json',
    '/manifest.json',
    'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.2.2',
    'https://cdnjs.cloudflare.com/ajax/libs/crypto-js/4.2.0/crypto-js.min.js',
    'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap'
];

self.addEventListener('install', function (e) {
    e.waitUntil(
        caches.open(CACHE_NAME).then(function (cache) {
            return cache.addAll(ASSETS);
        }).then(function () {
            return self.skipWaiting();
        })
    );
});

self.addEventListener('activate', function (e) {
    e.waitUntil(
        caches.keys().then(function (names) {
            return Promise.all(
                names.filter(function (n) { return n !== CACHE_NAME; })
                     .map(function (n) { return caches.delete(n); })
            );
        }).then(function () {
            return self.clients.claim();
        })
    );
});

self.addEventListener('fetch', function (e) {
    e.respondWith(
        caches.match(e.request).then(function (cached) {
            if (cached) return cached;

            return fetch(e.request).then(function (response) {
                // Cache font files dynamically (fonts.gstatic.com)
                if (response.ok && e.request.url.indexOf('fonts.gstatic.com') !== -1) {
                    var clone = response.clone();
                    caches.open(CACHE_NAME).then(function (cache) {
                        cache.put(e.request, clone);
                    });
                }
                return response;
            });
        })
    );
});
