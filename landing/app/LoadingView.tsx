import styles from "./loading.module.css";

export default function LoadingView({compact = false, label = "در حال دریافت آگهی‌ها"}: {compact?: boolean; label?: string}) {
  if (compact) return <div className={styles.cards} role="status" aria-label={label}>
    {[0, 1, 2].map(item => <div key={item} className={styles.card} aria-hidden="true"><span/><span/><span/></div>)}
  </div>;

  return <section className={styles.route} role="status">
    <div className={styles.status}>
      <img src="/images/mlkino-loading.webp" alt="" width={44} height={44}/>
      <div><strong>ملکینو</strong><span>در حال بارگذاری صفحه</span></div>
    </div>
    <div className={styles.cover} aria-hidden="true"><span/><span/></div>
    <div className={styles.cards} aria-hidden="true">
      {[0, 1, 2].map(item => <div key={item} className={styles.card}><span/><span/><span/></div>)}
    </div>
  </section>;
}
