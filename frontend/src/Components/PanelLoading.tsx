export default function PanelLoading({full = false, label = 'در حال بارگذاری پیشخوان'}: {full?: boolean; label?: string}) {
    return <div className={full ? 'panel-loader panel-loader--full' : 'panel-loader'} role="status">
        <span className="panel-loader__brand" aria-hidden="true">
            <img src={process.env.PUBLIC_URL + '/assets/mlkino-loading.webp'} alt="" width={52} height={52}/>
        </span>
        <span>{label}</span>
        <span className="panel-loader__track" aria-hidden="true"/>
    </div>
}
