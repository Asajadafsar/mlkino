import {fireEvent, screen} from '@testing-library/react'

export function selectView(label: string, scope: Pick<typeof screen, 'getByRole'> = screen) {
    fireEvent.click(scope.getByRole('button', {name: 'انتخاب نوع نمایش'}))
    fireEvent.click(screen.getByRole('menuitemradio', {name: label}))
}
