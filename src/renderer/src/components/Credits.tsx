// "Raven v0.7.0 · Developed by Syed Haseeb · Powered by Sarmaaya Digital (sarmaaya.pk)": sign-in, profile menu and Preferences.
// The link opens in the browser (the main process sends https:// links there).
export default function Credits({ className = '' }: { className?: string }) {
  return (
    <footer className={`credits muted ${className}`}>
      Raven v{window.raven.version} · Developed by <b>Syed Haseeb</b> · Powered by <b>Sarmaaya Digital</b> (<a href="https://sarmaaya.pk" target="_blank" rel="noreferrer">sarmaaya.pk</a>)
    </footer>
  )
}
