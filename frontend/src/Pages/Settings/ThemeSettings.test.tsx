import '@testing-library/jest-dom'
import {useState} from 'react'
import {fireEvent, render, screen, within} from '@testing-library/react'
import {ThemeSettings, type ThemeTarget} from './ThemeSettings'
import {SETTINGS_DEFAULTS} from './defaults'

function Editor() {
    const [settings,setSettings] = useState(SETTINGS_DEFAULTS)
    const [target,setTarget] = useState<ThemeTarget>('theme')
    return <ThemeSettings settings={settings} setSettings={setSettings} target={target} setTarget={setTarget}/>
}

test('updates the chosen audience preview and keeps the other draft color independent', () => {
    render(<Editor/>)
    const label = 'رنگ اصلی و دکمهٔ اصلی'
    fireEvent.change(screen.getByRole('textbox', {name:label}), {target:{value:'#112233'}})
    expect(screen.getByRole('region', {name:'پیش‌نمایش پنل مدیریت'})).toBeInTheDocument()
    fireEvent.mouseDown(screen.getByRole('combobox', {name:'محل اعمال رنگ'}))
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', {name:'لندینگ'}))
    expect(screen.getByRole('region', {name:'پیش‌نمایش لندینگ'})).toBeInTheDocument()
    expect(screen.getByRole('textbox', {name:label})).toHaveValue('')
    fireEvent.change(screen.getByRole('textbox', {name:label}), {target:{value:'#445566'}})
    fireEvent.mouseDown(screen.getByRole('combobox', {name:'محل اعمال رنگ'}))
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', {name:'پنل مدیریت'}))
    expect(screen.getByRole('textbox', {name:label})).toHaveValue('#112233')
})
