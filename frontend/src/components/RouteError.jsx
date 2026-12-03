import { useRouteError } from 'react-router'
import { Button, ErrorState } from './ui'

export function RouteError() {
  const failure = useRouteError()
  return <main className="main-content">
    <ErrorState title={failure?.status === 404 ? 'Page not found' : 'Unable to open this page'}
      description={navigator.onLine ? 'Reload the portal or return to the home page.' : 'Reconnect to open this workspace.'}
      action={<><Button onClick={() => window.location.reload()}>Reload portal</Button>
        <Button href="/" tone="secondary">Go home</Button></>} />
  </main>
}
