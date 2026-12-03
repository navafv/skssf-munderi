import { useEffect, useState } from 'react'
import { Field, FormError } from '../components/AuthForm'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'

const roles = { zone: 'Zone', cluster: 'Cluster', unit: 'Unit' }
const filtersDefault = { search: '', role: '', active: '', page: 1 }
const newAccount = {
  username: '', email: '', first_name: '', last_name: '',
  role: 'unit', organization_id: '', is_active: true,
}

function AccountForm({ account, organizations, busy, error, onSave, onCancel }) {
  const [role, setRole] = useState(account.role)
  const [organizationId, setOrganizationId] = useState(String(account.organization_id))
  const choices = organizations?.[role] ?? []
  return (
    <form className="message-panel max-w-none grid gap-4" onSubmit={onSave}>
      <h2 className="text-xl font-semibold">{account.id ? 'Edit account' : 'Create account'}</h2>
      <FormError error={error} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Username" name="username" defaultValue={account.username} maxLength={150} required />
        <Field label="Email" name="email" type="email" defaultValue={account.email} maxLength={254} />
        <Field label="First name" name="first_name" defaultValue={account.first_name} maxLength={150} />
        <Field label="Last name" name="last_name" defaultValue={account.last_name} maxLength={150} />
        <Field label="Role">
          <select className="field" name="role" value={role} onChange={(event) => {
            setRole(event.target.value)
            setOrganizationId('')
          }}>
            {Object.entries(roles).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </Field>
        <Field label="Organization">
          <select className="field" name="organization_id" required value={organizationId}
            onChange={(event) => setOrganizationId(event.target.value)}>
            <option value="">Select an organization</option>
            {choices.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.name} ({choice.code}){choice.status === 'active' ? '' : ` · ${choice.status}`}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input name="is_active" type="checkbox" defaultChecked={account.is_active} />
        Active account
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button className="button mt-0" disabled={busy || !organizations}>
          {busy ? 'Saving…' : 'Save account'}
        </button>
        <button type="button" className="nav-link" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  )
}

export function AccountsPage() {
  const { user, restore } = useAuth()
  const [filters, setFilters] = useState(filtersDefault)
  const [revision, setRevision] = useState(0)
  const [list, setList] = useState(null)
  const [listError, setListError] = useState(null)
  const [organizations, setOrganizations] = useState(null)
  const [editing, setEditing] = useState(null)
  const [resetting, setResetting] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    setList(null)
    setListError(null)
    const query = new URLSearchParams(filters)
    apiRequest(`accounts/?${query}`, { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setList(result)
    }).catch((error) => {
      if (!controller.signal.aborted) setListError(error)
    })
    return () => controller.abort()
  }, [filters, revision])

  async function openForm(account) {
    setResetting(null)
    setNotice(null)
    setActionError(null)
    setEditing(account ? { ...account, organization_id: account.organization.id } : newAccount)
    try {
      setOrganizations(await apiRequest('accounts/organizations/'))
    } catch (error) {
      setActionError(error)
    }
  }

  async function save(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    fields.is_active = fields.is_active === 'on'
    setBusy(true)
    setActionError(null)
    try {
      const response = await apiRequest(editing.id ? `accounts/${editing.id}/` : 'accounts/', {
        method: editing.id ? 'PATCH' : 'POST',
        body: fields,
      })
      const saved = response.account ?? response
      setNotice({ message: `Saved account for ${saved.username}.`, password: response.temporary_password })
      setEditing(null)
      setRevision((value) => value + 1)
      if (saved.id === user.id) await restore(undefined, true)
    } catch (error) {
      setActionError(error)
    } finally {
      setBusy(false)
    }
  }

  async function resetPassword() {
    setBusy(true)
    setActionError(null)
    try {
      const response = await apiRequest(`accounts/${resetting.id}/reset-password/`, { method: 'POST' })
      setNotice({ message: `Password reset for ${resetting.username}.`, password: response.temporary_password })
      setResetting(null)
      setRevision((value) => value + 1)
    } catch (error) {
      setActionError(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Accounts</h1>
        <button className="button mt-0" disabled={busy} onClick={() => openForm(null)}>Create account</button>
      </div>
      {notice && (
        <div className="rounded-xl border border-line bg-tint p-4">
          <p role="status">{notice.message}</p>
          {notice.password && (
            <>
              <p className="mt-2 text-sm">Share this temporary password privately. It is displayed here once.</p>
              <code className="mt-1 block select-all break-all font-semibold">{notice.password}</code>
            </>
          )}
          <button className="nav-link mt-2" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      )}
      {editing && (
        <AccountForm key={editing.id ?? 'new'} account={editing} organizations={organizations}
          busy={busy} error={actionError} onSave={save} onCancel={() => setEditing(null)} />
      )}
      {resetting && (
        <div className="message-panel grid gap-3">
          <h2 className="text-lg font-semibold">Reset password for {resetting.username}?</h2>
          <p>The existing password and sessions will be invalidated.</p>
          <FormError error={actionError} />
          <div className="flex flex-wrap gap-2">
            <button className="button mt-0" onClick={resetPassword} disabled={busy}>Reset password</button>
            <button className="nav-link" onClick={() => setResetting(null)} disabled={busy}>Cancel</button>
          </div>
        </div>
      )}
      <form className="grid items-end gap-3 rounded-panel border border-line bg-surface p-4 sm:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault()
          setFilters({ ...Object.fromEntries(new FormData(event.currentTarget)), page: 1 })
        }}>
        <Field label="Search" name="search" type="search" maxLength={150} />
        <Field label="Role">
          <select className="field" name="role">
            <option value="">All roles</option>
            {Object.entries(roles).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </Field>
        <Field label="Status">
          <select className="field" name="active">
            <option value="">All statuses</option>
            <option value="true">Active</option>
            <option value="false">Suspended</option>
          </select>
        </Field>
        <button className="button mt-0 justify-center">Apply filters</button>
      </form>
      {listError && (
        <div>
          <FormError error={listError} />
          <button className="nav-link mt-2" onClick={() => setFilters((value) => ({ ...value, page: 1 }))}>Reload accounts</button>
        </div>
      )}
      {!list && !listError && <p role="status">Loading accounts…</p>}
      {list?.results.length === 0 && <p>No accounts match these filters.</p>}
      {list?.results.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-panel border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-tint">
                <tr>{['Account', 'Role', 'Organization', 'Status', 'Actions'].map((label) => (
                  <th key={label} className="px-4 py-3" scope="col">{label}</th>
                ))}</tr>
              </thead>
              <tbody>
                {list.results.map((account) => (
                  <tr key={account.id} className="border-b border-line last:border-0">
                    <th className="px-4 py-3" scope="row">{account.username}</th>
                    <td className="px-4 py-3">{roles[account.role]}</td>
                    <td className="px-4 py-3">{account.organization.name}</td>
                    <td className="px-4 py-3">{account.is_active ? 'Active' : 'Suspended'}</td>
                    <td className="whitespace-nowrap px-3 py-1">
                      <button className="nav-link" disabled={busy} onClick={() => openForm(account)}>Edit</button>
                      {account.id !== user.id && (
                        <button className="nav-link" disabled={busy} onClick={() => {
                          setEditing(null)
                          setActionError(null)
                          setNotice(null)
                          setResetting(account)
                        }}>Reset password</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav className="flex flex-wrap items-center gap-2" aria-label="Account pages">
            <button className="nav-link" disabled={!list.previous}
              onClick={() => setFilters((value) => ({ ...value, page: value.page - 1 }))}>Previous</button>
            <span className="text-sm text-muted">Page {filters.page} · {list.count} accounts</span>
            <button className="nav-link" disabled={!list.next}
              onClick={() => setFilters((value) => ({ ...value, page: value.page + 1 }))}>Next</button>
          </nav>
        </>
      )}
    </section>
  )
}
