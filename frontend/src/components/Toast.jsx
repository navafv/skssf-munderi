import { X } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { Alert, IconButton } from './ui'

const ToastContext = createContext(null)

export function ToastProvider({ children }) {
  const { user } = useAuth()
  const owner = user ? `${user.id}:${user.role}:${user.organization.id}:${user.must_change_password}` : 'signed-out'
  const [current, setCurrent] = useState(null)
  const notify = useCallback((notice) => setCurrent({ owner, notice }), [owner])
  const notice = current?.owner === owner ? current.notice : null
  useEffect(() => {
    setCurrent((old) => old?.owner === owner ? old : null)
  }, [owner])
  return (
    <ToastContext.Provider value={notify}>
      {children}
      {notice && <div className="toast"><Alert tone={notice.tone ?? 'success'}
        action={<IconButton label="Dismiss notification" icon={X} onClick={() => setCurrent(null)} />}>{notice.message}</Alert></div>}
    </ToastContext.Provider>
  )
}

export function useToast() { return useContext(ToastContext) }
