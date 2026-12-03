import { X } from 'lucide-react'
import { createContext, useContext, useState } from 'react'
import { Alert, IconButton } from './ui'

const ToastContext = createContext(null)

export function ToastProvider({ children }) {
  const [notice, setNotice] = useState(null)
  return (
    <ToastContext.Provider value={setNotice}>
      {children}
      {notice && <div className="toast"><Alert tone={notice.tone ?? 'success'}
        action={<IconButton label="Dismiss notification" icon={X} onClick={() => setNotice(null)} />}>{notice.message}</Alert></div>}
    </ToastContext.Provider>
  )
}

export function useToast() { return useContext(ToastContext) }
