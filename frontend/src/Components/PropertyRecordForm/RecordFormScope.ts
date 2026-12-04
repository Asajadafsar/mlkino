import {createContext, useContext} from 'react'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import type {BuiltinOverride, FormKind} from '../../Core/RecordFormTypes'
import {PROTECTED_FIELDS} from '../../Core/RecordFormTypes'
import {FieldScope, fieldVisible} from './FieldScope'

export const RecordFormScope = createContext<{kind: FormKind; builtins: Record<string, BuiltinOverride>} | null>(null)

export function useRecordFields() {
    const form = useContext(RecordFormScope)
    const legacyScope = useContext(FieldScope)
    const {settings} = usePanelSettings()
    const field = (key: string) => form?.builtins[key]
    return {
        form,
        field,
        visible: (key: string) => {
            if (form && PROTECTED_FIELDS[form.kind].includes(key)) return true
            return !(field(key)?.hidden ?? !fieldVisible(settings.fields, legacyScope, key))
        },
        label: (key: string, fallback: string) => field(key)?.label?.trim() || fallback,
        hint: (key: string, fallback?: string) => field(key)?.hint?.trim() || fallback,
    }
}
