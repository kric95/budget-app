import { useState } from 'react'
import type { BudgetData } from './types'
import { clearConnection, loadConnection, type Connection } from './storage/connection'
import { DataProvider } from './state/DataContext'
import { ToastProvider } from './ui'
import { Shell } from './layout/Shell'
import { ErrorScreen, LoadingScreen } from './layout/StatusScreens'
import Connect from './pages/Connect'
import { SessionContext } from './state/session'

/** Forbindelses-gate → data → layout med router. */
export default function App() {
  const [connection, setConnection] = useState<Connection | null>(() => loadConnection())
  const [localData, setLocalData] = useState<BudgetData | null>(null)

  const logout = () => {
    clearConnection()
    setLocalData(null)
    setConnection(null)
  }

  return (
    <ToastProvider>
      {!connection ? (
        <Connect
          onConnected={setConnection}
          onLocal={(data, conn) => {
            setLocalData(data)
            setConnection(conn)
          }}
        />
      ) : (
        <SessionContext.Provider value={{ logout }}>
          <DataProvider
            key={`${connection.mode}:${connection.owner}/${connection.repo}:${connection.personId}:${connection.role}`}
            connection={connection}
            initialData={localData ?? undefined}
            renderStatus={(s, reload) =>
              s.kind === 'loading' ? <LoadingScreen /> : <ErrorScreen state={s} onRetry={reload} onLogout={logout} />
            }
          >
            <Shell />
          </DataProvider>
        </SessionContext.Provider>
      )}
    </ToastProvider>
  )
}
