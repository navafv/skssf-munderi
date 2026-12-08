import { Eye, EyeOff, KeyRound, Pencil, Plus, ShieldCheck, ShieldOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { fieldError, FormError } from '../components/AuthForm'
import { DirectorySearch, useDirectoryQuery } from '../components/DirectorySearch'
import { OrganizationPicker } from '../components/OrganizationPicker'
import { BottomSheet, ConfirmDialog, RowActions } from '../components/overlays'
import { useToast } from '../components/Toast'
import { AccessDenied, Alert, Button, Card, Checkbox, DataTable, EmptyState, ErrorState, FilterBar, FormActions, Input, NetworkError, PageHeader, Pagination, SectionHeader, Select, Skeleton, StatusIndicator, Textarea } from '../components/ui'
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

const newAccount = {
  username: '', email: '', first_name: '', last_name: '',
  role: 'unit', organization_id: '', is_active: true,
}
const roleOptions = Object.entries(roleNames).map(([role, label]) => <option key={role} value={role}>{label}</option>)
const profileFields = [
  ['email', 'Email', 'email', 254],
  ['first_name', 'First name', 'text', 150],
  ['last_name', 'Last name', 'text', 150],
]

function accountDraft({ organization, ...account }) {
  return { ...newAccount, ...Object.fromEntries(Object.keys(newAccount).filter((key) => key in account)
    .map((key) => [key, account[key]])), organization_id: String(organization.id) }
}

function AccountForm({ account, draft, setDraft, busy, error, onSave, onCancel, scope, zone }) {
  const [selectedOrganization, setSelectedOrganization] = useState(account.organization ?? null)
  const sameOrganization = String(selectedOrganization?.id) === draft.organization_id
  const eligibility = scope ? scope.accountEligibility : draft.role === 'zone' ? zone : sameOrganization ? selectedOrganization : null
  const needsEligibleOrganization = draft.is_active && eligibility?.eligible_for_active_account !== true
  const suspensionProtected = account.is_active && account.capabilities?.suspend !== true
  const roleProtected = account.id && account.capabilities?.change_role !== true
  function field(name, value) { setDraft((previous) => ({ ...previous, [name]: value })) }
  return <BottomSheet title={account.id ? 'Edit account' : 'Create account'} onClose={onCancel} busy={busy}>
    <form className="stack" onSubmit={(event) => {
      if (needsEligibleOrganization || !draft.organization_id) { event.preventDefault(); return }
      onSave(event)
    }}>
      <FormError error={error} />
      <fieldset className="form-grid" disabled={busy}>
        <Input label="Username" name="username" maxLength={150} autoComplete="off" value={draft.username}
          error={fieldError(error, 'username')} onChange={(event) => field('username', event.target.value)} required />
        {!scope && <Select label="Role" name="role" value={draft.role} disabled={Boolean(roleProtected)}
          hint={roleProtected ? account.capabilities?.role_change_reason || account.capabilities?.suspension_reason || undefined : undefined}
          onChange={(event) => {
            const role = event.target.value
            setSelectedOrganization(null)
            setDraft((previous) => ({ ...previous, role, organization_id: role === 'zone' ? String(zone.id) : '' }))
          }}>{roleOptions}</Select>}
        {!scope && draft.role === 'zone' && <p className="muted">{zone.name}</p>}
        {!scope && draft.role !== 'zone' && <OrganizationPicker key={`${draft.role}-${draft.is_active}`} role={draft.role} selected={draft.organization_id}
          accountAssignment={draft.is_active ? 'active' : 'inactive'}
          fieldError={fieldError(error, 'organization_id')}
          selectedOption={sameOrganization ? selectedOrganization : null} onSelect={(value, organization) => {
            setSelectedOrganization(organization ?? null)
            field('organization_id', value)
          }} />}

      </fieldset>
      {scope && <p className="muted">{roleNames[scope.kind]} · {scope.name}</p>}
      <details className="advanced-filters" open={profileFields.some(([name]) => fieldError(error, name)) || undefined}>
        <summary>Optional account details</summary>
        <div className="form-grid">
          {profileFields.map(([name, label, type, maxLength]) =>
            <Input key={name} {...{ name, label, type, maxLength }} autoComplete="off" value={draft[name]}
              error={fieldError(error, name)} disabled={busy} onChange={(event) => field(name, event.target.value)} />)}
        </div>
      </details>
      <Checkbox label="Active account" name="is_active" checked={draft.is_active} disabled={busy || suspensionProtected}
        onChange={(event) => field('is_active', event.target.checked)} />
      {suspensionProtected && account.capabilities?.suspension_reason && <p className="muted">{account.capabilities.suspension_reason}</p>}
      {draft.organization_id && eligibility?.ineligibility_reason && <Alert tone="warning">{eligibility.ineligibility_reason}</Alert>}
      <FormActions>
        <Button type="submit" busy={busy} disabled={needsEligibleOrganization || !draft.organization_id}>Save account</Button>
        <Button tone="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
      </FormActions>
    </form>
  </BottomSheet>
}

function TemporaryPassword({ password, close }) {
  const [shown, setShown] = useState(false)
  return <BottomSheet title="Temporary password" description={`Share this password privately with ${password.username}. It is available until you close this sheet.`}
    onClose={close} actions={<Button onClick={close}>Done</Button>}>
    <div className="stack compact-stack">
      <Button tone="outline" icon={shown ? EyeOff : Eye} aria-label="Toggle temporary password visibility" aria-pressed={shown} onClick={() => setShown((value) => !value)}>{shown ? 'Hide temporary password' : 'Show temporary password'}</Button>
      {shown && <code className="temporary-password" aria-label="Temporary password">{password.value}</code>}
    </div>
  </BottomSheet>
}

function AccountFilters({ values, update, clear, scoped }) {
  const [draft, setDraft] = useState({ role: values.role, active: values.active })
  useEffect(() => setDraft({ role: values.role, active: values.active }), [values.role, values.active])
  const activeFilters = []
  if (values.role) activeFilters.push({ key: 'role', label: 'Role', value: roleNames[values.role] || values.role })
  if (values.active) activeFilters.push({ key: 'active', label: 'Status', value: values.active === 'true' ? 'Active' : 'Suspended' })
  return <FilterBar label="Account filters" mobileSheet activeFilters={activeFilters} onClear={clear} onSubmit={(event) => {
    event.preventDefault()
    update({ ...draft, page: 1 })
  }}>
    {!scoped && <Select label="Role" value={draft.role} onChange={(event) => setDraft({ ...draft, role: event.target.value })}>
      <option value="">All roles</option>{roleOptions}</Select>}
    <Select label="Status" value={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.value })}>
      <option value="">All statuses</option><option value="true">Active</option><option value="false">Suspended</option>
    </Select>
    <Button type="submit" tone="secondary">Apply filters</Button>
  </FilterBar>
}

export function AccountsPage({ scope, embedded = false }) {
  const root = 'accounts/'
  const scopeParams = scope ? { organization_type: scope.kind, organization: scope.id } : {}
  const query = (params = {}) => '?' + new URLSearchParams({ ...scopeParams, ...params })
  const { user, restore } = useAuth()
  const zone = { ...user.organization, eligible_for_active_account: true }
  const toast = useToast()
  const { values: filters, update, clear } = useDirectoryQuery({
    search: '', active: '', page: 1, ...(!scope ? { role: '' } : {}),
  })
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

  const { data: list, error: listError, reload, refreshing } = useData(root + query(filters),
    { delay: filters.search.trim() ? 260 : 0, keepOnReload: true })

  function openForm(account) {
    confirm(() => {
      const initial = account ? accountDraft(account) : scope
        ? { ...newAccount, role: scope.kind, organization_id: String(scope.id),
          is_active: scope.accountEligibility?.eligible_for_active_account === true } : newAccount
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

  function refresh() { reload() }

  function save(fields, account, statusOnly = false) {
    submit(async () => {
      setActionError(null)
      try {
        const temporary = account.id ? null : newTemporaryPassword()
        const payload = { ...fields }
        if (payload.role === 'zone') delete payload.organization_id
        const response = await apiRequest((account.id ? `${root}${account.id}/` : root) + query(), {
          method: account.id ? 'PATCH' : 'POST',
          body: temporary ? { ...payload, temporary_password: temporary } : payload,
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
        await apiRequest(`${root}${account.id}/reset-password/` + query(), { method: 'POST', body: { temporary_password: temporary, reason } })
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
    { key: 'username', label: 'Account', rowHeader: true, render: (account) => <strong>{account.username}</strong> },
    { key: 'role', label: 'Role', render: (account) => roleNames[account.role] },
    ...(!scope ? [{ key: 'organization', label: 'Organization', render: (account) => account.organization.name }] : []),
    { key: 'status', label: 'Status', render: (account) => <StatusIndicator status={account.is_active ? 'active' : 'suspended'} /> },
    { key: 'actions', label: 'Actions', render: (account) => {
      if (refreshing) return <small className="muted">Refreshing…</small>
      const capabilities = account.capabilities
      const statusAllowed = account.is_active ? capabilities?.suspend === true : capabilities?.activate === true
      const reason = account.is_active ? capabilities?.suspension_reason : capabilities?.activation_reason
      if (capabilities?.edit !== true && capabilities?.reset_password !== true && !statusAllowed) {
        return <small>{capabilities?.management_reason || 'No management actions available.'}</small>
      }
      return <><RowActions label={`Actions for ${account.username}`}>{(close) => <>
        {capabilities?.edit === true && <button type="button" className="menu-item" disabled={busy}
          onClick={() => { close(); openForm(account) }}><Pencil aria-hidden="true" />Edit account</button>}
        {capabilities?.reset_password === true && <button type="button" className="menu-item" disabled={busy}
          onClick={() => { close(); ask(account, 'reset') }}><KeyRound aria-hidden="true" />Reset password</button>}
        {statusAllowed && <button type="button" className="menu-item" disabled={busy} onClick={() => { close(); ask(account, 'status') }}>
          {account.is_active ? <ShieldOff aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
          {account.is_active ? 'Suspend account' : 'Activate account'}
        </button>}
      </>}</RowActions>{reason && <small>{reason}</small>}</>
    } },
  ]
  const reset = decision?.kind === 'reset'
  const activate = decision?.kind === 'status' && !decision.account.is_active
  const verb = reset ? 'Reset password for' : activate ? 'Activate' : 'Suspend'
  if (listError?.status === 403) return <AccessDenied />

  return <section className="stack">
    {scope || embedded ? <SectionHeader title="Accounts" actions={<Button icon={Plus} disabled={busy} onClick={() => openForm(null)}>Create account</Button>} />
      : <PageHeader title="Accounts" description="Manage access for Zone, Cluster and Unit teams."
        actions={<Button icon={Plus} disabled={busy} onClick={() => openForm(null)}>Create account</Button>} />}
    {password && <TemporaryPassword password={password} close={() => setPassword(null)} />}
    {editing && <AccountForm key={editing.id ?? 'new'} account={editing} {...{ draft, setDraft, scope, busy, zone }}
      error={actionError} onSave={submitForm} onCancel={() => confirm(() => setEditing(null))} />}
    <DirectorySearch label="Search accounts" placeholder="Name, username or email"
      value={filters.search} onSearch={(search) => update({ search, page: 1 })} />
    <AccountFilters values={filters} {...{ update, clear }} scoped={Boolean(scope)} />
    {listError && (navigator.onLine ? <ErrorState description={listError.message}
      retry={() => filters.page === 1 ? reload() : update({ page: 1 })} /> : <NetworkError retry={reload} />)}
    {!list && !listError && <Skeleton label="Loading accounts…" />}
    {list?.results.length === 0 && <EmptyState title={filters.search || filters.role || filters.active ? 'No matching accounts' : 'No accounts yet'}
      action={filters.search || filters.role || filters.active ? <Button tone="ghost" onClick={clear}>Clear filters</Button> : undefined} />}
    {list?.results.length > 0 && <Card className="directory">
      <DataTable label="Accounts directory" rows={list.results} columns={columns} loading={refreshing} />
      <Pagination page={filters.page} {...list} onChange={(page) => update({ page })} />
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
