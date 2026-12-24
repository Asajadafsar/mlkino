import {useState, type Dispatch, type ReactNode, type SetStateAction} from 'react'
import {useLocation} from 'react-router-dom'

type CreateFormDraft = {data: any; setData: Dispatch<SetStateAction<any>>}
type Props = {children: (draft: CreateFormDraft) => ReactNode}

export function CreateFormRoute({children}: Props) {
    const {pathname} = useLocation()
    return <CreateFormSession key={pathname}>{children}</CreateFormSession>
}

function CreateFormSession({children}: Props) {
    // Keep unsaved input inside its page, including uncontrolled fields and form errors.
    const [data, setData] = useState({})
    return <>{children({data, setData})}</>
}
