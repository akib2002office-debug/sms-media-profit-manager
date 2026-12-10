import { logActivity } from '../../lib/activity/logActivity'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, Pencil, RefreshCw, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase/client'
import { useAuth } from '../../app/providers/AuthProvider'

type DraftRecord = {
    id: string
    name: string | null
    draft_data: {
        version?: number
        form?: {
            calculationType?: string
            totalPhoneNumbers?: number
            operators?: { smsParts?: number }[]
        }
    }
    updated_at: string
    created_at: string
}

function formatDate(value: string) {
    return new Date(value).toLocaleString()
}

function DraftsPage() {
    const { user } = useAuth()
    const navigate = useNavigate()

    const [drafts, setDrafts] = useState<DraftRecord[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [deletingId, setDeletingId] = useState<string | null>(null)

    const loadDrafts = useCallback(async () => {
        if (!user) {
            setDrafts([])
            setLoading(false)
            return
        }

        setLoading(true)
        setError('')

        const { data, error: fetchError } = await supabase
            .from('drafts')
            .select('id, name, draft_data, updated_at, created_at')
            .eq('created_by', user.id)
            .order('updated_at', { ascending: false })

        if (fetchError) {
            setError(fetchError.message)
            setDrafts([])
        } else {
            setDrafts((data ?? []) as DraftRecord[])
        }

        setLoading(false)
    }, [user])

    useEffect(() => {
        void loadDrafts()
    }, [loadDrafts])

    function openDraft(draft: DraftRecord) {
        navigate(`/calculations/new?draftId=${draft.id}`)
    }

    async function deleteDraft(draft: DraftRecord) {
        const confirmed = window.confirm(
            `Delete "${draft.name || 'Untitled draft'}"? This cannot be undone.`,
        )

        if (!confirmed || !user) return

        setDeletingId(draft.id)
        setError('')

        const { error: deleteError } = await supabase
            .from('drafts')
            .delete()
            .eq('id', draft.id)
            .eq('created_by', user.id)

        if (deleteError) {
            setError(deleteError.message)
        } else {
            setDrafts((current) =>
                current.filter((item) => item.id !== draft.id),
            )

            void logActivity({
                userId: user.id,
                action: 'draft.deleted',
                entityType: 'draft',
                entityId: draft.id,
                details: {
                    name: draft.name || 'Untitled draft',
                },
            }).catch((error) => {
                console.error('Activity logging failed:', error)
            })
        }

        setDeletingId(null)
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
                        Drafts
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                        Continue unfinished calculations without affecting completed records.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={() => void loadDrafts()}
                    disabled={loading}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                    <RefreshCw size={16} />
                    Refresh
                </button>
            </div>

            {error && (
                <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                    {error}
                </p>
            )}

            {loading ? (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                    Loading drafts...
                </div>
            ) : drafts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                    <FileText className="mx-auto text-slate-400" size={32} />
                    <h3 className="mt-3 font-semibold text-slate-800">
                        No saved drafts
                    </h3>
                    <p className="mt-1 text-sm text-slate-500">
                        Save an unfinished calculation to find it here.
                    </p>
                    <button
                        type="button"
                        onClick={() => navigate('/calculations/new')}
                        className="mt-5 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-700"
                    >
                        New Calculation
                    </button>
                </div>
            ) : (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[700px] text-left text-sm">
                            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                                <tr>
                                    <th className="px-5 py-4 font-semibold">Draft</th>
                                    <th className="px-5 py-4 font-semibold">Phone Numbers</th>
                                    <th className="px-5 py-4 font-semibold">SMS Parts</th>
                                    <th className="px-5 py-4 font-semibold">Last Updated</th>
                                    <th className="px-5 py-4 text-right font-semibold">Actions</th>
                                </tr>
                            </thead>

                            <tbody className="divide-y divide-slate-100">
                                {drafts.map((draft) => {
                                    const form = draft.draft_data?.form
                                    const totalSmsParts = (form?.operators ?? []).reduce(
                                        (total, operator) =>
                                            total + (Number(operator.smsParts) || 0),
                                        0,
                                    )

                                    return (
                                        <tr key={draft.id} className="hover:bg-slate-50">
                                            <td className="px-5 py-4">
                                                <p className="font-medium text-slate-900">
                                                    {draft.name || 'Untitled draft'}
                                                </p>
                                                <p className="mt-1 text-xs text-slate-400">
                                                    {form?.calculationType === 'excel'
                                                        ? 'Excel import'
                                                        : 'Manual calculation'}
                                                </p>
                                            </td>

                                            <td className="px-5 py-4 tabular-nums text-slate-700">
                                                {(form?.totalPhoneNumbers ?? 0).toLocaleString()}
                                            </td>

                                            <td className="px-5 py-4 tabular-nums text-slate-700">
                                                {totalSmsParts.toLocaleString()}
                                            </td>

                                            <td className="px-5 py-4 text-slate-500">
                                                {formatDate(draft.updated_at)}
                                            </td>

                                            <td className="px-5 py-4">
                                                <div className="flex justify-end gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => openDraft(draft)}
                                                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-700"
                                                    >
                                                        <Pencil size={14} />
                                                        Continue
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => void deleteDraft(draft)}
                                                        disabled={deletingId === draft.id}
                                                        aria-label="Delete draft"
                                                        className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-3 py-2 text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                                    >
                                                        <Trash2 size={15} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    )
}

export default DraftsPage
