export function valueFormatter(value: number | null) {
    if (value === null) return '۰ تومان'
    return `${value.toLocaleString()} تومان`
}
