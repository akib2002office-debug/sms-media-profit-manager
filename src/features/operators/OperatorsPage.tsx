import { useAuth } from '../../app/providers/AuthProvider'
import { logActivity } from '../../lib/activity/logActivity'
import { useCallback, useEffect, useState } from 'react'
import { Search, Plus, Pencil, Power, Users } from 'lucide-react'
import PageHeader from '../../components/shared/PageHeader'
import { supabase } from '../../lib/supabase/client'

type Operator = {
    id: string
    name: string
    is_active: boolean
    created_at: string
}

function OperatorsPage() {
    const { user } = useAuth()
    const [operators, setOperators] = useState<Operator[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [search, setSearch] = useState('')
    const [filter, setFilter] = useState<'all' | 'active' | 'inactive'>('all')
    const [name, setName] = useState('')
    const [editingId, setEditingId] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    const loadOperators = useCallback(async () => {
        setLoading(true)
        setError('')

        const { data, error } = await supabase
            .from('operators')
            .select('id, name, is_active, created_at')
            .order('name', { ascending: true })

        if (error) {
            setError(error.message)
        } else {
            setOperators(data ?? [])
        }

        setLoading(false)
    }, [])

    useEffect(() => {
        void loadOperators()
    }, [loadOperators])

    const resetForm = () => {
        setName('')
        setEditingId(null)
    }

    const saveOperator = async () => {
        const cleanName = name.trim()

        if (!cleanName) {
            setError('Enter an operator name.')
            return
        }

        const duplicate = operators.some(
            (operator) =>
                operator.name.toLowerCase() === cleanName.toLowerCase() &&
                operator.id !== editingId
        )

        if (duplicate) {
            setError('An operator with this name already exists.')
            return
        }

        setSaving(true)
        setError('')

        const previousOperator = editingId
            ? operators.find((operator) => operator.id === editingId)
            : undefined

        const result = editingId
            ? await supabase
                .from('operators')
                .update({ name: cleanName })
                .eq('id', editingId)
                .select('id')
                .single()
            : await supabase
                .from('operators')
                .insert({ name: cleanName, is_active: true })
                .select('id')
                .single()

        if (result.error) {
            setError(
                result.error.code === '23505'
                    ? 'An operator with this name already exists.'
                    : result.error.message
            )
        } else {
            if (user) {
                void logActivity({
                    userId: user.id,
                    action: editingId ? 'operator.renamed' : 'operator.created',
                    entityType: 'operator',
                    entityId: result.data.id,
                    details: editingId
                        ? {
                            oldName: previousOperator?.name,
                            newName: cleanName,
                        }
                        : {
                            name: cleanName,
                        },
                }).catch((error) => {
                    console.error('Activity logging failed:', error)
                })
            }

            resetForm()
            await loadOperators()
        }

        setSaving(false)
    }

    const toggleStatus = async (operator: Operator) => {
        setError('')

        const newStatus = !operator.is_active

        const { error } = await supabase
            .from('operators')
            .update({ is_active: newStatus })
            .eq('id', operator.id)

        if (error) {
            setError(error.message)
            return
        }

        if (user) {
            void logActivity({
                userId: user.id,
                action: newStatus ? 'operator.activated' : 'operator.deactivated',
                entityType: 'operator',
                entityId: operator.id,
                details: {
                    name: operator.name,
                    previousStatus: operator.is_active ? 'active' : 'inactive',
                    newStatus: newStatus ? 'active' : 'inactive',
                },
            }).catch((error) => {
                console.error('Activity logging failed:', error)
            })
        }

        await loadOperators()
    }

    const startEditing = (operator: Operator) => {
        setEditingId(operator.id)
        setName(operator.name)
        setError('')
    }

    const filteredOperators = operators.filter((operator) => {
        const matchesSearch = operator.name
            .toLowerCase()
            .includes(search.toLowerCase())

        const matchesFilter =
            filter === 'all' ||
            (filter === 'active' && operator.is_active) ||
            (filter === 'inactive' && !operator.is_active)

        return matchesSearch && matchesFilter
    })

    const activeCount = operators.filter((item) => item.is_active).length
    const inactiveCount = operators.length - activeCount

    return (
        <section className="space-y-6">
            <PageHeader
                title="Operators"
                description="Manage the operator master list used in SMS calculations."
            />

            <div className="grid gap-4 sm:grid-cols-3">
                {[
                    { label: 'Total operators', value: operators.length },
                    { label: 'Active operators', value: activeCount },
                    { label: 'Inactive operators', value: inactiveCount },
                ].map((item) => (
                    <div key={item.label} className="rounded-xl border border-slate-200 bg-white p-4">
                        <p className="text-sm text-slate-500">{item.label}</p>
                        <p className="mt-2 text-2xl font-semibold">{item.value}</p>
                    </div>
                ))}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="font-semibold">
                    {editingId ? 'Rename operator' : 'Add operator'}
                </h2>

                <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                    <input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder="Enter operator name"
                        maxLength={100}
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                    />

                    <button
                        type="button"
                        onClick={() => void saveOperator()}
                        disabled={saving || !name.trim()}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                    >
                        <Plus size={16} />
                        {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add operator'}
                    </button>

                    {editingId && (
                        <button
                            type="button"
                            onClick={resetForm}
                            className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm"
                        >
                            Cancel
                        </button>
                    )}
                </div>

                {error && (
                    <p role="alert" className="mt-3 text-sm text-red-600">
                        {error}
                    </p>
                )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <h2 className="font-semibold">Operator directory</h2>

                    <div className="relative">
                        <Search size={16} className="absolute left-3 top-3 text-slate-400" />
                        <input
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Search operators"
                            className="rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 text-sm"
                        />
                    </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                    {(['all', 'active', 'inactive'] as const).map((value) => (
                        <button
                            key={value}
                            type="button"
                            onClick={() => setFilter(value)}
                            className={`rounded-lg px-3 py-2 text-sm capitalize ${filter === value
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                        >
                            {value}
                        </button>
                    ))}
                </div>

                {loading ? (
                    <p className="py-10 text-center text-sm text-slate-500">
                        Loading operators...
                    </p>
                ) : filteredOperators.length === 0 ? (
                    <div className="py-12 text-center">
                        <Users className="mx-auto text-slate-400" size={28} />
                        <p className="mt-3 text-sm font-medium">No operators found</p>
                        <p className="mt-1 text-xs text-slate-500">
                            Add an operator or change your search.
                        </p>
                    </div>
                ) : (
                    <div className="mt-4 overflow-x-auto">
                        <table className="w-full min-w-[550px] text-left text-sm">
                            <thead>
                                <tr className="border-b text-xs uppercase text-slate-500">
                                    <th className="px-3 py-3">Operator</th>
                                    <th className="px-3 py-3">Status</th>
                                    <th className="px-3 py-3">Created</th>
                                    <th className="px-3 py-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredOperators.map((operator) => (
                                    <tr key={operator.id} className="border-b last:border-0">
                                        <td className="px-3 py-4 font-medium">{operator.name}</td>
                                        <td className="px-3 py-4">
                                            <span className={`rounded-full px-2.5 py-1 text-xs ${operator.is_active
                                                    ? 'bg-emerald-50 text-emerald-700'
                                                    : 'bg-slate-100 text-slate-500'
                                                }`}>
                                                {operator.is_active ? 'Active' : 'Inactive'}
                                            </span>
                                        </td>
                                        <td className="px-3 py-4 text-slate-500">
                                            {new Date(operator.created_at).toLocaleDateString()}
                                        </td>
                                        <td className="px-3 py-4">
                                            <div className="flex justify-end gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => startEditing(operator)}
                                                    title="Rename"
                                                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                                                >
                                                    <Pencil size={16} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => void toggleStatus(operator)}
                                                    title={operator.is_active ? 'Deactivate' : 'Activate'}
                                                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                                                >
                                                    <Power size={16} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </section>
    )
}

export default OperatorsPage
