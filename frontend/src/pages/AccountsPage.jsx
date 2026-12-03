import { KeyRound, Pencil, Plus, Search, ShieldCheck, ShieldOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { FormError } from '../components/AuthForm'
import { ConfirmDialog, RowActions } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, Badge, Button, Card, Checkbox, DataTable, EmptyState, ErrorState, FilterBar, Input, Loading, PageHeader, Pagination, SearchField, Select, Skeleton, Textarea } from '../components/ui'
import { apiRequest } from '../lib/api'
import { useData } from '../lib/useData'
import { useAuth } from '../lib/auth'
import { roleNames } from '../lib/navigation'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

function newTemporaryPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')
}

const filtersDefault = { search: '', role: '', active: '', page: 1 }
const newAccount = {
  username: '', email: '', first_name: '', last_name: '',
  role: 'unit', organization_id: '', is_active: true,
}
const roleOptions = Object.entries(roleNames).map(([role, label]) => <option key={role} value={role}>{label}</option>)
const textFields = [
  ['username', 'Username', 'text', 150],
  ['email', 'Email', 'email', 254],
  ['first_name', 'First name', 'text', 150],
  ['last_name', 'Last name', 'text', 150],
]

function accountDraft({ organization, ...account }) {
  return { ...newAccount, ...Object.fromEntries(Object.keys(newAccount).filter((key) => key in account)
    .map((key) => [key, account[key]])), organization_id: String(organization.id) }
}

function AccountForm({ account, draft, setDraft, busy, error, onSave, onCancel, scope }) {
  const heading = useRef(null)
  useEffect(() => { heading.current?.focus() }, [account])
  function field(name, value) { setDraft((previous) => ({ ...previous, [name]: value })) }
  return <Card className="stack">
    <h2 ref={heading} tabIndex={-1}>{account.id ? 'Edit account' : 'Create account'}</h2>
    <FormError error={error} />
    <form className="stack" onSubmit={onSave}>
      <div className="form-grid">
        {textFields.map(([name, label, type, maxLength]) => (
          <Input key={name} {...{ name, label, type, maxLength }} autoComplete="off" value={draft[name]}
            onChange={(event) => field(name, event.target.value)} required={name === 'username'} />
        ))}
        {!scope && <Select label="Role" name="role" value={draft.role} onChange={(event) => {
          const role = event.target.value
          setDraft((previous) => ({ ...previous, role, organization_id: '' }))
        }}>{roleOptions}</Select>}
        {!scope && <OrganizationPicker key={draft.role} role={draft.role} selected={draft.organization_id}
          label={account.organization?.name} onSelect={(value) => field('organization_id', value)} />}

      </div>
      <Checkbox label="Active account" name="is_active" checked={draft.is_active}
        onChange={(event) => field('is_active', event.target.checked)} />
      <div className="actions">
        <Button type="submit" busy={busy}>{busy ? 'Saving…' : 'Save account'}</Button>
        <Button tone="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>
      </div>
    </form>
  </Card>
}

function OrganizationPicker({ role, selected, label, onSelect }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pickedName, setPickedName] = useState(label)
  const options = useData('accounts/organizations/?' + new URLSearchParams({ role, search, page }), { delay: search ? 250 : 0 })
  const rows = options.data?.results || []
  return <div className="stack compact-stack">
    <SearchField label="Find an organization" value={search} maxLength={150}
      onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
    <Select label="Organization" value={selected} required onChange={(event) => {
      const item = rows.find((row) => String(row.id) === event.target.value)
      if (item) setPickedName(item.name)
      onSelect(event.target.value)
    }}>
      <option value="">Select an organization</option>
      {selected && !rows.some((item) => String(item.id) === selected) && <option value={selected}>{pickedName || `Organization #${selected}`}</option>}
      {rows.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.code}){item.status === 'active' ? '' : ` · ${item.status}`}</option>)}
    </Select>
    {options.data?.count > 20 && <Pagination {...options.data} {...{ page }} onChange={setPage} />}
    {!options.data && !options.error && <Loading label="Loading organizations…" />}
    {options.error && <Button tone="secondary" onClick={options.reload}>Retry organization search</Button>}
  </div>
}

export function AccountsPage({ scope }) {
  const root = scope ? `organizations/${scope.kind}s/${scope.id}/accounts/` : 'accounts/'
  const { user, restore } = useAuth()
  const toast = useToast()
  const [filters, setFilters] = useState(filtersDefault)
  const [revision, setRevision] = useState(0)
  const [list, setList] = useState(null)
  const [listError, setListError] = useState(null)
  const [editing, setEditing] = useState(null)
  const [draft, setDraft] = useState(null)
  const [decision, setDecision] = useState(null)
  const [reason, setReason] = useState('')
  const [actionError, setActionError] = useState(null)
  const [password, setPassword] = useState(null)
  const { busy, submit } = useSubmission()
  const dirty = Boolean(editing && JSON.stringify(editing.initial) !== JSON.stringify(draft))
  const { confirm, dialog } = useUnsaved(dirty)
  const { confirm: discardReason } = useUnsaved(Boolean(decision && reason))

  useEffect(() => {
    const controller = new AbortController()
    setList(null)
    setListError(null)
    const query = new URLSearchParams(filters)
    apiRequest(`${root}?${query}`, { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setList(result)
    }).catch((error) => {
      if (!controller.signal.aborted) setListError(error)
    })
    return () => controller.abort()
  }, [root, filters, revision])

  function openForm(account) {
    confirm(() => {
      const initial = account ? accountDraft(account) : scope
        ? { ...newAccount, role: scope.kind, organization_id: String(scope.id) } : newAccount
      setActionError(null)
      setDecision(null)
      setEditing({ ...account, initial })
      setDraft(initial)
    })
  }

  function ask(account, kind) {
    confirm(() => {
      setEditing(null)
      setActionError(null)
      setReason(''); setDecision({ account, kind })
    })
  }

  function refresh() { setRevision((value) => value + 1) }

  function save(fields, account, statusOnly = false) {
    submit(async () => {
      setActionError(null)
      try {
        const temporary = account.id ? null : newTemporaryPassword()
        const response = await apiRequest(account.id ? `${root}${account.id}/` : root, {
          method: account.id ? 'PATCH' : 'POST',
          body: temporary ? { ...fields, temporary_password: temporary } : fields,
        })
        const saved = response.account ?? response
        if (temporary) setPassword({ username: saved.username, value: temporary })
        else toast({ message: statusOnly ? `${saved.username} ${saved.is_active ? 'activated' : 'suspended'}.` : `Saved account for ${saved.username}.` })
        setDecision(null)
        setEditing(null)
        refresh()
        if (saved.id === user.id) await restore(undefined, true)
      } catch (error) { setActionError(error) }
    })
  }

  function confirmAction() {
    const { account, kind } = decision
    if (kind === 'save') { save({ ...draft, reason }, account); return }
    if (kind === 'status') { save({ is_active: !account.is_active, ...(account.is_active ? { reason } : {}) }, account, true); return }
    submit(async () => {
      setActionError(null)
      try {
        const temporary = newTemporaryPassword()
        await apiRequest(`${root}${account.id}/reset-password/`, { method: 'POST', body: { temporary_password: temporary, reason } })
        setPassword({ username: account.username, value: temporary })
        setDecision(null)
        refresh()
      } catch (error) { setActionError(error) }
    })
  }

  function submitForm(event) {
    event.preventDefault()
    if (busy) return
    if (editing.id && editing.is_active && !draft.is_active) {
      setActionError(null)
      setReason(''); setDecision({ account: editing, kind: 'save' })
    } else save(draft, editing)
  }

  const columns = [
    { key: 'username', label: 'Account', rowHeader: true, render: (account) => <><strong>{account.username}</strong>{account.email && <small>{account.email}</small>}</> },
    { key: 'role', label: 'Role', render: (account) => roleNames[account.role] },
    { key: 'organization', label: 'Organization', render: (account) => account.organization.name },
    { key: 'status', label: 'Status', render: (account) => <Badge tone={account.is_active ? 'success' : 'warning'}>{account.is_active ? 'Active' : 'Suspended'}</Badge> },
    { key: 'actions', label: 'Actions', render: (account) => <RowActions label={`Actions for ${account.username}`}>{(close) => <>
      <button type="button" className="menu-item" disabled={busy} onClick={() => { close(); openForm(account) }}><Pencil aria-hidden="true" />Edit account</button>
      {account.id !== user.id && <button type="button" className="menu-item" disabled={busy} onClick={() => { close(); ask(account, 'reset') }}><KeyRound aria-hidden="true" />Reset password</button>}
      <button type="button" className="menu-item" disabled={busy} onClick={() => { close(); ask(account, 'status') }}>
        {account.is_active ? <ShieldOff aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
        {account.is_active ? 'Suspend account' : 'Activate account'}
      </button>
    </>}</RowActions> },
  ]
  const reset = decision?.kind === 'reset'
  const activate = decision?.kind === 'status' && !decision.account.is_active
  const verb = reset ? 'Reset password for' : activate ? 'Activate' : 'Suspend'

  return <section className="stack">
    {scope ? <SectionHeader title="Accounts" actions={<Button icon={Plus} disabled={busy} onClick={() => openForm(null)}>Create account</Button>} />
      : <PageHeader title="Accounts" description="Manage access for Zone, Cluster and Unit teams."
        actions={<Button icon={Plus} disabled={busy} onClick={() => openForm(null)}>Create account</Button>} />}
    {password && <Alert tone="success" action={<Button tone="quiet" onClick={() => setPassword(null)}>Dismiss</Button>}>
      <strong>Temporary password for {password.username}</strong>
      <p>Share it privately. It is displayed here once.</p>
      <code className="temporary-password">{password.value}</code>
    </Alert>}
    {editing && <AccountForm account={editing} {...{ draft, setDraft, scope, busy }}
      error={actionError} onSave={submitForm} onCancel={() => confirm(() => setEditing(null))} />}
    <FilterBar onSubmit={(event) => {
      event.preventDefault()
      setFilters({ ...Object.fromEntries(new FormData(event.currentTarget)), page: 1 })
    }}>
      <SearchField label="Search accounts" name="search" placeholder="Name, username or email" maxLength={150} />
      {!scope && <Select label="Role" name="role"><option value="">All roles</option>{roleOptions}</Select>}
      <Select label="Status" name="active"><option value="">All statuses</option><option value="true">Active</option><option value="false">Suspended</option></Select>
      <Button type="submit" tone="secondary" icon={Search}>Apply filters</Button>
    </FilterBar>
    {listError && <ErrorState description={listError.message}
      action={<Button tone="secondary" onClick={() => setFilters((value) => ({ ...value, page: 1 }))}>Reload accounts</Button>} />}
    {!list && !listError && <Skeleton label="Loading accounts…" />}
    {list?.results.length === 0 && <EmptyState title="No accounts found" description="Try a different search or filter." />}
    {list?.results.length > 0 && <Card className="directory">
      <DataTable label="Accounts directory" rows={list.results} columns={columns} />
      <Pagination page={filters.page} {...list} onChange={(page) => setFilters((value) => ({ ...value, page }))} />
    </Card>}
    {decision && <ConfirmDialog title={`${verb} ${decision.account.username}?`}
      description={reset ? 'The existing password and sessions will be invalidated.' : activate ? 'This account can sign in again if its organization is active.' : 'This account will lose access and its sessions will be invalidated.'}
      confirmLabel={reset ? 'Reset password' : activate ? 'Activate account' : 'Suspend account'}
      destructive={!activate} busy={busy} disabled={!activate && !reason.trim()} onConfirm={confirmAction}
      onClose={() => discardReason(() => { setDecision(null); setActionError(null); setReason('') })}><FormError error={actionError} />
      {!activate && <Textarea label="Reason" value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} />}
    </ConfirmDialog>}
    {dialog}
  </section>
}
