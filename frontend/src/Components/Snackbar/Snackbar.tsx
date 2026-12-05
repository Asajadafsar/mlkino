import Snackbar from '@mui/material/Snackbar'
import MuiAlert, {AlertProps} from '@mui/material/Alert'
import React, {useEffect} from 'react'
import api from '../../Core/Request'
import {installOperationFeedback} from '../../Core/OperationFeedback'
import {setUtil} from '../../redux/UtilSlice'
import {useAppDispatch, useAppSelector} from '../../redux/store'

const Alert = React.forwardRef<HTMLDivElement, AlertProps>(function Alert(props, ref) {
    return <MuiAlert elevation={6} ref={ref} variant="filled" {...props} />
})

export function CustomizedSnackbars() {
    const util = useAppSelector((state) => state.util)
    const dispatch = useAppDispatch()

    useEffect(() => {
        const id = installOperationFeedback(api, (message, severity) => dispatch(setUtil({open:true, message, severity})))
        return () => api.interceptors.response.eject(id)
    }, [dispatch])

    const handleClose = () => {
        dispatch(setUtil({open: false, message: '', severity: 'success'}))
    }

    return (
        <Snackbar key={util.message} open={util.open} autoHideDuration={6000} onClose={(_, reason) => {if (reason !== 'clickaway') handleClose()}}>
                <Alert onClose={handleClose} severity={util.severity} sx={{width: '100%'}}>
                    {util.message}
                </Alert>
        </Snackbar>
    )
}
