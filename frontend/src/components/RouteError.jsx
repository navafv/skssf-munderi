import { useRouteError } from 'react-router'
import { Button, ErrorState, NetworkError, PageContainer } from './ui'

export function RouteError({ standalone = false }) {
  const failure = useRouteError()
  const state = navigator.onLine ? <ErrorState title={failure?.status === 404 ? 'Page not found' : 'Unable to open this page'}
      description="Reload the workspace or return to the home page."
      action={<><Button onClick={() => window.location.reload()}>Reload portal</Button>
        <Button href="/" tone="secondary">Go home</Button></>} />
    : <NetworkError retry={() => window.location.reload()} />
  return standalone ? <PageContainer as="main" className="shell-content">{state}</PageContainer> : state
}
