import type {ActivityRow} from './EstateActivityList'

const commonFields = ['file_name', 'status', 'description', 'property_id', 'party_id', 'expert_id']
const contractFields = ['meeting_manager', 'contract_type', 'contract_datetime', 'agreed_price', 'price_difference', 'owner_commission', 'buyer_commission']
const followupFields = ['full_name', 'phone_number', 'expert_name', 'date', 'due_at', 'priority', 'call_result', 'result', 'notes', 'visit_id', 'visitStatus', 'nextStatus', 'statusDescription', 'archive']

export function activityPayload(kind: 'contracts' | 'follow-ups', draft: Partial<ActivityRow>, previous?: ActivityRow) {
    const data: Record<string, unknown> = {}
    for (const key of [...commonFields, ...(kind === 'contracts' ? contractFields : followupFields)]) {
        const value = draft[key]
        if (value !== undefined && (!previous || !Object.is(value, previous[key]))) data[key] = value
    }
    return data
}
