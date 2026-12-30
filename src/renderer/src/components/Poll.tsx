// Polls (raven/api/raven_poll.py, Raven v3.2.0). Live via `poll_update` on the channel room.
import { FormEvent, useEffect, useState } from 'react'
import { api } from '../lib/api'
import Avatar from './Avatar'
import { fmtDay, fmtTime, parseServer, toServer } from '../lib/format'
import { DateTimePicker, defaultTime } from './DateTimePicker'
import ErrorNote from './ErrorNote'

type U = { name: string; full_name: string; user_image?: string }
type Option = { name: string; option: string; votes: number }
type PollData = {
  poll: { name: string; owner: string; question: string; options: Option[]; is_anonymous: 0 | 1; is_multi_choice: 0 | 1; is_disabled: 0 | 1; total_votes: number; end_date?: string; max_choices?: number }
  current_user_votes: { option: string }[]
  votes: Record<string, string[]> // option id → voter ids (non-anonymous polls only)
}

export function PollCard({ messageId, users, me }: { messageId: string; users: Record<string, U>; me: string }) {
  const [data, setData] = useState<PollData | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [panel, setPanel] = useState(false) // who voted for what, in a right-side drawer

  const load = () => api<PollData>('raven.api.raven_poll.get_poll', { message_id: messageId }).then(setData).catch((e) => setError(e.message))
  useEffect(() => { load() }, [messageId])
  useEffect(() => window.raven.on((event, d) => { if (event === 'poll_update' && d?.message_id === messageId) load() }), [messageId])

  if (error) return <div className="poll sb-error">{error}</div>
  if (!data) return <div className="poll muted">Loading poll…</div>

  const { poll } = data
  const mine = new Set(data.current_user_votes.map((v) => v.option))
  const ended = !!poll.end_date && parseServer(poll.end_date) < new Date()
  const closed = !!poll.is_disabled || ended
  const showResults = mine.size > 0 || closed
  const max = poll.max_choices || poll.options.length
  const name = (id: string) => users[id]?.full_name ?? id

  const act = async (fn: () => Promise<any>) => {
    setBusy(true)
    try { await fn(); await load(); setPicked([]); setError('') } catch (e: any) { setError(e.message) } finally { setBusy(false) }
  }
  const vote = (ids: string | string[]) => act(() => api('raven.api.raven_poll.add_vote', { message_id: messageId, option_id: ids }, 'POST'))

  return (
    <div className="poll">
      <div className="poll-q">{poll.question}</div>
      <div className="poll-tags">
        {poll.is_multi_choice ? <span>Multiple choice{poll.max_choices ? ` · up to ${poll.max_choices}` : ''}</span> : <span>Single choice</span>}
        {poll.is_anonymous ? <span>Anonymous</span> : null}
        {closed ? <span className="closed">Closed</span> : poll.end_date ? <span>Ends {fmtDay(parseServer(poll.end_date))} {fmtTime(parseServer(poll.end_date))}</span> : null}
      </div>

      {poll.options.map((o) => {
        const pct = poll.total_votes ? Math.round((o.votes / poll.total_votes) * 100) : 0
        const voters = data.votes?.[o.name] ?? []
        if (showResults) {
          return (
            <div key={o.name} className={`poll-opt result ${mine.has(o.name) ? 'mine' : ''}`}>
              <div className="poll-bar" style={{ width: `${pct}%` }} />
              <span className="poll-label">{mine.has(o.name) && '✓ '}{o.option}</span>
              {voters.length > 0 && (
                <button className="poll-voters" title="See who voted" onClick={() => setPanel(true)}>
                  {voters.slice(0, 3).map((v) => <span key={v}><Avatar name={name(v)} image={users[v]?.user_image} size={18} /></span>)}
                  {voters.length > 3 && <span className="poll-more">+{voters.length - 3}</span>}
                </button>
              )}
              <span className="poll-pct">{pct}% · {o.votes}</span>
            </div>
          )
        }
        if (poll.is_multi_choice) {
          const on = picked.includes(o.name)
          return (
            <label key={o.name} className={`poll-opt ${on ? 'mine' : ''}`}>
              <input type="checkbox" checked={on} disabled={busy || (!on && picked.length >= max)}
                onChange={() => setPicked((p) => (on ? p.filter((x) => x !== o.name) : [...p, o.name]))} />
              <span className="poll-label">{o.option}</span>
            </label>
          )
        }
        return <button key={o.name} className="poll-opt" disabled={busy} onClick={() => vote(o.name)}><span className="poll-label">{o.option}</span></button>
      })}

      <div className="poll-foot">
        <span className="muted">{poll.total_votes} vote{poll.total_votes === 1 ? '' : 's'}</span>
        {showResults && !poll.is_anonymous && poll.total_votes > 0 && <button className="link" onClick={() => setPanel(true)}>👥 See who voted</button>}
        {!showResults && poll.is_multi_choice ? <button className="btn-save" disabled={busy || !picked.length} onClick={() => vote(picked)}>Vote</button> : null}
        {mine.size > 0 && !closed && <button className="link" disabled={busy} onClick={() => act(() => api('raven.api.raven_poll.retract_vote', { poll_id: poll.name }, 'POST'))}>Retract vote</button>}
        {poll.owner === me && !closed && <button className="link danger" disabled={busy} onClick={() => act(() => api('raven.api.raven_poll.close_poll', { poll_id: poll.name }, 'POST'))}>Close poll</button>}
      </div>

      {panel && (
        <>
          <div className="drawer-bg" onClick={() => setPanel(false)} />
          <aside className="drawer poll-drawer" role="dialog" aria-label="Poll votes" onKeyDown={(e) => e.key === 'Escape' && setPanel(false)}>
            <div className="drawer-head">
              <div><h3>📊 Votes</h3><div className="muted">{poll.total_votes} vote{poll.total_votes === 1 ? '' : 's'}{closed ? ' · closed' : ''}</div></div>
              <button className="thread-close" autoFocus onClick={() => setPanel(false)} aria-label="Close">✕</button>
            </div>
            <div className="poll-drawer-q">{poll.question}</div>
            <div className="drawer-body">
              {[...poll.options].sort((a, b) => b.votes - a.votes).map((o) => {
                const voters = data.votes?.[o.name] ?? []
                const pct = poll.total_votes ? Math.round((o.votes / poll.total_votes) * 100) : 0
                return (
                  <section key={o.name} className="pd-opt">
                    <div className="pd-opt-head">
                      <b>{mine.has(o.name) && '✓ '}{o.option}</b>
                      <span className="pd-count">{o.votes} · {pct}%</span>
                    </div>
                    <div className="pd-bar"><i style={{ width: `${pct}%` }} /></div>
                    {voters.length ? voters.map((v) => (
                      <div key={v} className="pd-voter">
                        <Avatar name={name(v)} image={users[v]?.user_image} size={26} />
                        <span>{name(v)}{v === me && <span className="muted"> (you)</span>}</span>
                      </div>
                    )) : <div className="muted pd-none">No votes yet</div>}
                  </section>
                )
              })}
            </div>
          </aside>
        </>
      )}
    </div>
  )
}

export function CreatePoll({ channelId, onClose }: { channelId: string; onClose: () => void }) {
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [multi, setMulti] = useState(false)
  const [maxChoices, setMaxChoices] = useState('')
  const [anon, setAnon] = useState(false)
  const [end, setEnd] = useState<Date | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const filled = options.map((o) => o.trim()).filter(Boolean)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (filled.length < 2) return setError('Add at least two options.')
    setBusy(true)
    try {
      await api('raven.api.raven_poll.create_poll', {
        channel_id: channelId,
        question: question.trim(),
        options: filled.map((option) => ({ option })),
        is_multi_choice: multi ? 1 : 0,
        is_anonymous: anon ? 1 : 0,
        max_choices: multi && maxChoices ? Number(maxChoices) : undefined,
        end_date: end ? toServer(end) : undefined // server stores wall time in its own zone
      }, 'POST')
      onClose() // the poll message arrives through the socket like any other message
    } catch (e: any) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <div className="modal-bg" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Create poll" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top"><h3>Create poll</h3><button className="thread-close" onClick={onClose} aria-label="Close">✕</button></div>
        <form className="form" onSubmit={submit}>
          <label htmlFor="pq">Question</label>
          <textarea id="pq" rows={2} autoFocus required maxLength={500} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask something…" />
          <label>Options</label>
          {options.map((o, i) => (
            <div key={i} className="poll-edit-opt">
              <input value={o} maxLength={200} placeholder={`Option ${i + 1}`} aria-label={`Option ${i + 1}`}
                onChange={(e) => setOptions((all) => all.map((x, j) => (j === i ? e.target.value : x)))} />
              {options.length > 2 && <button type="button" className="thread-close" aria-label={`Remove option ${i + 1}`} onClick={() => setOptions((all) => all.filter((_, j) => j !== i))}>✕</button>}
            </div>
          ))}
          {options.length < 10 && <button type="button" className="link" onClick={() => setOptions((all) => [...all, ''])}>＋ Add option</button>}
          <label className="type-opt"><input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} /> Allow multiple answers</label>
          {multi && (
            <label className="type-opt">Max choices
              <input type="number" min={2} max={filled.length || 10} value={maxChoices} onChange={(e) => setMaxChoices(e.target.value)} placeholder="any" className="small-num" />
            </label>
          )}
          <label className="type-opt"><input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} /> Anonymous (hide who voted)</label>
          <label>Ends <span className="muted">(optional)</span>{' '}
            {end ? <button type="button" className="link" onClick={() => setEnd(null)}>No end date</button>
              : <button type="button" className="link" onClick={() => setEnd(defaultTime())}>📅 Set an end date</button>}</label>
          {end && <DateTimePicker value={end} onChange={setEnd} />}
          <ErrorNote text={error} />
          <div className="modal-actions">
            <button type="button" className="btn-plain" onClick={onClose}>Cancel</button>
            <button className="btn-save" disabled={busy || !question.trim() || filled.length < 2 || (!!end && end <= new Date())}>{busy ? 'Creating…' : 'Create poll'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
