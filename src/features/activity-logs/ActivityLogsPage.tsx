
import { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshCw, Search, ShieldCheck } from 'lucide-react'
import PageHeader from '../../components/shared/PageHeader'
import { supabase } from '../../lib/supabase/client'

type ActivityLogRow = {
  id: string
  user_id: string | null
  action: string
  entity_type: string | null
  entity_id: string | null
  details: Record<string, unknown>
  created_at: string
}

const dateTime = (value: string) =>
  new Date(value).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

export default function ActivityLogsPage() {
  const [logs, setLogs] = useState<ActivityLogRow[]>([])
  const [search, setSearch] = useState('')
  const [actionFilter, setActionFilter] = useState('all')
  const [entityFilter, setEntityFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<ActivityLogRow | null>(null)

  const loadLogs = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const allLogs: ActivityLogRow[] = []
      const pageSize = 1000

      for (let from = 0; ; from += pageSize) {
        const { data, error: queryError } = await supabase
          .from('activity_logs')
          .select('id, user_id, action, entity_type, entity_id, details, created_at')
          .order('created_at', { ascending: false })
          .range(from, from + pageSize - 1)

        if (queryError) throw queryError

        const page = (data ?? []) as ActivityLogRow[]
        allLogs.push(...page)

        if (page.length < pageSize) break
      }

      setLogs(allLogs)
    } catch (queryError) {
      setError(
        queryError instanceof Error
          ? queryError.message
          : 'Unable to load activity logs.',
      )
      setLogs([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadLogs()
  }, [loadLogs])

  const actions = useMemo(
    () => [...new Set(logs.map((log) => log.action))].sort(),
    [logs],
  )

  const entityTypes = useMemo(
    () =>
      [...new Set(logs.map((log) => log.entity_type).filter(
        (value): value is string => Boolean(value),
      ))].sort(),
    [logs],
  )

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase()

    return logs.filter((log) => {
      const matchesSearch =
        !query ||
        log.action.toLowerCase().includes(query) ||
        (log.entity_type ?? '').toLowerCase().includes(query) ||
        (log.entity_id ?? '').toLowerCase().includes(query) ||
        (log.user_id ?? '').toLowerCase().includes(query) ||
        JSON.stringify(log.details).toLowerCase().includes(query)

      const matchesAction =
        actionFilter === 'all' || log.action === actionFilter

      const matchesEntity =
        entityFilter === 'all' || log.entity_type === entityFilter

      return matchesSearch && matchesAction && matchesEntity
    })
  }, [logs, search, actionFilter, entityFilter])

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Activity Logs"
          description="Review administrative actions and changes recorded in the system. Logs are read-only."
        />

        <button
          type="button"
          onClick={() => void loadLogs()}
          disabled={loading}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">Total recorded activities</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {logs.length.toLocaleString('en-BD')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">Matching activities</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {filteredLogs.length.toLocaleString('en-BD')}
          </p>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          Could not load activity logs: {error}
        </p>
      )}

      <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search actions, users, IDs or details..."
            className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 text-sm"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(event) => setActionFilter(event.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
        >
          <option value="all">All actions</option>
          {actions.map((action) => (
            <option key={action} value={action}>{action}</option>
          ))}
        </select>

        <select
          value={entityFilter}
          onChange={(event) => setEntityFilter(event.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
        >
          <option value="all">All entity types</option>
          {entityTypes.map((type) => (
            <option key={type} value={type}>{type}</option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[950px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Entity</th>
              <th className="px-4 py-3">User ID</th>
              <th className="px-4 py-3">Date and time</th>
              <th className="px-4 py-3 text-right">Details</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                  Loading activity logs...
                </td>
              </tr>
            ) : filteredLogs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                  <ShieldCheck size={22} className="mx-auto mb-2 text-slate-400" />
                  No matching activity records found.
                </td>
              </tr>
            ) : (
              filteredLogs.map((log) => (
                <tr key={log.id} className="border-t border-slate-100">
                  <td className="px-4 py-3">
                    <span className="font-medium text-slate-900">
                      {log.action}
                    </span>
                  </td>

                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-700">
                      {log.entity_type ?? '—'}
                    </p>
                    {log.entity_id && (
                      <p className="mt-1 max-w-[180px] truncate text-xs text-slate-400">
                        {log.entity_id}
                      </p>
                    )}
                  </td>

                  <td className="px-4 py-3 font-mono text-xs text-slate-500">
                    {log.user_id ?? '—'}
                  </td>

                  <td className="px-4 py-3 text-slate-600">
                    {dateTime(log.created_at)}
                  </td>

                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setSelected(log)}
                      className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selected && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-900">
                {selected.action}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {dateTime(selected.created_at)}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setSelected(null)}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50"
            >
              Close
            </button>
          </div>

          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">User ID</dt>
              <dd className="mt-1 break-all font-mono">{selected.user_id ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Entity type</dt>
              <dd className="mt-1">{selected.entity_type ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Entity ID</dt>
              <dd className="mt-1 break-all font-mono">{selected.entity_id ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Log ID</dt>
              <dd className="mt-1 break-all font-mono">{selected.id}</dd>
            </div>
          </dl>

          <div className="mt-5">
            <h4 className="mb-2 text-sm font-semibold">Additional details</h4>
            <pre className="overflow-x-auto rounded-lg bg-slate-50 p-4 text-xs text-slate-700">
              {JSON.stringify(selected.details, null, 2)}
            </pre>
          </div>
        </section>
      )}
    </section>
  )
}
