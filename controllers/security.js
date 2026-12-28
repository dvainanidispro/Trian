'use strict';

const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');

const isRailway = Boolean(process.env.RAILWAY_PUBLIC_DOMAIN || process.env.RAILWAY_ENVIRONMENT_ID);
const hstsEnabled = process.env.ENVIRONMENT !== 'DEVELOPMENT';

const exactAllowedPaths = [
    '/',
    '/health',
    '/trian.png',
    '/favicon.ico',
    '/profile',
    '/api/profile',
];

const allowedPathPrefixes = [
    '/show',
    '/api/all',
    '/api/filter',
    '/api/order',
    '/api/test',
    '/api/tree',
    '/api/update',
    '/api/validate',
    '/api/validatecustomer',
];

/**
 * Helmet middleware for setting security-related HTTP headers.
 * Defaults: https://www.npmjs.com/package/helmet
 */
const SecurityHeaders = helmet({
    contentSecurityPolicy: {
        useDefaults: false,
        directives: {
            defaultSrc: ["'none'"],
            baseUri: ["'none'"],
            formAction: ["'none'"],
            frameAncestors: ["'none'"],
            // Η εκτύπωση παραγγελίας χρησιμοποιεί inline CSS και το λογότυπο του API.
            // Οι σελίδες /show φορτώνουν το stylesheet του pretty-print-json από το jsDelivr.
            imgSrc: ["'self'", 'https://api.trian.gr'],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
        },
    },
    crossOriginOpenerPolicy: false,
    // Το λογότυπο του API φορτώνεται και από άλλα origins, π.χ. σε email παραγγελίας.
    crossOriginResourcePolicy: false,       // crossOriginResourcePolicy: { policy: "same-site" },  // CORP: same-origin (default) | same-site | cross-origin
    referrerPolicy: { policy: 'no-referrer' },
    strictTransportSecurity: hstsEnabled ? {
        maxAge: 31536000,
        includeSubDomains: false,
    } : false,
    xFrameOptions: { action: 'deny' },
    // Helmet 9 defaults: sets X-Content-Type-Options: nosniff, X-XSS-Protection: 0, and removes X-Powered-By.
});

// Φορτώνεται μόνο στο Railway
function ConfigureRailwayProxy(req, res, next) {
    if (req.app.get('trust proxy') === false) {
        req.app.set('trust proxy', 1);
    }
    next();
}

function SetPermissionsPolicy(req, res, next) {
    res.set('Permissions-Policy', 'camera=(), geolocation=(), microphone=()');
    next();
}

const ApiCors = cors({ origin: 'https://trian.gr', exposedHeaders: ['Retry-After'] });

const rateLimitOptions = {
    windowMs: 1000 * 60,    // Τα όρια καθορίζονται ανά 1 λεπτό
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests' },
    skip: req => req.method === 'OPTIONS',
};

// Μετρά τα 404 από το CheckAllowedPath και από τα routes. Μετά το όριο
// περιορίζει και τις έγκυρες κλήσεις της ίδιας IP μέχρι να λήξει το λεπτό.
const NotFoundLimiter = rateLimit({
    ...rateLimitOptions,
    limit: 15,
    identifier: 'not-found',
    requestPropertyName: 'notFoundRateLimit',
    skipSuccessfulRequests: true,
    requestWasSuccessful: (req, res) => res.statusCode !== 404,
    // Να ενεργοποιηθεί αν το front-end εμφανίζει ειδικό μήνυμα για το HTTP 429.
    // Ο NotFoundLimiter εκτελείται πριν από το ApiCors, οπότε χρειάζεται εδώ
    // το CORS για να διαβάσει το front-end το status και το Retry-After.
    // handler(req, res, next, options) {
    //     return ApiCors(req, res, error => {
    //         if (error) return next(error);
    //         return res.status(options.statusCode).json(options.message);
    //     });
    // },
});

// Κοινό όριο ανά IP για όλα τα επιτρεπόμενα paths, ανεξάρτητα από το status.
const ApiLimiter = rateLimit({
    ...rateLimitOptions,
    limit: 60,
    identifier: 'api',
});

function CheckAllowedPath(req, res, next) {
    const path = req.path.toLowerCase();
    const matchesExactPath = exactAllowedPaths.some(exactPath =>
        path === exactPath || (exactPath !== '/' && path === `${exactPath}/`)
    );

    if (matchesExactPath || allowedPathPrefixes.some(prefix => path === prefix || path.startsWith(`${prefix}/`))) {
        return next();
    }

    return res.status(404).json({ error: 'Not found' });
}

const Security = [];
if (isRailway) { Security.push(ConfigureRailwayProxy); }
Security.push(
    SecurityHeaders,
    SetPermissionsPolicy,
    NotFoundLimiter,
    CheckAllowedPath,
    ApiCors,
    ApiLimiter,
);

module.exports = Security;
