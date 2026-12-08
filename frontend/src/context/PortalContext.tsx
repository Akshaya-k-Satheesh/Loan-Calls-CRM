import { createContext, useContext, type ReactNode } from 'react'

/**
 * Which shell a page is rendered in. The same page components serve the desktop admin portal,
 * the mobile admin portal (/admin-mobile) and the staff portal; this context tells them
 * how to build links and whether to use the compact mobile presentation.
 */
export type PortalKind = 'admin' | 'admin-mobile' | 'staff'

interface Portal {
  kind: PortalKind
  base: string
  mobile: boolean
  to: (path: string) => string
}

const PortalContext = createContext<Portal>({ kind: 'admin', base: '/admin', mobile: false, to: (p) => `/admin${p}` })

export function PortalProvider({ kind, children }: { kind: PortalKind; children: ReactNode }) {
  const base = `/${kind}`
  const value: Portal = {
    kind,
    base,
    mobile: kind === 'admin-mobile',
    to: (path: string) => `${base}${path.startsWith('/') ? path : `/${path}`}`.replace(/\/$/, '') || base,
  }
  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const usePortal = () => useContext(PortalContext)
