// Chromium/Node network codes
// (net::ERR_NETWORK_CHANGED, ECONNRESET…) never reach the screen: they become one plain message the renderer
// recognises (renderer api.ts NET_ERR) to queue and retry quietly; any other low-level code becomes a generic one.
export const OFFLINE_MSG = 'No connection – check your internet and try again.'
const NET_CODE = /ERR_(INTERNET|NETWORK|NAME_NOT_RESOLVED|NAME_RESOLUTION|CONNECTION|TIMED_OUT|ADDRESS_UNREACHABLE|PROXY|TUNNEL|SOCKET|EMPTY_RESPONSE)|Failed to fetch|ECONNRESET|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|socket hang up|fetch failed/i
export const friendlyError = (msg: string) => NET_CODE.test(msg) ? OFFLINE_MSG : /net::ERR_|\bERR_[A-Z_]{4,}\b/.test(msg) ? 'Something went wrong – please try again.' : msg
