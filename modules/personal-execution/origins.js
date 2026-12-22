/** Where the unified workspace runs. Empty means the same origin as this server. */
export const appUrl=(process.env.CHRONOSYNC_APP_URL||'').replace(/\/+$/,'');
export const secureCookie=appUrl.startsWith('https://')?'; Secure':'';
/** Only these pages may call an endpoint that changes something. */
export const allowedOrigins=new Set(['http://127.0.0.1:5174','http://127.0.0.1:5175','http://127.0.0.1:5176',...(appUrl?[new URL(appUrl).origin]:[])]);
