
import { useCallback, useEffect, useState } from 'react'
import {
  Plus,
  Save,
  Star,
  Pencil,
  Trash2,
  Layers,
  RefreshCw,
} from 'lucide-react'
import PageHeader from '../../components/shared/PageHeader'
import { useAuth } from '../../app/providers/AuthProvider'
import { supabase } from '../../lib/supabase/client'
import { logActivity } from '../../lib/activity/logActivity'

type Template = {
  id: string
  name: string
  is_default: boolean
  created_at: string
}

type MasterOperator = {
  id: string
  name: string
  is_active: boolean
}

type TemplateOperator = {
  id: string
  template_id: string
  operator_id: string
  rate: number
  sd_percentage: number
  operator_name: string
  is_active: boolean
}

type AssignmentDraft = {
  rate: string
  sdPercentage: string
}

function TemplatesPage() {
  const { user } = useAuth()
  const [templates, setTemplates] = useState<Template[]>([])
  const [operators, setOperators] = useState<MasterOperator[]>([])
  const [assignments, setAssignments] = useState<TemplateOperator[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState('')

  const [newTemplateName, setNewTemplateName] = useState('')
  const [editingName, setEditingName] = useState('')
  const [isRenaming, setIsRenaming] = useState(false)

  const [selectedOperatorId, setSelectedOperatorId] = useState('')
  const [newRate, setNewRate] = useState('')
  const [newSdPercentage, setNewSdPercentage] = useState('')

  const [drafts, setDrafts] = useState<Record<string, AssignmentDraft>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const selectedTemplate = templates.find(
    (template) => template.id === selectedTemplateId,
  )

  const selectedAssignments = assignments.filter(
    (assignment) => assignment.template_id === selectedTemplateId,
  )

  const assignedOperatorIds = new Set(
    selectedAssignments.map((assignment) => assignment.operator_id),
  )

  const availableOperators = operators.filter(
    (operator) => operator.is_active && !assignedOperatorIds.has(operator.id),
  )

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')

    const [templateResult, operatorResult, assignmentResult] =
      await Promise.all([
        supabase
          .from('operator_templates')
          .select('id, name, is_default, created_at')
          .order('created_at', { ascending: false }),

        supabase
          .from('operators')
          .select('id, name, is_active')
          .order('name'),

        supabase
          .from('template_operators')
          .select('id, template_id, operator_id, rate, sd_percentage')
          .order('created_at', { ascending: true }),
      ])

    if (templateResult.error) {
      setError(`Could not load templates: ${templateResult.error.message}`)
      setLoading(false)
      return
    }

    if (operatorResult.error) {
      setError(`Could not load operators: ${operatorResult.error.message}`)
      setLoading(false)
      return
    }

    if (assignmentResult.error) {
      setError(
        `Could not load template operators: ${assignmentResult.error.message}`,
      )
      setLoading(false)
      return
    }

    const masterOperators = operatorResult.data ?? []
    const operatorMap = new Map(
      masterOperators.map((operator) => [operator.id, operator]),
    )

    const loadedAssignments: TemplateOperator[] = (
      assignmentResult.data ?? []
    ).map((assignment) => {
      const operator = operatorMap.get(assignment.operator_id)

      return {
        ...assignment,
        rate: Number(assignment.rate),
        sd_percentage: Number(assignment.sd_percentage),
        operator_name: operator?.name ?? 'Unknown operator',
        is_active: operator?.is_active ?? false,
      }
    })

    const loadedTemplates = templateResult.data ?? []

    setTemplates(loadedTemplates)
    setOperators(masterOperators)
    setAssignments(loadedAssignments)

    setSelectedTemplateId((current) => {
      if (current && loadedTemplates.some((item) => item.id === current)) {
        return current
      }

      return (
        loadedTemplates.find((item) => item.is_default)?.id ??
        loadedTemplates[0]?.id ??
        ''
      )
    })

    setLoading(false)
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const clearFeedback = () => {
    setError('')
    setSuccess('')
  }

  const createTemplate = async () => {
    clearFeedback()

    const name = newTemplateName.trim()

    if (!name) {
      setError('Enter a template name.')
      return
    }

    setSaving(true)

    const { data, error: insertError } = await supabase
      .from('operator_templates')
      .insert({ name })
      .select('id, name, is_default, created_at')
      .single()

    if (insertError) {
      setError(
        insertError.code === '23505'
          ? 'A template with this information already exists.'
          : `Could not create template: ${insertError.message}`,
      )
    } else {
      if (user) {
        void logActivity({
          userId: user.id,
          action: 'template.created',
          entityType: 'template',
          entityId: data.id,
          details: { name: data.name },
        })
      }

      setTemplates((current) => [data, ...current])
      setSelectedTemplateId(data.id)
      setNewTemplateName('')
      setSuccess('Template created successfully.')
    }

    setSaving(false)
  }

  const renameTemplate = async () => {
    clearFeedback()

    if (!selectedTemplate) return

    const name = editingName.trim()

    if (!name) {
      setError('Template name cannot be empty.')
      return
    }

    setSaving(true)

    const previousName = selectedTemplate.name
    const { data, error: updateError } = await supabase
      .from('operator_templates')
      .update({ name })
      .eq('id', selectedTemplate.id)
      .select('id')
      .single()

    if (updateError) {
      setError(`Could not rename template: ${updateError.message}`)
    } else {
      if (user) {
        void logActivity({
          userId: user.id,
          action: 'template.renamed',
          entityType: 'template',
          entityId: data.id,
          details: { oldName: previousName, newName: name },
        })
      }

      setTemplates((current) =>
        current.map((template) =>
          template.id === selectedTemplate.id
            ? { ...template, name }
            : template,
        ),
      )
      setIsRenaming(false)
      setSuccess('Template renamed successfully.')
    }

    setSaving(false)
  }

  const setDefaultTemplate = async () => {
    clearFeedback()

    if (!selectedTemplate || selectedTemplate.is_default) return

    setSaving(true)

    const previousDefault = templates.find((item) => item.is_default)

    // Clear the old default first because the database has a unique
    // partial index allowing only one default template.
    if (previousDefault) {
      const { error: clearError } = await supabase
        .from('operator_templates')
        .update({ is_default: false })
        .eq('id', previousDefault.id)

      if (clearError) {
        setError(`Could not change the default template: ${clearError.message}`)
        setSaving(false)
        return
      }
    }

    const { error: setErrorResult } = await supabase
      .from('operator_templates')
      .update({ is_default: true })
      .eq('id', selectedTemplate.id)

    if (setErrorResult) {
      // Restore the previous default if the new default could not be set.
      if (previousDefault) {
        await supabase
          .from('operator_templates')
          .update({ is_default: true })
          .eq('id', previousDefault.id)
      }

      setError(`Could not set default template: ${setErrorResult.message}`)
      await loadData()
      setSaving(false)
      return
    }

    if (user) {
      void logActivity({
        userId: user.id,
        action: 'template.default_changed',
        entityType: 'template',
        entityId: selectedTemplate.id,
        details: {
          templateName: selectedTemplate.name,
          previousDefaultTemplateId: previousDefault?.id ?? null,
          previousDefaultTemplateName: previousDefault?.name ?? null,
        },
      })
    }

    setTemplates((current) =>
      current.map((template) => ({
        ...template,
        is_default: template.id === selectedTemplate.id,
      })),
    )

    setSuccess(`"${selectedTemplate.name}" is now the default template.`)
    setSaving(false)
  }

  const addOperator = async () => {
    clearFeedback()

    if (!selectedTemplate) {
      setError('Select a template first.')
      return
    }

    if (!selectedOperatorId) {
      setError('Select an active operator.')
      return
    }

    const rate = Number(newRate)
    const sdPercentage = Number(newSdPercentage)

    if (
      newRate.trim() === '' ||
      newSdPercentage.trim() === '' ||
      !Number.isFinite(rate) ||
      !Number.isFinite(sdPercentage) ||
      rate < 0 ||
      sdPercentage < 0
    ) {
      setError('Enter valid non-negative Rate and SD% values.')
      return
    }

    if (sdPercentage > 100) {
      setError('SD percentage cannot exceed 100.')
      return
    }

    setSaving(true)

    const selectedOperator = operators.find(
      (operator) => operator.id === selectedOperatorId,
    )

    const { data, error: insertError } = await supabase
      .from('template_operators')
      .insert({
        template_id: selectedTemplate.id,
        operator_id: selectedOperatorId,
        rate,
        sd_percentage: sdPercentage,
      })
      .select('id')
      .single()

    if (insertError) {
      setError(
        insertError.code === '23505'
          ? 'This operator is already assigned to the selected template.'
          : `Could not add operator: ${insertError.message}`,
      )
    } else {
      if (user) {
        void logActivity({
          userId: user.id,
          action: 'template.operator_assigned',
          entityType: 'template',
          entityId: selectedTemplate.id,
          details: {
            templateName: selectedTemplate.name,
            assignmentId: data.id,
            operatorId: selectedOperatorId,
            operatorName: selectedOperator?.name ?? 'Unknown operator',
            rate,
            sdPercentage,
          },
        })
      }

      setSelectedOperatorId('')
      setNewRate('')
      setNewSdPercentage('')
      setSuccess('Operator added to template.')
      await loadData()
    }

    setSaving(false)
  }

  const updateDraft = (
    assignment: TemplateOperator,
    key: keyof AssignmentDraft,
    value: string,
  ) => {
    setDrafts((current) => ({
      ...current,
      [assignment.id]: {
        rate: current[assignment.id]?.rate ?? String(assignment.rate),
        sdPercentage:
          current[assignment.id]?.sdPercentage ??
          String(assignment.sd_percentage),
        [key]: value,
      },
    }))
  }

  const saveAssignment = async (assignment: TemplateOperator) => {
    clearFeedback()

    const draft = drafts[assignment.id] ?? {
      rate: String(assignment.rate),
      sdPercentage: String(assignment.sd_percentage),
    }

    const rate = Number(draft.rate)
    const sdPercentage = Number(draft.sdPercentage)

    if (
      draft.rate.trim() === '' ||
      draft.sdPercentage.trim() === '' ||
      !Number.isFinite(rate) ||
      !Number.isFinite(sdPercentage) ||
      rate < 0 ||
      sdPercentage < 0 ||
      sdPercentage > 100
    ) {
      setError('Enter valid Rate and SD% values. SD% must be between 0 and 100.')
      return
    }

    setSaving(true)

    const { error: updateError } = await supabase
      .from('template_operators')
      .update({ rate, sd_percentage: sdPercentage })
      .eq('id', assignment.id)

    if (updateError) {
      setError(`Could not update operator values: ${updateError.message}`)
    } else {
      if (user) {
        void logActivity({
          userId: user.id,
          action: 'template.operator_updated',
          entityType: 'template',
          entityId: assignment.template_id,
          details: {
            templateName: selectedTemplate?.name ?? 'Unknown template',
            assignmentId: assignment.id,
            operatorId: assignment.operator_id,
            operatorName: assignment.operator_name,
            previousRate: assignment.rate,
            newRate: rate,
            previousSdPercentage: assignment.sd_percentage,
            newSdPercentage: sdPercentage,
          },
        })
      }

      setAssignments((current) =>
        current.map((item) =>
          item.id === assignment.id
            ? { ...item, rate, sd_percentage: sdPercentage }
            : item,
        ),
      )
      setDrafts((current) => {
        const next = { ...current }
        delete next[assignment.id]
        return next
      })
      setSuccess(`${assignment.operator_name} updated successfully.`)
    }

    setSaving(false)
  }

  const removeAssignment = async (assignment: TemplateOperator) => {
    clearFeedback()

    const confirmed = window.confirm(
      `Remove ${assignment.operator_name} from this template? This will not delete the master operator or affect historical calculations.`,
    )

    if (!confirmed) return

    setSaving(true)

    const { error: deleteError } = await supabase
      .from('template_operators')
      .delete()
      .eq('id', assignment.id)

    if (deleteError) {
      setError(`Could not remove operator: ${deleteError.message}`)
    } else {
      if (user) {
        void logActivity({
          userId: user.id,
          action: 'template.operator_removed',
          entityType: 'template',
          entityId: assignment.template_id,
          details: {
            templateName: selectedTemplate?.name ?? 'Unknown template',
            assignmentId: assignment.id,
            operatorId: assignment.operator_id,
            operatorName: assignment.operator_name,
            rate: assignment.rate,
            sdPercentage: assignment.sd_percentage,
          },
        })
      }

      setAssignments((current) =>
        current.filter((item) => item.id !== assignment.id),
      )
      setDrafts((current) => {
        const next = { ...current }
        delete next[assignment.id]
        return next
      })
      setSuccess('Operator removed from this template.')
    }

    setSaving(false)
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title="Operator Templates"
        description="Create reusable operator rate configurations and choose a default for new calculations."
      />

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      {success && (
        <p
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {success}
        </p>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="font-semibold">Create a template</h3>
        <div className="mt-3 flex flex-wrap gap-3">
          <input
            value={newTemplateName}
            onChange={(event) => setNewTemplateName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void createTemplate()
            }}
            placeholder="Example: Default SMS Rates"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
          />
          <button
            type="button"
            onClick={() => void createTemplate()}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            <Plus size={16} />
            Create template
          </button>
        </div>
      </section>

      {loading ? (
        <p className="text-sm text-slate-500">Loading templates...</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Your templates</h3>
              <button
                type="button"
                onClick={() => void loadData()}
                title="Refresh templates"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              >
                <RefreshCw size={16} />
              </button>
            </div>

            {templates.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center">
                <Layers className="mx-auto text-slate-400" size={26} />
                <p className="mt-2 text-sm text-slate-500">
                  No templates created yet.
                </p>
              </div>
            ) : (
              templates.map((template) => (
                <button
                  type="button"
                  key={template.id}
                  onClick={() => {
                    clearFeedback()
                    setSelectedTemplateId(template.id)
                    setIsRenaming(false)
                  }}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    selectedTemplateId === template.id
                      ? 'border-slate-800 bg-slate-50'
                      : 'border-slate-200 bg-white hover:border-slate-400'
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900">
                      {template.name}
                    </span>
                    {template.is_default && (
                      <Star
                        size={16}
                        className="shrink-0 fill-amber-400 text-amber-500"
                      />
                    )}
                  </span>
                  <span className="mt-1 block text-xs text-slate-500">
                    {assignments.filter(
                      (item) => item.template_id === template.id,
                    ).length}{' '}
                    operators
                    {template.is_default ? ' · Default' : ''}
                  </span>
                </button>
              ))
            )}
          </aside>

          <div className="min-w-0 space-y-5">
            {!selectedTemplate ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                Create or select a template to manage its operators.
              </div>
            ) : (
              <>
                <section className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <div className="flex flex-wrap gap-2">
                          <input
                            value={editingName}
                            onChange={(event) =>
                              setEditingName(event.target.value)
                            }
                            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => void renameTemplate()}
                            disabled={saving}
                            className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsRenaming(false)}
                            className="rounded-lg border px-3 py-2 text-sm"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <h3 className="text-lg font-semibold text-slate-900">
                            {selectedTemplate.name}
                          </h3>
                          <p className="mt-1 text-sm text-slate-500">
                            Manage the operators and their rate configuration.
                          </p>
                        </>
                      )}
                    </div>

                    {!isRenaming && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingName(selectedTemplate.name)
                            setIsRenaming(true)
                            clearFeedback()
                          }}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50"
                        >
                          <Pencil size={15} />
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => void setDefaultTemplate()}
                          disabled={saving || selectedTemplate.is_default}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50"
                        >
                          <Star size={15} />
                          {selectedTemplate.is_default
                            ? 'Default template'
                            : 'Set as default'}
                        </button>
                      </div>
                    )}
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5">
                  <h3 className="font-semibold">Add an operator</h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Select an active master operator and set its default rates.
                  </p>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <select
                      value={selectedOperatorId}
                      onChange={(event) =>
                        setSelectedOperatorId(event.target.value)
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                    >
                      <option value="">Select operator</option>
                      {availableOperators.map((operator) => (
                        <option key={operator.id} value={operator.id}>
                          {operator.name}
                        </option>
                      ))}
                    </select>

                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={newRate}
                      onChange={(event) => setNewRate(event.target.value)}
                      placeholder="Rate"
                      className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                    />

                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      value={newSdPercentage}
                      onChange={(event) =>
                        setNewSdPercentage(event.target.value)
                      }
                      placeholder="SD %"
                      className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                    />

                    <button
                      type="button"
                      onClick={() => void addOperator()}
                      disabled={saving || availableOperators.length === 0}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                    >
                      <Plus size={16} />
                      Add operator
                    </button>
                  </div>

                  {availableOperators.length === 0 && (
                    <p className="mt-3 text-xs text-slate-500">
                      No unassigned active operators are available. Add or
                      activate operators from the Operators page if needed.
                    </p>
                  )}
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="mb-4">
                    <h3 className="font-semibold">Template operators</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Update rates and SD percentages independently for this
                      template.
                    </p>
                  </div>

                  {selectedAssignments.length === 0 ? (
                    <p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">
                      No operators assigned to this template yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[580px] text-left text-sm">
                        <thead>
                          <tr className="border-b text-xs uppercase text-slate-500">
                            <th className="px-3 py-3">Operator</th>
                            <th className="px-3 py-3">Rate</th>
                            <th className="px-3 py-3">SD %</th>
                            <th className="px-3 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedAssignments.map((assignment) => {
                            const draft = drafts[assignment.id] ?? {
                              rate: String(assignment.rate),
                              sdPercentage: String(
                                assignment.sd_percentage,
                              ),
                            }

                            return (
                              <tr
                                key={assignment.id}
                                className="border-b border-slate-100"
                              >
                                <td className="px-3 py-3">
                                  <span className="font-medium">
                                    {assignment.operator_name}
                                  </span>
                                  {!assignment.is_active && (
                                    <span className="ml-2 text-xs text-amber-700">
                                      Inactive
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-3">
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={draft.rate}
                                    onChange={(event) =>
                                      updateDraft(
                                        assignment,
                                        'rate',
                                        event.target.value,
                                      )
                                    }
                                    className="w-28 rounded-md border border-slate-300 px-2.5 py-2"
                                  />
                                </td>
                                <td className="px-3 py-3">
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="any"
                                    value={draft.sdPercentage}
                                    onChange={(event) =>
                                      updateDraft(
                                        assignment,
                                        'sdPercentage',
                                        event.target.value,
                                      )
                                    }
                                    className="w-24 rounded-md border border-slate-300 px-2.5 py-2"
                                  />
                                </td>
                                <td className="px-3 py-3">
                                  <div className="flex justify-end gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void saveAssignment(assignment)
                                      }
                                      disabled={saving}
                                      title="Save rate and SD percentage"
                                      className="rounded-md p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                                    >
                                      <Save size={16} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void removeAssignment(assignment)
                                      }
                                      disabled={saving}
                                      title="Remove from template"
                                      className="rounded-md p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                    >
                                      <Trash2 size={16} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <p className="mt-3 text-xs text-slate-500">
                    SD must be between 0 and 100. Removing an assignment does
                    not delete the master operator or historical calculations.
                  </p>
                </section>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

export default TemplatesPage
