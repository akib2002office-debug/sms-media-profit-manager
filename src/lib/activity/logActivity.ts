import { supabase } from '../supabase/client'

type ActivityLogInput = {
  userId: string
  action: string
  entityType?: string
  entityId?: string
  details?: Record<string, unknown>
}

/**
 * Records an administrative action on a best-effort basis.
 * A logging failure must never affect the business operation that triggered it.
 */
export async function logActivity({
  userId,
  action,
  entityType,
  entityId,
  details = {},
}: ActivityLogInput): Promise<void> {
  if (!userId) {
    console.error('Activity log skipped: missing authenticated user ID.')
    return
  }

  try {
    const { error } = await supabase.from('activity_logs').insert({
      user_id: userId,
      action,
      entity_type: entityType ?? null,
      entity_id: entityId ?? null,
      details,
    })

    if (error) {
      console.error('Failed to record activity log:', error)
    }
  } catch (error) {
    // Handles rejected network requests or unexpected client exceptions too.
    console.error('Activity logging failed unexpectedly:', error)
  }
}
