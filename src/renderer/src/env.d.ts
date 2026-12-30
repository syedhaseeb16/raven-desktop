/// <reference types="vite/client" />
import type { RavenApi } from '../../preload/index'
declare global {
  interface Window { raven: RavenApi }
}
