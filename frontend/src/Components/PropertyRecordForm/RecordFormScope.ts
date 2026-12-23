import {createContext, useContext} from 'react'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import type {BuiltinOverride, FormKind} from '../../Core/RecordFormTypes'
import {FieldScope, fieldVisible} from './FieldScope'

export const RecordFormScope = createContext<{
    kind: FormKind; builtins: Record<string, BuiltinOverride>; requiredFields?: ReadonlySet<string>; errors?: Record<string, string>;
} | null>(null)

export function useRecordFields() {
    const form = useContext(RecordFormScope)
    const legacyScope = useContext(FieldScope)
    const {settings} = usePanelSettings()
    const field = (key: string) => form?.builtins[key]
    return {
        form,
        field,
        required: (key: string, fallback = false) => form?.requiredFields?.has(key) ?? (field(key)?.hidden !== true && (field(key)?.required ?? fallback)),
        error: (key: string) => form?.errors?.[key],
        visible: (key: string) => {
            return !(field(key)?.hidden ?? !fieldVisible(settings.fields, legacyScope, key))
        },
        label: (key: string, fallback: string) => field(key)?.label?.trim() || fallback,
        hint: (key: string, fallback?: string) => field(key)?.hint?.trim() || fallback,
    }
}
