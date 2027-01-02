import {useState, type Dispatch, type ReactNode, type SetStateAction} from 'react'
import {useLocation} from 'react-router-dom'

type CreateFormDraft = {data: any; setData: Dispatch<SetStateAction<any>>}
type Props = {children: (draft: CreateFormDraft) => ReactNode; initialData?: object}

export function CreateFormRoute({children, initialData}: Props) {
    const {pathname} = useLocation()
    return <CreateFormSession key={pathname} initialData={initialData}>{children}</CreateFormSession>
}

function CreateFormSession({children, initialData}: Props) {
    // Keep unsaved input inside its page, including uncontrolled fields and form errors.
    const [data, setData] = useState(() => initialData || {})
    return <>{children({data, setData})}</>
}
