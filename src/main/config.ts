// Build-time settings. Organisation-specific values come from a .env file (copy .env.example); none are required.
const env = import.meta.env

export const CONFIG = {
  DEFAULT_SERVER: env.MAIN_VITE_DEFAULT_SERVER ?? '', // prefilled workspace URL on the sign-in screen
  UPDATE_DOC: env.MAIN_VITE_UPDATE_DOC ?? '', // plain-text URL whose first x.y.z is the latest version; empty = no update check
  DOWNLOAD_URL: env.MAIN_VITE_DOWNLOAD_URL ?? '', // where to get new installers (used when UPDATE_DOC has no link)
  SOCKET_PATH: '/socket.io',
  RAVEN_PAGE: '/raven', // Raven's web app page: holds csrf_token and the site name
  MAX_FILE_SIZE: 26214400,
  SESSION_PARTITION: 'persist:raven'
}
