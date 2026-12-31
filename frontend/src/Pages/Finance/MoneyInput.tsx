import {NumberFormatBase, useNumericFormat} from 'react-number-format'
import FileInput from '../Files/FileInput'

const normalizeMoneyInput = (value: string) => value
    .replace(/[۰-۹٠-٩]/g, character => String(character.charCodeAt(0) - (character >= '۰' ? 1776 : 1632)))
    .replace(/[−﹣－–—]/g, '-').replace(/٫/g, '.').replace(/٬/g, ',')

export default function MoneyInput({label, value, onChange, required = false, allowNegative = false, ...props}: {
    label: string; value: string; onChange: (value: string) => void; required?: boolean; helperText?: string; error?: boolean; allowNegative?: boolean
}) {
    const formatting = useNumericFormat({customInput: FileInput, label, value, onValueChange: values => onChange(values.value),
        thousandSeparator: ',', allowNegative, decimalScale: 2, required, inputProps: {inputMode: 'decimal', dir: 'ltr'}, ...props})
    // Normalize equivalent signs/digits before the library strips formatting;
    // otherwise a pasted Unicode minus can silently become a positive amount.
    return <NumberFormatBase {...formatting}
        removeFormatting={(raw, meta) => formatting.removeFormatting!(allowNegative ? normalizeMoneyInput(raw) : raw, meta)}
        isValidInputCharacter={character => formatting.isValidInputCharacter!(allowNegative ? normalizeMoneyInput(character) : character)}
        isCharacterSame={comparison => formatting.isCharacterSame!(allowNegative ? {...comparison,
            currentValue: normalizeMoneyInput(comparison.currentValue), lastValue: normalizeMoneyInput(comparison.lastValue),
            formattedValue: normalizeMoneyInput(comparison.formattedValue)} : comparison)}/>
}
