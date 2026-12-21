'use strict';

const cors = require('cors');
const helmet = require('helmet');

const isRailway = Boolean(process.env.RAILWAY_PUBLIC_DOMAIN || process.env.RAILWAY_ENVIRONMENT_ID);
const hstsEnabled = process.env.ENVIRONMENT !== 'DEVELOPMENT';

const exactPaths = [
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
const securityHeaders = helmet({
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
function configureRailwayProxy(req, res, next) {
    if (req.app.get('trust proxy') === false) {
        req.app.set('trust proxy', 1);
    }
    next();
}

function setPermissionsPolicy(req, res, next) {
    res.set('Permissions-Policy', 'camera=(), geolocation=(), microphone=()');
    next();
}

function checkAllowedPath(req, res, next) {
    const path = req.path.toLowerCase();
    const matchesExactPath = exactPaths.some(exactPath =>
        path === exactPath || (exactPath !== '/' && path === `${exactPath}/`)
    );

    if (matchesExactPath || allowedPathPrefixes.some(prefix => path === prefix || path.startsWith(`${prefix}/`))) {
        return next();
    }

    return res.status(404).json({ error: 'Not found' });
}

const Security = [];
if (isRailway) { Security.push(configureRailwayProxy); }
Security.push(securityHeaders, setPermissionsPolicy);
Security.push(checkAllowedPath);
Security.push(cors({ origin: 'https://trian.gr' }));

module.exports = Security;
