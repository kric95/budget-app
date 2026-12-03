import { createContext, useContext } from 'react'

export const SessionContext = createContext<{ logout: () => void }>({ logout: () => {} })

export function useSession() {
  return useContext(SessionContext)
}
